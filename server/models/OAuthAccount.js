const pool = require('../config/database');
const User = require('./User');

let tableReady;

function ensureTable() {
  // Áp dụng cho cả database REUSE đang có dữ liệu và bản cài mới.
  tableReady ??= pool.query(`CREATE TABLE IF NOT EXISTS user_oauth_accounts (
    provider VARCHAR(16) NOT NULL,
    provider_id VARBINARY(255) NOT NULL,
    user_id INT NOT NULL,
    PRIMARY KEY (provider, provider_id),
    UNIQUE (user_id, provider),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  ) ENGINE=InnoDB`).catch(error => {
    tableReady = undefined;
    throw error;
  });
  return tableReady;
}

async function findUser(provider, providerId) {
  await ensureTable();
  const [rows] = await pool.query(
    'SELECT user_id FROM user_oauth_accounts WHERE provider = ? AND provider_id = ?',
    [provider, Buffer.from(providerId)]
  );
  return rows.length ? User.findById(rows[0].user_id) : undefined;
}

async function createUser(provider, providerId, profile) {
  const db = await pool.getConnection();
  try {
    await db.beginTransaction();
    const userId = await User.create(profile, db);
    await linkUser(provider, providerId, userId, db);
    await db.commit();
    return userId;
  } catch (error) {
    await db.rollback();
    throw error;
  } finally {
    db.release();
  }
}

async function linkUser(provider, providerId, userId, db = pool) {
  await db.query('INSERT INTO user_oauth_accounts (provider, provider_id, user_id) VALUES (?, ?, ?)', [
    provider, Buffer.from(providerId), userId
  ]);
}

module.exports = { findUser, createUser, linkUser };
