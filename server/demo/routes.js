const express = require("express");
const QRCode = require("qrcode");
const pool = require("../config/database");
const { verifyToken } = require("../middleware/authMiddleware");
const { HOME_FEE, VOUCHER, PAYMENT_METHODS } = require("./market");
const { withMarket } = require("./store");

const router = express.Router();
const isolated = process.env.REUSE_DEMO === "1";

function groupUrl() {
  const fallback = "https://github.com/nguyenquochung25206-hub/BAN_DO_CU";
  try {
    const url = new URL(process.env.REUSE_GROUP_URL || fallback);
    return url.protocol === "https:" && !url.username && !url.password ? url.href : fallback;
  } catch {
    return fallback;
  }
}

function handle(callback) {
  return async (req, res, next) => {
    try {
      const data = await callback(req);
      if (data === null) return res.status(404).json({ success: false, message: "Không tìm thấy sản phẩm." });
      res.json({ success: true, data });
    } catch (error) {
      next(error);
    }
  };
}

function handleMarket(callback) {
  return handle(req => withMarket((market, connection) => callback(req, market, connection)));
}

async function product(req, connection, lock = false) {
  const id = Number(req.params.id);
  if (!/^[1-9]\d{0,9}$/.test(req.params.id) || id > 2147483647) {
    throw Object.assign(new Error("ID sản phẩm không hợp lệ."), { status: 400 });
  }
  const [[row]] = await connection.query(
    "SELECT id, user_id AS sellerId, name, price, status FROM products WHERE id = ? AND status IN ('approved', 'sold')" +
      (lock && !isolated ? " FOR UPDATE" : ""),
    [id]
  );
  if (!row) throw Object.assign(new Error("Tin đăng chưa được công khai."), { status: 404 });
  return row;
}

router.get("/config", handle(() => ({
  enabled: true, integrated: !isolated, groupUrl: groupUrl(), homeFee: HOME_FEE,
  voucher: VOUCHER, offerReplacement: true, paymentMethods: PAYMENT_METHODS
})));
router.get("/products/:id/public", handleMarket(async (req, market, connection) => market.view(await product(req, connection), null)));
router.use(verifyToken, async (req, res, next) => {
  try {
    const [[user]] = await pool.query("SELECT id, full_name AS name, role FROM users WHERE id = ?", [req.user.id]);
    if (!user) return res.status(401).json({ success: false, message: "Tài khoản không tồn tại." });
    req.demoUser = user;
    next();
  } catch (error) {
    next(error);
  }
});

router.get("/dashboard", handleMarket((req, market) => market.dashboard(req.demoUser)));
router.post("/wallet/top-up", handleMarket((req, market) => market.topUp(req.demoUser, req.body?.amount)));
router.get("/products/:id", handleMarket(async (req, market, connection) => market.view(await product(req, connection), req.demoUser)));
router.get("/products/:id/payment-qr", handle(async req => {
  const details = await withMarket(async (market, connection) => market.paymentDetails(await product(req, connection), req.demoUser));
  const method = details.method === "bank" ? "CHUYEN KHOAN" : "MOMO";
  const payload = `REUSE DEMO | ${details.reference} | ${method} | ${details.total} VND | KHONG CHUYEN TIEN`;
  return { image: await QRCode.toDataURL(payload, { width: 208, margin: 4 }) };
}));
router.get("/products/:id/chat/:buyerId", handleMarket(async (req, market, connection) =>
  market.messages(await product(req, connection), req.demoUser, Number(req.params.buyerId))
));
router.post("/products/:id/:action", handleMarket(async (req, market, connection) => ({
  message: market.act(await product(req, connection, true), req.demoUser, req.params.action, req.body || {})
})));

module.exports = router;
