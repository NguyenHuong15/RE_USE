const { mkdir, readFile, writeFile } = require("node:fs/promises");
const path = require("node:path");
const bcrypt = require("bcryptjs");
const pool = require("../server/config/database");
const uploadDir = require("../server/config/uploads");

async function restorePreservedUploads() {
  let files;
  try {
    [files] = await pool.query(`
      SELECT image_url, contents
      FROM render_preserved_uploads AS file
      WHERE EXISTS (SELECT 1 FROM product_images WHERE image_url = file.image_url)
         OR EXISTS (SELECT 1 FROM users WHERE avatar = file.image_url)
    `);
  } catch (error) {
    if (error.code === "ER_NO_SUCH_TABLE") return;
    throw error;
  }

  for (const file of files) {
    const parts = /^\/uploads\/(products|avatars)\/([A-Za-z0-9_-]+\.(?:jpe?g|png|webp))$/.exec(file.image_url);
    if (!parts || !Buffer.isBuffer(file.contents)) throw new Error("Ảnh lưu trên Render không hợp lệ.");
    const directory = path.join(uploadDir, parts[1]);
    await mkdir(directory, { recursive: true });
    await writeFile(path.join(directory, parts[2]), file.contents);
  }
}

async function ensureAdmin() {
  const email = (process.env.REUSE_ADMIN_EMAIL || "").trim().toLowerCase();
  const password = process.env.REUSE_ADMIN_PASSWORD || "";
  if (!email && !password) return;
  if (
    email.length > 150 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    password.length < 12 || Buffer.byteLength(password) > 72
  ) {
    throw new Error("Cần email quản trị hợp lệ và mật khẩu từ 12 ký tự, tối đa 72 byte.");
  }

  const findAdmin = async () => {
    const [[account]] = await pool.execute("SELECT role FROM users WHERE email = ?", [email]);
    if (account && account.role !== "admin") {
      throw new Error("Email quản trị đã được dùng cho tài khoản thường.");
    }
    return account;
  };
  if (await findAdmin()) return;

  const hash = await bcrypt.hash(password, 12);
  try {
    await pool.execute(
      "INSERT INTO users (full_name, email, password, role) VALUES (?, ?, ?, 'admin')",
      ["Quản trị viên", email, hash]
    );
  } catch (error) {
    if (error.code !== "ER_DUP_ENTRY" || !await findAdmin()) throw error;
  }
}

async function initialize() {
  const schema = await readFile(path.join(__dirname, "schema.sql"), "utf8");
  // Chỉ đọc các khối định nghĩa bảng. Bỏ qua lệnh reset và chọn database trong schema.sql.
  const tables = schema.match(/^CREATE TABLE \w+ \([\s\S]*?^\);/gm);
  if (!tables) throw new Error("Không tìm thấy định nghĩa bảng trong schema.sql.");
  for (const statement of tables) {
    await pool.query(statement.replace("CREATE TABLE ", "CREATE TABLE IF NOT EXISTS "));
  }
  for (const statement of schema.match(/^CREATE INDEX \w+ ON \w+\([^;]+\);/gm) || []) {
    try {
      await pool.query(statement);
    } catch (error) {
      if (error.code !== "ER_DUP_KEYNAME") throw error;
    }
  }

  const [[category]] = await pool.query("SELECT id FROM categories LIMIT 1");
  if (!category) {
    const seed = await readFile(path.join(__dirname, "seed.sql"), "utf8");
    const categorySeed = seed.match(/^INSERT INTO categories \(name, description\) VALUES\s*[\s\S]*?;/m);
    if (!categorySeed) throw new Error("Không tìm thấy danh mục mặc định trong seed.sql.");
    await pool.query(`${categorySeed[0].slice(0, -1)} ON DUPLICATE KEY UPDATE id = id`);
  }

  await ensureAdmin();
  if (process.env.RENDER === "true") await restorePreservedUploads();
}

initialize()
  .finally(() => pool.end())
  .catch((error) => {
    console.error("Không thể khởi tạo MySQL:", error.code || error.message);
    process.exitCode = 1;
  });
