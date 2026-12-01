'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const bcrypt = require('bcryptjs');
const mysql = require('mysql2/promise');
const { loadMigrations, splitSqlStatements, crc32, info, validate, migrate, HISTORY_TABLE } = require('../database/migrate');
const { initialize } = require('../database/init-render');

test('flyway: đọc đúng thứ tự V1–V4 và tách câu lệnh SQL chuẩn', async () => {
  const migrations = await loadMigrations();
  assert.deepEqual(
    migrations.map((m) => m.version),
    ['1', '2', '3', '4']
  );
  assert.equal(migrations[0].script, 'V1__init_schema.sql');
  assert.equal(migrations[1].script, 'V2__add_trade_and_oauth_tables.sql');
  assert.equal(migrations[2].script, 'V3__seed_sample_data.sql');
  assert.equal(migrations[3].script, 'V4__store_product_image_files.sql');

  // Kiểm tra tách SQL không cắt nhầm dấu ; trong chuỗi hoặc comment
  const stmts = splitSqlStatements(`
    -- comment có dấu ; ở đây
    INSERT INTO t VALUES ('abc;def');
    /* block comment ; */
    SELECT 1;
  `);
  assert.equal(stmts.length, 2);
  assert.match(stmts[0], /'abc;def'/);
  assert.equal(stmts[1], 'SELECT 1');

  // Checksum ổn định giữa CRLF và LF
  assert.equal(crc32('SELECT 1;\r\nSELECT 2;'), crc32('SELECT 1;\nSELECT 2;'));
});

const runMysql = process.env.TV5_TEST_MYSQL === '1';

test('flyway + init-render: chạy V1–V4 trên MySQL thật, giữ dữ liệu khi restart', { skip: !runMysql }, async (t) => {
  require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
  const tempDb = `reuse_flyway_test_${Date.now()}`;
  const adminConn = await mysql.createConnection({
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || ''
  });

  await adminConn.query(`CREATE DATABASE \`${tempDb}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  const pool = mysql.createPool({
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: tempDb,
    charset: 'utf8mb4'
  });

  t.after(async () => {
    await pool.end();
    await adminConn.query(`DROP DATABASE IF EXISTS \`${tempDb}\``);
    await adminConn.end();
  });

  // Bỏ qua dữ liệu mẫu nhưng vẫn tạo bảng lưu ảnh.
  const first = await initialize(pool, { skipSampleData: true });
  assert.deepEqual(first.applied.map((m) => m.version), ['1', '2', '4']);

  await pool.query(
    "INSERT INTO users (full_name, email, password, role, status) VALUES ('Real User', 'real@example.com', 'hash', 'user', 'active')"
  );

  // Kiểm tra flyway info: V1, V2 Success; V3 Pending
  const midInfo = await info(pool);
  assert.deepEqual(midInfo.map((r) => [r.version, r.state]), [
    ['1', 'Success'],
    ['2', 'Success'],
    ['3', 'Pending'],
    ['4', 'Success']
  ]);

  // Bước 2: Chạy full initialize -> chỉ áp dụng V3
  const second = await initialize(pool, { skipSampleData: false });
  assert.deepEqual(second.applied.map((m) => m.version), ['3']);

  const [[counts]] = await pool.query(`
    SELECT
      (SELECT COUNT(*) FROM users) AS u,
      (SELECT COUNT(*) FROM categories) AS c,
      (SELECT COUNT(*) FROM products) AS p,
      (SELECT COUNT(*) FROM product_images) AS i,
      (SELECT COUNT(*) FROM wishlists) AS w,
      (SELECT COUNT(*) FROM reports) AS r,
      (SELECT COUNT(*) FROM marketplace_trade_state) AS m,
      (SELECT COUNT(*) FROM ${HISTORY_TABLE} WHERE success = 1) AS h
  `);
  assert.deepEqual(counts, { u: 5, c: 7, p: 7, i: 7, w: 3, r: 1, m: 1, h: 4 });

  // Kiểm tra mật khẩu bcrypt thật hoạt động ngay từ V3 SQL
  const [[adminUser]] = await pool.query("SELECT password FROM users WHERE email = 'admin@reuse.vn'");
  const [[anUser]] = await pool.query("SELECT id, password FROM users WHERE email = 'an@reuse.vn'");
  assert.equal(await bcrypt.compare('Admin@123', adminUser.password), true);
  assert.equal(await bcrypt.compare('123456', anUser.password), true);

  // Kiểm tra sản phẩm iPhone 12 gắn đúng user_id thật của an@reuse.vn
  const [[iphone]] = await pool.query("SELECT user_id FROM products WHERE name = 'iPhone 12 64GB'");
  assert.equal(iphone.user_id, anUser.id);

  // Bước 3: Validate OK & chạy lại lần nữa (giả lập Render restart) không áp dụng lại migration nào
  const valid = await validate(pool);
  assert.deepEqual(valid, { valid: true, appliedCount: 4, totalFiles: 4 });

  const third = await migrate(pool);
  assert.deepEqual(third.applied, []);

  // Bước 4: Kiểm tra phát hiện sai checksum nếu history bị lệch
  await pool.query(`UPDATE ${HISTORY_TABLE} SET checksum = 12345 WHERE version = '3'`);
  await assert.rejects(validate(pool), /Sai checksum ở V3/);
});
