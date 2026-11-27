const pool = require('../config/database');

const User = {
  findByEmail: async (email) => {
    const [rows] = await pool.query('SELECT * FROM users WHERE email = ?', [email]);
    return rows[0];
  },

  findByPhone: async (digits) => {
    const [rows] = await pool.query(
      "SELECT * FROM users WHERE REGEXP_REPLACE(phone, '[^0-9]', '') = ? LIMIT 2",
      [digits]
    );
    return rows.length === 1 ? rows[0] : undefined;
  },

  findById: async (id) => {
    const [rows] = await pool.query(
      'SELECT id, full_name, email, phone, avatar, role, status, created_at FROM users WHERE id = ?',
      [id]
    );
    return rows[0];
  },

  create: async ({ full_name, email, password, phone, avatar = null }, db = pool) => {
    const [result] = await db.query(
      'INSERT INTO users (full_name, email, password, phone, avatar, role, status) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [full_name, email, password, phone || null, avatar || null, 'user', 'active']
    );
    return result.insertId;
  },

  updateProfile: async (id, { full_name, phone, avatar }) => {
    const [result] = await pool.query(
      'UPDATE users SET full_name = ?, phone = ?, avatar = COALESCE(?, avatar) WHERE id = ?',
      [full_name, phone || null, avatar || null, id]
    );
    return result.affectedRows > 0;
  }
};

module.exports = User;
