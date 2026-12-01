'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const defaultPool = require('../server/config/database');

const DEFAULT_MIGRATIONS_DIR = path.join(__dirname, 'migrations');
const HISTORY_TABLE = 'flyway_schema_history';
const LOCK_NAME = 'reuse_flyway_migrate';
const MIGRATION_FILE_RE = /^V(\d+(?:[._]\d+)*)__(.+)\.sql$/;

// Bảng tra CRC32 chuẩn (signed 32-bit int tương thích cột checksum INT của Flyway)
const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let j = 0; j < 8; j += 1) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(text) {
  const normalized = String(text).replace(/\r\n/g, '\n');
  const buf = Buffer.from(normalized, 'utf8');
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    crc = CRC32_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) | 0;
}

function compareVersions(a, b) {
  const pa = String(a).split(/[._]/).map(Number);
  const pb = String(b).split(/[._]/).map(Number);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i += 1) {
    const na = pa[i] || 0;
    const nb = pb[i] || 0;
    if (na !== nb) return na - nb;
  }
  return 0;
}

/**
 * Tách nhiều câu SQL trong 1 file migration an toàn (không tách dấu `;` bên trong chuỗi hay comment).
 */
function splitSqlStatements(sql) {
  const statements = [];
  let current = '';
  let inSingle = false;
  let inDouble = false;
  let inBacktick = false;
  let inLineComment = false;
  let inBlockComment = false;

  for (let i = 0; i < sql.length; i += 1) {
    const ch = sql[i];
    const next = sql[i + 1];

    if (inLineComment) {
      if (ch === '\n') {
        inLineComment = false;
        current += ch;
      }
      continue;
    }

    if (inBlockComment) {
      if (ch === '*' && next === '/') {
        inBlockComment = false;
        i += 1;
      }
      continue;
    }

    if (!inSingle && !inDouble && !inBacktick) {
      if (ch === '-' && next === '-' && (sql[i + 2] === ' ' || sql[i + 2] === '\t' || sql[i + 2] === '\r' || sql[i + 2] === '\n')) {
        inLineComment = true;
        i += 1;
        continue;
      }
      if (ch === '/' && next === '*') {
        inBlockComment = true;
        i += 1;
        continue;
      }
    }

    if (inSingle) {
      current += ch;
      if (ch === '\\' && next !== undefined) {
        current += next;
        i += 1;
      } else if (ch === "'" && next === "'") {
        current += next;
        i += 1;
      } else if (ch === "'") {
        inSingle = false;
      }
      continue;
    }

    if (inDouble) {
      current += ch;
      if (ch === '\\' && next !== undefined) {
        current += next;
        i += 1;
      } else if (ch === '"') {
        inDouble = false;
      }
      continue;
    }

    if (inBacktick) {
      current += ch;
      if (ch === '`') inBacktick = false;
      continue;
    }

    if (ch === "'") {
      inSingle = true;
      current += ch;
    } else if (ch === '"') {
      inDouble = true;
      current += ch;
    } else if (ch === '`') {
      inBacktick = true;
      current += ch;
    } else if (ch === ';') {
      const trimmed = current.trim();
      if (trimmed) statements.push(trimmed);
      current = '';
    } else {
      current += ch;
    }
  }

  const trailing = current.trim();
  if (trailing) statements.push(trailing);
  return statements;
}

async function loadMigrations(migrationsDir = DEFAULT_MIGRATIONS_DIR) {
  const entries = await fs.readdir(migrationsDir);
  const migrations = [];
  const seenVersions = new Set();

  for (const filename of entries) {
    if (!filename.endsWith('.sql')) continue;
    const match = MIGRATION_FILE_RE.exec(filename);
    if (!match) continue;
    const version = match[1].replace(/_/g, '.');
    if (seenVersions.has(version)) {
      throw new Error(`Trùng phiên bản Flyway V${version}: ${filename}`);
    }
    seenVersions.add(version);
    const description = match[2].replace(/_/g, ' ').trim();
    const sql = await fs.readFile(path.join(migrationsDir, filename), 'utf8');
    migrations.push({
      version,
      description,
      script: filename,
      checksum: crc32(sql),
      sql
    });
  }

  migrations.sort((a, b) => compareVersions(a.version, b.version));
  return migrations;
}

