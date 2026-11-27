'use strict';

/*
 * FILE   : server/controllers/reportController.js
 * NHIỆM VỤ: Người dùng báo cáo tin đăng vi phạm (bảng reports).
 *   POST /api/reports  { product_id, reason }  -> cần đăng nhập
 * Quản trị viên xem/xử lý báo cáo ở /api/admin/reports (adminController).
 */

const pool = require('../config/database');

const MIN_REASON = 10;
const MAX_REASON = 1000;

function fail(res, status, message) {
  return res.status(status).json({ success: false, message });
}

exports.create = async (req, res) => {
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const rawId = String(body.product_id === undefined ? '' : body.product_id);
    if (!/^[1-9]\d{0,9}$/.test(rawId)) return fail(res, 400, 'product_id không hợp lệ');
    const productId = Number(rawId);

    const reason = typeof body.reason === 'string' ? body.reason.trim() : '';
    if (reason.length < MIN_REASON || reason.length > MAX_REASON) {
      return fail(res, 400, `Lý do báo cáo phải dài từ ${MIN_REASON} đến ${MAX_REASON} ký tự`);
    }

    const userId = Number(req.user && req.user.id);
    const [users] = await pool.query('SELECT id, status FROM users WHERE id = ?', [userId]);
    if (!users.length) return fail(res, 401, 'Tài khoản không tồn tại');
    if (users[0].status !== 'active') return fail(res, 403, 'Tài khoản đã bị khóa');

    const [products] = await pool.query('SELECT id, user_id, status FROM products WHERE id = ?', [productId]);
    if (!products.length || !['approved', 'sold'].includes(products[0].status)) {
      return fail(res, 404, 'Không tìm thấy sản phẩm');
    }
    if (products[0].user_id === userId) return fail(res, 400, 'Bạn không thể báo cáo tin của chính mình');

    const [dup] = await pool.query(
      "SELECT id FROM reports WHERE user_id = ? AND product_id = ? AND status = 'pending' LIMIT 1",
      [userId, productId]
    );
    if (dup.length) return fail(res, 409, 'Bạn đã báo cáo tin này, vui lòng chờ quản trị viên xử lý');

    const [result] = await pool.query(
      'INSERT INTO reports (user_id, product_id, reason) VALUES (?, ?, ?)',
      [userId, productId, reason]
    );
    return res.status(201).json({
      success: true,
      message: 'Đã gửi báo cáo. Cảm ơn bạn đã giúp REUSE an toàn hơn.',
      data: { id: result.insertId, product_id: productId, status: 'pending' }
    });
  } catch (err) {
    console.error('[reportController.create]', err);
    return fail(res, 500, 'Lỗi máy chủ, vui lòng thử lại sau');
  }
};
