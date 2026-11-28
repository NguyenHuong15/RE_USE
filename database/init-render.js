const { mkdir, writeFile } = require("node:fs/promises");
const path = require("node:path");
const bcrypt = require("bcryptjs");
const defaultPool = require("../server/config/database");
const uploadDir = require("../server/config/uploads");
const { migrate } = require("./migrate");

async function restorePreservedUploads(pool) {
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

async function ensureAdmin(pool) {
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

async function initialize(pool = defaultPool, options = {}) {
  const skipSampleData = options.skipSampleData ?? (process.env.REUSE_SKIP_SEED === "true");
  const target = options.target || (skipSampleData ? "2" : process.env.FLYWAY_TARGET || undefined);
  const result = await migrate(pool, { target });
  await ensureAdmin(pool);
  if (process.env.RENDER === "true") await restorePreservedUploads(pool);
  return result;
}

if (require.main === module) {
  initialize()
    .then((result) => {
      if (result.applied.length) {
        console.log("Flyway migrations đã chạy:", result.applied.map((r) => `V${r.version}`).join(", "));
      } else {
        console.log("Flyway: DB đã ở phiên bản mới nhất.");
      }
    })
    .finally(() => defaultPool.end())
    .catch((error) => {
      console.error("Không thể khởi tạo MySQL:", error.code || error.message);
      process.exitCode = 1;
    });
}

module.exports = { initialize };
