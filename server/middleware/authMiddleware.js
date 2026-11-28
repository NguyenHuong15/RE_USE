/*
 * FILE   : server/middleware/authMiddleware.js
 * CHỦ FILE: TV2 – Authentication
 * NHIỆM VỤ: verifyToken – đọc JWT, rồi kiểm tra tài khoản trong DB để token cũ của
 *           tài khoản bị khóa/đã xóa không còn dùng được (trước đây vẫn dùng được tới 7 ngày).
 */
const jwt = require('jsonwebtoken');

const verifyToken = async (req, res, next) => {
  const authHeader = req.headers['authorization'] || '';
  const match = /^Bearer\s+(\S+)$/i.exec(authHeader);
  const token = match && match[1];

  if (!token) {
    return res.status(401).json({
      success: false,
      message: 'Vui lòng đăng nhập để tiếp tục.'
    });
  }

  let decoded;
  try {
    decoded = jwt.verify(token, process.env.JWT_SECRET);
  } catch (error) {
    return res.status(401).json({
      success: false,
      message: 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn.'
    });
  }

  try {
    // require lười để test có thể thay pool giả
    const pool = require('../config/database');
    const [rows] = await pool.query('SELECT email, status FROM users WHERE id = ? LIMIT 1', [decoded.id]);
    if (!rows.length) {
      return res.status(401).json({ success: false, message: 'Tài khoản không còn tồn tại.' });
    }
    if (rows[0].status !== 'active') {
      return res.status(403).json({
        success: false,
        message: 'Tài khoản của bạn đã bị khóa. Vui lòng liên hệ quản trị viên.'
      });
    }
    if (decoded.email !== rows[0].email) {
      return res.status(401).json({ success: false, message: 'Phiên đăng nhập đã hết hiệu lực. Vui lòng đăng nhập lại.' });
    }
  } catch (error) {
    console.error('[verifyToken] Không kiểm tra được tài khoản:', error);
    return res.status(500).json({ success: false, message: 'Lỗi máy chủ.' });
  }

  req.user = decoded;
  return next();
};

module.exports = { verifyToken };
