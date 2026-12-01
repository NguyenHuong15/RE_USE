/*
 * Pool giả lập MySQL bằng node:sqlite (RAM) – chỉ dùng cho test tích hợp, KHÔNG dùng khi chạy thật.
 * Nạp database/schema.sql + seed.sql (đã chuyển cú pháp MySQL -> SQLite) và hash mật khẩu mẫu.
 * Cần Node >= 22.13 (node:sqlite). Nếu thiếu, test tích hợp tự bỏ qua.
 */
const fs = require("node:fs");
const path = require("node:path");

function createSqlitePool() {
  const { DatabaseSync } = require("node:sqlite");
  const bcrypt = require("bcryptjs");
  const root = path.join(__dirname, "..", "..");
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON");

  const schema = fs.readFileSync(path.join(root, "database", "schema.sql"), "utf8")
    .replace(/CREATE DATABASE[^;]*;/g, "").replace(/USE [^;]*;/g, "").replace(/DROP TABLE[^;]*;/g, "")
    .replace(/INT AUTO_INCREMENT PRIMARY KEY/g, "INTEGER PRIMARY KEY AUTOINCREMENT")
    .replace(/ENUM\([^)]*\)/g, "TEXT").replace(/DECIMAL\(\d+,\d+\)/g, "REAL")
    .replace(/UNIQUE KEY \w+ \(([^)]*)\)/g, "UNIQUE ($1)");
  db.exec(schema);
  db.exec(fs.readFileSync(path.join(root, "database", "seed.sql"), "utf8").replace(/USE [^;]*;/g, ""));
  for (const [email, pw] of [["admin@reuse.vn", "Admin@123"], ["an@reuse.vn", "123456"], ["binh@reuse.vn", "123456"], ["chau@reuse.vn", "123456"]]) {
    db.prepare("UPDATE users SET password = ? WHERE email = ?").run(bcrypt.hashSync(pw, 4), email);
  }

  function run(sql, params = []) {
    sql = sql.replace(/\bFOR UPDATE\b/g, "").replace(/\bENGINE=InnoDB\b/g, "")
      .replace(/\s+COLLATE utf8mb4_unicode_ci\b/g, "");
    params = params.map((v) => (typeof v === "boolean" ? Number(v) : v === undefined ? null : v));
    const st = db.prepare(sql);
    if (/^\s*(SELECT|WITH)/i.test(sql)) return [st.all(...params).map((r) => ({ ...r })), []];
    let r;
    try { r = st.run(...params); } catch (e) { if (/UNIQUE constraint/.test(e.message)) e.code = "ER_DUP_ENTRY"; throw e; }
    return [{ insertId: Number(r.lastInsertRowid), affectedRows: Number(r.changes) }, []];
  }
  const connection = () => ({
    query: async (s, p) => run(s, p),
    execute: async (s, p) => run(s, p),
    beginTransaction: async () => db.exec("BEGIN"),
    commit: async () => db.exec("COMMIT"),
    rollback: async () => { try { db.exec("ROLLBACK"); } catch (e) { /* bỏ qua */ } },
    release() {},
  });
  return { query: async (s, p) => run(s, p), getConnection: async () => connection(), end: async () => db.close() };
}

module.exports = { createSqlitePool };
