'use strict';

/*
 * FILE   : server/middleware/securityMiddleware.js
 * CHỦ FILE: TV6 – Backend/Database/Admin & Tích hợp
 * NHIỆM VỤ: Header bảo mật cơ bản + giới hạn số lần gọi (rate limit) trong RAM, không cần thư viện ngoài.
 * LƯU Ý  : Rate limit lưu trong RAM của 1 tiến trình; đủ cho đồ án/1 server. Triển khai nhiều server
 *          hoặc sau proxy thì cần Redis và cấu hình app.set('trust proxy', ...).
 */

function securityHeaders(req, res, next) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
}

/**
 * createRateLimiter({ windowMs, max, message })
 * Mỗi IP chỉ được gọi tối đa `max` lần trong `windowMs`; quá thì trả 429.
 */
function createRateLimiter({ windowMs = 15 * 60 * 1000, max = 30, message, now = Date.now } = {}) {
  const hits = new Map(); // ip -> { count, resetAt }

  const timer = setInterval(() => {
    const t = now();
    for (const [key, entry] of hits) if (entry.resetAt <= t) hits.delete(key);
  }, windowMs);
  if (timer.unref) timer.unref(); // không giữ tiến trình sống

  return function rateLimit(req, res, next) {
    const key = req.ip || (req.socket && req.socket.remoteAddress) || 'unknown';
    const t = now();
    let entry = hits.get(key);
    if (!entry || entry.resetAt <= t) {
      entry = { count: 0, resetAt: t + windowMs };
      hits.set(key, entry);
    }
    entry.count += 1;
    if (entry.count > max) {
      const retryAfter = Math.max(1, Math.ceil((entry.resetAt - t) / 1000));
      res.setHeader('Retry-After', String(retryAfter));
      return res.status(429).json({
        success: false,
        message: message || 'Bạn thao tác quá nhiều lần, vui lòng thử lại sau ít phút.'
      });
    }
    return next();
  };
}

module.exports = { securityHeaders, createRateLimiter };
