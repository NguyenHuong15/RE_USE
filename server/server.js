/*
 * FILE   : server/server.js
 * CHỦ FILE: TV6 – Backend/Database/Admin & Tích hợp
 * BRANCH : feature/tv6-admin
 * NHIỆM VỤ: Khởi tạo Express, gắn routes
 * IMPLEMENTED:
 *   [x] Gắn đủ route của 6 thành viên (auth, products, categories, wishlist, users, reports, admin)
 *   [x] Phục vụ thư mục client và uploads, trang 404, xử lý lỗi chung
 *   [x] module.exports = app để test tích hợp; chỉ listen khi chạy trực tiếp (node server/server.js)
 *   [x] Header bảo mật, rate limit đăng nhập/đăng ký, CORS cấu hình được, bắt buộc JWT_SECRET khi chạy thật
 * LƯU Ý  : Chỉ chủ file được sửa. Cần đổi -> báo nhóm trước (xem docs/task-assignment.md).
 */

require("dotenv").config();
const path = require("path");
const express = require("express");
const cors = require("cors");
const pool = require("./config/database");
const { securityHeaders, createRateLimiter } = require("./middleware/securityMiddleware");

const app = express();
if (process.env.RENDER === "true") app.set("trust proxy", 1);
app.disable("x-powered-by");
app.use(securityHeaders);
// Frontend và API cùng origin nên mặc định KHÔNG mở CORS; cần thì đặt CORS_ORIGIN=http://a.com,http://b.com
app.use(cors({ origin: process.env.CORS_ORIGIN ? process.env.CORS_ORIGIN.split(",").map((o) => o.trim()) : false }));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// File tĩnh
app.use("/uploads", express.static(require("./config/uploads")));
app.get("/uploads/products/:filename", async (req, res, next) => {
  const { filename } = req.params;
  if (!/^[a-zA-Z0-9_-]+\.(?:jpe?g|png|webp)$/i.test(filename)) return next();
  try {
    const [[file]] = await pool.query(
      "SELECT f.contents FROM product_image_files f JOIN product_images i ON i.id = f.image_id WHERE i.image_url = ? LIMIT 1",
      ["/uploads/products/" + filename]
    );
    if (!file) return next();
    res.type(path.extname(filename)).send(Buffer.from(file.contents));
  } catch (error) {
    next(error);
  }
});
app.use(require("./routes/privacyRoutes"));
app.use(express.static(path.join(__dirname, "..", "client")));

// Chống dò mật khẩu / spam đăng ký
const authLimiter = createRateLimiter({ windowMs: 15 * 60 * 1000, max: 30 });
app.use("/api/auth/login", authLimiter);
app.use("/api/auth/register", authLimiter);
app.use("/api/auth/oauth/exchange", authLimiter);

// API routes (mỗi route do 1 thành viên sở hữu)
app.use("/api/auth", require("./routes/authRoutes"));           // TV2
app.use("/api/products", require("./routes/productRoutes"));    // TV3 (+TV4 dùng)
app.use("/api/categories", require("./routes/categoryRoutes")); // TV3
app.use("/api/wishlist", require("./routes/wishlistRoutes"));   // TV5
app.use("/api/users", require("./routes/userRoutes"));          // TV5
app.use("/api/reports", require("./routes/reportRoutes"));      // TV6 (báo cáo tin vi phạm)
app.use("/api/admin", require("./routes/adminRoutes"));         // TV6

app.use("/api/demo", require("./demo/routes"));

app.get("/api/health", async (req, res) => {
  try {
    await pool.query("SELECT 1");
    return res.status(200).json({
      success: true,
      data: { status: "ok", database: "connected" }
    });
  } catch (error) {
    console.error("[HEALTH] Database unavailable:", error);
    return res.status(503).json({
      success: false,
      message: "Không thể kết nối cơ sở dữ liệu"
    });
  }
});

// 404
app.use("/api", (req, res) => res.status(404).json({ success: false, message: "API không tồn tại" }));
app.use((req, res) => res.status(404).sendFile(path.join(__dirname, "..", "client", "pages", "404.html")));

// Xử lý lỗi chung
app.use((err, req, res, next) => {
  const status =
    Number.isInteger(err.status) && err.status >= 400 && err.status <= 599
      ? err.status
      : 500;
  if (status >= 500) console.error("[SERVER ERROR]", err);

  return res.status(status).json({
    success: false,
    message: status >= 500 ? "Lỗi máy chủ" : err.message || "Yêu cầu không hợp lệ"
  });
});

const PORT = process.env.PORT || 3000;
if (require.main === module) {
  // Fail-fast: thiếu JWT_SECRET thì mọi đăng nhập sẽ lỗi 500 một cách khó hiểu
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET === "doi_thanh_chuoi_bi_mat_cua_nhom") {
    console.error("Thiếu JWT_SECRET trong .env (hoặc chưa đổi giá trị mẫu). Sao chép .env.example thành .env và đặt chuỗi bí mật riêng.");
    process.exit(1);
  }
  app.listen(PORT, () => console.log(`REUSE chạy tại http://localhost:${PORT}`));
}

module.exports = app;