async function ensureHistoryTable(conn) {
  await conn.query(`
    CREATE TABLE IF NOT EXISTS ${HISTORY_TABLE} (
      installed_rank INT NOT NULL,
      version VARCHAR(50),
      description VARCHAR(200) NOT NULL,
      type VARCHAR(20) NOT NULL,
      script VARCHAR(1000) NOT NULL,
      checksum INT,
      installed_by VARCHAR(100) NOT NULL,
      installed_on TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      execution_time INT NOT NULL,
      success TINYINT(1) NOT NULL,
      PRIMARY KEY (installed_rank),
      INDEX ${HISTORY_TABLE}_s_idx (success)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
}

async function readHistory(conn) {
  await ensureHistoryTable(conn);
  const [rows] = await conn.query(
    `SELECT installed_rank, version, description, type, script, checksum, installed_by, installed_on, execution_time, success
     FROM ${HISTORY_TABLE}
     ORDER BY installed_rank ASC`
  );
  return rows;
}

async function withMigrationLock(pool, callback) {
  const conn = await pool.getConnection();
  let locked = false;
  try {
    const [[row]] = await conn.query('SELECT GET_LOCK(?, 30) AS acquired', [LOCK_NAME]);
    if (row && Number(row.acquired) !== 1) {
      throw new Error('Không thể lấy khóa Flyway migration (có tiến trình khác đang chạy).');
    }
    locked = true;
    return await callback(conn);
  } finally {
    if (locked) {
      await conn.query('SELECT RELEASE_LOCK(?)', [LOCK_NAME]).catch(() => {});
    }
    conn.release();
  }
}

async function validate(pool = defaultPool, { migrationsDir = DEFAULT_MIGRATIONS_DIR } = {}) {
  const migrations = await loadMigrations(migrationsDir);
  const byVersion = new Map(migrations.map(m => [m.version, m]));
  const conn = await pool.getConnection();
  try {
    const history = await readHistory(conn);
    const errors = [];
    for (const row of history) {
      if (row.type === 'BASELINE') continue;
      if (!row.success) {
        errors.push(`Migration V${row.version} (${row.script}) từng chạy thất bại.`);
        continue;
      }
      const file = byVersion.get(row.version);
      if (!file) {
        errors.push(`Thiếu file migration V${row.version} (${row.script}) đã được áp dụng trong DB.`);
        continue;
      }
      if (row.checksum !== null && Number(row.checksum) !== file.checksum) {
        errors.push(`Sai checksum ở V${row.version} (${row.script}): DB=${row.checksum}, File=${file.checksum}`);
      }
    }
    if (errors.length) {
      throw new Error('Flyway validate thất bại:\n- ' + errors.join('\n- '));
    }
    return { valid: true, appliedCount: history.filter(r => r.success && r.type !== 'BASELINE').length, totalFiles: migrations.length };
  } finally {
    conn.release();
  }
}

async function info(pool = defaultPool, { migrationsDir = DEFAULT_MIGRATIONS_DIR } = {}) {
  const migrations = await loadMigrations(migrationsDir);
  const conn = await pool.getConnection();
  try {
    const history = await readHistory(conn);
    const historyByVersion = new Map(history.filter(r => r.version).map(r => [r.version, r]));
    return migrations.map(m => {
      const rec = historyByVersion.get(m.version);
      let state = 'Pending';
      if (rec) {
        if (!rec.success) state = 'Failed';
        else if (rec.checksum !== null && Number(rec.checksum) !== m.checksum) state = 'Checksum Mismatch';
        else state = 'Success';
      }
      return {
        version: m.version,
        description: m.description,
        script: m.script,
        state,
        installedOn: rec ? rec.installed_on : null,
        executionTimeMs: rec ? rec.execution_time : null
      };
    });
  } finally {
    conn.release();
  }
}

async function migrate(pool = defaultPool, { migrationsDir = DEFAULT_MIGRATIONS_DIR, target, skipSampleData = false } = {}) {
  const migrations = await loadMigrations(migrationsDir);

  return withMigrationLock(pool, async (conn) => {
    const history = await readHistory(conn);
    const appliedByVersion = new Map();
    let maxRank = 0;

    for (const row of history) {
      if (row.installed_rank > maxRank) maxRank = row.installed_rank;
      if (row.type === 'BASELINE') continue;
      if (!row.success) {
        throw new Error(`Migration V${row.version} (${row.script}) trước đó bị lỗi. Vui lòng kiểm tra bảng ${HISTORY_TABLE}.`);
      }
      appliedByVersion.set(row.version, row);
    }

    // Xác thực checksum các bản đã chạy
    for (const m of migrations) {
      const existing = appliedByVersion.get(m.version);
      if (existing && existing.checksum !== null && Number(existing.checksum) !== m.checksum) {
        throw new Error(`Flyway checksum mismatch tại V${m.version} (${m.script}): DB=${existing.checksum}, File=${m.checksum}`);
      }
    }

    const [[userRow]] = await conn.query('SELECT CURRENT_USER() AS currentUser');
    const installedBy = (userRow && userRow.currentUser ? String(userRow.currentUser) : process.env.DB_USER || 'node').slice(0, 100);
    const applied = [];

    for (const m of migrations) {
      if (target && compareVersions(m.version, target) > 0) break;
      if (skipSampleData && m.script === 'V3__seed_sample_data.sql') continue;
      if (appliedByVersion.has(m.version)) continue;

      const started = Date.now();
      const statements = splitSqlStatements(m.sql);
      maxRank += 1;

      try {
        for (const stmt of statements) {
          await conn.query(stmt);
        }
        const elapsed = Date.now() - started;
        await conn.query(
          `INSERT INTO ${HISTORY_TABLE}
            (installed_rank, version, description, type, script, checksum, installed_by, execution_time, success)
           VALUES (?, ?, ?, 'SQL', ?, ?, ?, ?, 1)`,
          [maxRank, m.version, m.description, m.script, m.checksum, installedBy, elapsed]
        );
        applied.push({ version: m.version, script: m.script, executionTimeMs: elapsed });
      } catch (error) {
        const elapsed = Date.now() - started;
        await conn.query(
          `INSERT INTO ${HISTORY_TABLE}
            (installed_rank, version, description, type, script, checksum, installed_by, execution_time, success)
           VALUES (?, ?, ?, 'SQL', ?, ?, ?, ?, 0)`,
          [maxRank, m.version, m.description, m.script, m.checksum, installedBy, elapsed]
        ).catch(() => {});
        throw new Error(`Flyway migration V${m.version} (${m.script}) thất bại: ${error.code || error.message}`);
      }
    }

    return { applied, totalMigrations: migrations.length };
  });
}

if (require.main === module) {
  const command = (process.argv[2] || 'migrate').toLowerCase();
  (async () => {
    if (command === 'info') {
      const rows = await info();
      console.table(rows);
    } else if (command === 'validate') {
      const res = await validate();
      console.log(`Flyway validate OK (${res.appliedCount}/${res.totalFiles} migrations đã áp dụng).`);
    } else if (command === 'migrate') {
      const target = process.env.FLYWAY_TARGET || undefined;
      const res = await migrate(defaultPool, { target });
      if (res.applied.length) {
        console.log('Flyway đã áp dụng:', res.applied.map(r => `V${r.version} (${r.executionTimeMs}ms)`).join(', '));
      } else {
        console.log(`Flyway: cơ sở dữ liệu đã ở phiên bản mới nhất (${res.totalMigrations} migrations).`);
      }
    } else {
      throw new Error(`Lệnh không hợp lệ: ${command}. Dùng: migrate | info | validate`);
    }
  })()
    .finally(() => defaultPool.end())
    .catch((error) => {
      console.error(error.message || error);
      process.exitCode = 1;
    });
}

module.exports = {
  HISTORY_TABLE,
  crc32,
  compareVersions,
  splitSqlStatements,
  loadMigrations,
  migrate,
  info,
  validate
};
