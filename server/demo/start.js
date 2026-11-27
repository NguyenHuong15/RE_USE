require("dotenv").config();
const fs = require("node:fs/promises");
const { constants } = require("node:fs");
const path = require("node:path");
const { randomBytes } = require("node:crypto");
const bcrypt = require("bcryptjs");
const mysql = require("mysql2/promise");

const root = path.resolve(__dirname, "../..");
const demoDB = "reuse_marketplace_demo";
const stateDir = path.join(root, ".reuse-demo");

async function prepareUploads() {
  const dest = path.join(stateDir, "uploads", "products");
  await fs.mkdir(dest, { recursive: true });
  for (const id of [1, 2, 3, 4, 5, 6, 7]) {
    const name = "sample-" + id + ".jpg";
    try {
      await fs.copyFile(path.join(root, "server", "uploads", "products", name), path.join(dest, name), constants.COPYFILE_EXCL);
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
    }
  }
}

async function prepareDatabase() {
  const db = await mysql.createConnection({
    host: process.env.DB_HOST || "localhost", port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || "root", password: process.env.DB_PASSWORD || "",
    charset: "utf8mb4", multipleStatements: true
  });
  try {
    const [[{ acquired }]] = await db.query("SELECT GET_LOCK(?, 10) AS acquired", [demoDB + "_setup"]);
    if (acquired !== 1) throw new Error("Đang có một tiến trình chuẩn bị dữ liệu thử.");
    await db.query("CREATE DATABASE IF NOT EXISTS " + demoDB + " CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci");
    await db.query("USE " + demoDB);
    const [[{ database }]] = await db.query("SELECT DATABASE() AS \`database\`");
    if (database !== demoDB) throw new Error("Không chọn được cơ sở dữ liệu thử.");
    const schema = (await fs.readFile(path.join(root, "database", "schema.sql"), "utf8"))
      .replace(/^(?:CREATE DATABASE|USE |DROP TABLE|CREATE INDEX)\b[^;]*;/gm, "")
      .replace(/^CREATE TABLE /gm, "CREATE TABLE IF NOT EXISTS ");
    const seed = (await fs.readFile(path.join(root, "database", "seed.sql"), "utf8"))
      .replace(/^USE reuse_marketplace;/m, "");
    if (/^\s*(?:CREATE DATABASE|DROP (?:DATABASE|TABLE)|USE\s+)/im.test(schema + seed)) {
      throw new Error("Cần kiểm tra lại câu lệnh khởi tạo dữ liệu thử.");
    }
    await db.query(schema);
    const [[{ count }]] = await db.query("SELECT COUNT(*) AS count FROM users");
    if (count) return;
    const [admin, user] = await Promise.all([bcrypt.hash("Admin@123", 10), bcrypt.hash("123456", 10)]);
    await db.beginTransaction();
    try {
      await db.query(seed);
      await db.query("UPDATE users SET password = ? WHERE email = 'admin@reuse.vn'", [admin]);
      await db.query("UPDATE users SET password = ? WHERE email IN ('an@reuse.vn','binh@reuse.vn','chau@reuse.vn')", [user]);
      await db.commit();
    } catch (error) {
      await db.rollback();
      throw error;
    }
  } finally {
    await db.end();
  }
}

async function start() {
  await prepareUploads();
  await prepareDatabase();
  process.env.REUSE_DEMO = "1";
  process.env.DB_NAME = demoDB;
  process.env.REUSE_UPLOAD_DIR = path.join(stateDir, "uploads");
  process.env.JWT_SECRET = randomBytes(32).toString("hex");
  const port = Number(process.env.REUSE_DEMO_PORT || 3002);
  const server = require("../server").listen(port, () => {
    console.log("REUSE thử nghiệm chạy tại http://localhost:" + server.address().port);
  });
  server.on("error", error => { console.error(error.message); process.exitCode = 1; });
}

start().catch(error => {
  console.error("Không thể khởi động bản thử nghiệm:", error.message);
  process.exitCode = 1;
});
