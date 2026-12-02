/*
 * Test tích hợp toàn hệ thống: chạy app Express thật trên DB SQLite trong RAM (xem helpers/sqlite-pool.js).
 * Bao phủ: tài khoản, sản phẩm, đăng/sửa/xóa tin, quản trị, báo cáo vi phạm, yêu thích, hồ sơ, trang tĩnh.
 * Chạy: npm test   (cần Node >= 22.13; thấp hơn thì test này tự bỏ qua)
 * Test sạch dữ liệu: ảnh upload được xóa qua API; không đụng tới ảnh mẫu hay database thật.
 */
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");

let sqliteAvailable = true;
try { require("node:sqlite"); } catch (e) { sqliteAvailable = false; }

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
let server, base, pool;
const tokens = {};

async function api(method, url, { token, body, form } = {}) {
  const headers = {};
  if (token) headers.Authorization = "Bearer " + token;
  let payload;
  if (form) payload = form;
  else if (body) { headers["Content-Type"] = "application/json"; payload = JSON.stringify(body); }
  const res = await fetch(base + url, { method, headers, body: payload });
  let json = null;
  try { json = await res.json(); } catch (e) { /* không phải JSON */ }
  return { status: res.status, json };
}

function productForm(name) {
  const f = new FormData();
  f.append("name", name); f.append("price", "3000000"); f.append("category_id", "1");
  f.append("condition", "good"); f.append("location", "Hà Nội"); f.append("description", "Máy còn tốt, đầy đủ phụ kiện");
  f.append("images", new Blob([PNG], { type: "image/png" }), "a.png");
  return f;
}

before(async () => {
  if (!sqliteAvailable) return;
  process.env.JWT_SECRET = "test-secret";
  const { createSqlitePool } = require("./helpers/sqlite-pool");
  pool = createSqlitePool();
  const dbPath = require.resolve("../server/config/database.js");
  require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: pool };
  const app = require("../server/server.js");
  server = await new Promise((resolve) => { const s = app.listen(0, "127.0.0.1", () => resolve(s)); });
  base = "http://127.0.0.1:" + server.address().port;
  for (const [key, email, pw] of [["admin", "admin@reuse.vn", "Admin@123"], ["an", "an@reuse.vn", "123456"], ["binh", "binh@reuse.vn", "123456"]]) {
    const r = await api("POST", "/api/auth/login", { body: { email, password: pw } });
    tokens[key] = r.json.data.token;
  }
});

after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  if (pool) await pool.end();
});

const opts = { skip: !sqliteAvailable && "cần Node >= 22.13 (node:sqlite)" };

test("health + trang tĩnh + 404", opts, async () => {
  assert.equal((await api("GET", "/api/health")).json.data.database, "connected");
  for (const [url, code] of [["/", 200], ["/index.html", 200], ["/pages/register.html", 200], ["/pages/admin.html", 200], ["/register.html", 404], ["/uploads/products/sample-1.jpg", 200]]) {
    assert.equal((await fetch(base + url)).status, code, url);
  }
  const html = await (await fetch(base + "/khong-co-trang")).text();
  assert.match(html, /Về trang chủ/);
});

test("đăng ký, đăng nhập, trùng email, sai mật khẩu", opts, async () => {
  const body = { full_name: "Test User", email: "test@reuse.vn", phone: "0944444444", password: "abc123", confirm_password: "abc123" };
  assert.equal((await api("POST", "/api/auth/register", { body })).status, 201);
  assert.equal((await api("POST", "/api/auth/register", { body })).status, 409);
  assert.equal((await api("POST", "/api/auth/login", { body: { email: "test@reuse.vn", password: "sai" } })).status, 401);
  const ok = await api("POST", "/api/auth/login", { body: { email: "test@reuse.vn", password: "abc123" } });
  assert.equal(ok.status, 200);
  tokens.test = ok.json.data.token;
  assert.equal((await api("GET", "/api/auth/me", { token: tokens.test })).status, 200);
});

test("danh sách, lọc, tìm kiếm, sắp xếp, chi tiết sản phẩm (dữ liệu seed khớp mã tình trạng)", opts, async () => {
  assert.equal((await api("GET", "/api/categories")).json.data.length, 7);
  const list = await api("GET", "/api/products");
  assert.equal(list.json.pagination.total, 6);
  assert.equal((await api("GET", "/api/products?condition=good")).json.data.length, 4);
  assert.equal((await api("GET", "/api/products?search=iphone")).json.data.length, 1);
  const sorted = (await api("GET", "/api/products?sort=price_asc&limit=2")).json.data;
  assert.ok(sorted[0].price <= sorted[1].price);
  const detail = await api("GET", "/api/products/1");
  assert.equal(detail.json.data.images.length, 1);
  assert.equal((await api("GET", "/api/products/6")).status, 404); // tin chờ duyệt không công khai
});

test("đăng tin, phân quyền sửa, duyệt, đánh dấu đã bán, xóa", opts, async () => {
  const created = await api("POST", "/api/products", { token: tokens.test, form: productForm("Máy ảnh Canon cũ") });
  assert.equal(created.status, 201);
  assert.equal(created.json.data.status, "pending");
  const id = created.json.data.id;
  const photo = created.json.data.images[0].image_url;
  await fs.unlink(path.join(require("../server/config/uploads"), "products", path.basename(photo)));
  const restored = await fetch(base + photo);
  assert.equal(restored.status, 200);
  assert.equal(restored.headers.get("content-type"), "image/png");
  assert.deepEqual(Buffer.from(await restored.arrayBuffer()), PNG);
  assert.equal((await api("GET", "/api/products/" + id, { token: tokens.admin })).status, 200);
  assert.equal((await api("POST", "/api/products", { form: productForm("x") })).status, 401);
  assert.equal((await api("PUT", "/api/products/" + id, { token: tokens.binh, body: { price: 1 } })).status, 403);
  assert.equal((await api("GET", "/api/users/my-products", { token: tokens.test })).json.data.length, 1);
  assert.equal((await api("PUT", "/api/admin/products/" + id + "/approve", { token: tokens.admin })).status, 200);
  assert.equal((await api("PUT", "/api/admin/products/" + id + "/approve", { token: tokens.admin })).status, 409);
  assert.equal((await api("PUT", "/api/products/" + id + "/sold", { token: tokens.test })).status, 200);
  assert.equal((await api("DELETE", "/api/products/" + id, { token: tokens.test })).status, 200);
  assert.equal((await fetch(base + photo)).status, 404);
});

test("quản trị viên xem tin chờ duyệt, đăng bán và quản lý đấu giá, nhưng không thể mua", opts, async () => {
  const admin = { token: tokens.admin };
  assert.equal((await api("GET", "/api/products/6", admin)).status, 200);
  assert.equal((await api("GET", "/api/demo/dashboard", admin)).status, 200);
  assert.equal((await api("GET", "/api/demo/products/7", admin)).json.data.canBuy, false);
  for (const action of ["buy", "offer", "bid"]) {
    assert.equal((await api("POST", "/api/demo/products/7/" + action, admin)).status, 403);
  }
  const created = await api("POST", "/api/products", { ...admin, form: productForm("Tin của quản trị viên") });
  assert.equal(created.status, 201);
  const id = created.json.data.id;
  try {
    assert.equal((await api("PUT", `/api/admin/products/${id}/approve`, admin)).status, 200);
    assert.equal((await api("POST", `/api/demo/products/${id}/open-auction`, {
      ...admin, body: { opening: 10000, minutes: 1 }
    })).status, 200);
    const bidder = { token: tokens.binh, body: { amount: 10000 } };
    await api("POST", "/api/demo/wallet/top-up", bidder);
    assert.equal((await api("POST", `/api/demo/products/${id}/bid`, bidder)).status, 200);
    await pool.query("UPDATE users SET role = 'admin' WHERE id = 3");
    try {
      assert.equal((await api("POST", `/api/demo/products/${id}/close-auction`, admin)).status, 200);
      assert.equal((await api("GET", `/api/demo/products/${id}`, admin)).json.data.order, null);
    } finally {
      await pool.query("UPDATE users SET role = 'user' WHERE id = 3");
    }
  } finally {
    await api("DELETE", `/api/products/${id}`, admin);
  }
});

test("quản trị: phân quyền, thống kê, người dùng, danh mục", opts, async () => {
  assert.equal((await api("GET", "/api/admin/stats")).status, 401);
  assert.equal((await api("GET", "/api/admin/stats", { token: tokens.an })).status, 403);
  const stats = (await api("GET", "/api/admin/stats", { token: tokens.admin })).json.data;
  assert.equal(stats.categories, 7);
  assert.equal(typeof stats.reports.pending, "number");
  assert.equal((await api("GET", "/api/admin/users?search=binh", { token: tokens.admin })).json.data.length, 1);
  const locked = await api("PUT", "/api/admin/users/3", { token: tokens.admin, body: { status: "locked" } });
  assert.equal(locked.json.data.user.status, "locked");
  assert.equal((await api("PUT", "/api/admin/users/1", { token: tokens.admin, body: { status: "locked" } })).status, 400);
  assert.equal((await api("PUT", "/api/admin/users/3", { token: tokens.admin, body: { status: "active" } })).status, 200);
  const cat = await api("POST", "/api/admin/categories", { token: tokens.admin, body: { name: "Nội thất", description: "Bàn ghế" } });
  assert.equal(cat.status, 201);
  assert.equal((await api("POST", "/api/admin/categories", { token: tokens.admin, body: { name: "nội thất" } })).status, 409);
  const upd = await api("PUT", "/api/admin/categories/" + cat.json.data.id, { token: tokens.admin, body: { name: "Nội thất gia đình", description: null } });
  assert.equal(upd.json.data.name, "Nội thất gia đình");
});

test("tài khoản bị khóa không dùng được token cũ; dữ liệu sai kiểu không gây 500", opts, async () => {
  // binh (id 3) đang có token hợp lệ
  assert.equal((await api("GET", "/api/wishlist", { token: tokens.binh })).status, 200);
  assert.equal((await api("PUT", "/api/admin/users/3", { token: tokens.admin, body: { status: "locked" } })).status, 200);
  const blocked = await api("GET", "/api/wishlist", { token: tokens.binh });
  assert.equal(blocked.status, 403);
  assert.equal((await api("GET", "/api/auth/me", { token: tokens.binh })).status, 403);
  assert.equal((await api("PUT", "/api/admin/users/3", { token: tokens.admin, body: { status: "active" } })).status, 200);
  assert.equal((await api("GET", "/api/wishlist", { token: tokens.binh })).status, 200);

  // sai kiểu dữ liệu -> 400 (không phải 500)
  assert.equal((await api("POST", "/api/auth/register", { body: { full_name: "X", email: 123, password: 456789 } })).status, 400);
  assert.equal((await api("POST", "/api/auth/login", { body: { email: { a: 1 }, password: "x" } })).status, 400);
  // /me trả data.user theo hợp đồng
  const me = await api("GET", "/api/auth/me", { token: tokens.an });
  assert.equal(me.json.data.user.email, "an@reuse.vn");
});

test("báo cáo vi phạm: gửi, chống trùng, admin xử lý, xóa tin kéo theo báo cáo", opts, async () => {
  const reason = "Giá quá thấp, nghi ngờ hàng giả hàng nhái";
  assert.equal((await api("POST", "/api/reports", { body: { product_id: 1, reason } })).status, 401);
  assert.equal((await api("POST", "/api/reports", { token: tokens.binh, body: { product_id: 1, reason: "ngắn" } })).status, 400);
  assert.equal((await api("POST", "/api/reports", { token: tokens.an, body: { product_id: 1, reason } })).status, 400); // tin của chính mình
  assert.equal((await api("POST", "/api/reports", { token: tokens.binh, body: { product_id: 999, reason } })).status, 404);
  assert.equal((await api("POST", "/api/reports", { token: tokens.binh, body: { product_id: 1, reason } })).status, 201);
  assert.equal((await api("POST", "/api/reports", { token: tokens.binh, body: { product_id: 1, reason } })).status, 409);

  const list = await api("GET", "/api/admin/reports", { token: tokens.admin });
  assert.equal(list.status, 200);
  assert.ok(list.json.data.length >= 2 && list.json.data[0].product_name);
  const rid = list.json.data[0].id;
  assert.equal((await api("PUT", "/api/admin/reports/" + rid, { token: tokens.admin, body: { status: "bogus" } })).status, 400);
  assert.equal((await api("PUT", "/api/admin/reports/" + rid, { token: tokens.admin, body: { status: "resolved" } })).status, 200);
  assert.equal((await api("PUT", "/api/admin/reports/" + rid, { token: tokens.admin, body: { status: "dismissed" } })).status, 409);

  // Tin do admin xóa -> báo cáo của tin đó cũng mất (ON DELETE CASCADE)
  const made = await api("POST", "/api/products", { token: tokens.test, form: productForm("Tin sẽ bị xóa") });
  const pid = made.json.data.id;
  await api("PUT", "/api/admin/products/" + pid + "/approve", { token: tokens.admin });
  assert.equal((await api("POST", "/api/reports", { token: tokens.binh, body: { product_id: pid, reason } })).status, 201);
  assert.equal((await api("DELETE", "/api/admin/products/" + pid, { token: tokens.admin })).status, 200);
  const all = await api("GET", "/api/admin/reports?status=all", { token: tokens.admin });
  assert.ok(all.json.data.every((r) => r.product_id !== pid));
});

test("yêu thích và hồ sơ cá nhân", opts, async () => {
  assert.equal((await api("POST", "/api/wishlist", { token: tokens.test, body: { product_id: 1 } })).status, 201);
  assert.equal((await api("POST", "/api/wishlist", { token: tokens.test, body: { product_id: 1 } })).status, 409);
  assert.ok((await api("GET", "/api/wishlist/ids", { token: tokens.test })).json.data.includes(1));
  assert.equal((await api("DELETE", "/api/wishlist/1", { token: tokens.test })).status, 200);
  const f = new FormData();
  f.append("full_name", "Test User Mới"); f.append("phone", "0955555555");
  const prof = await api("PUT", "/api/users/profile", { token: tokens.test, form: f });
  assert.equal(prof.status, 200);
  assert.equal(prof.json.data.user.full_name, "Test User Mới");
});

test("server chính dùng tài khoản, sản phẩm và lịch sử giao dịch trên cùng database", opts, async () => {
  const config = (await api("GET", "/api/demo/config")).json.data;
  assert.equal(config.integrated, true);
  assert.deepEqual(config.paymentMethods, ["wallet", "bank", "momo", "cash"]);
  const listing = "/api/demo/products/7";
  assert.equal((await api("POST", listing + "/offer", { token: tokens.binh, body: { amount: 300000 } })).status, 200);
  const sellerView = (await api("GET", listing, { token: tokens.an })).json.data;
  assert.equal(sellerView.isSeller, true);
  const [offer] = sellerView.offers;
  assert.equal(offer.amount, 300000);
  assert.equal((await api("POST", listing + "/decide-offer", { token: tokens.an, body: { offerId: offer.id, decision: "accepted" } })).status, 200);
  const other = { token: tokens.test };
  assert.equal((await api("POST", "/api/wishlist", { ...other, body: { product_id: 7 } })).status, 201);
  assert.equal((await api("POST", listing + "/buy", { token: tokens.binh, body: { delivery: "pickup", paymentMethod: "cash", expectedPrice: 300000 } })).status, 200);
  const dashboard = (await api("GET", "/api/demo/dashboard", { token: tokens.binh })).json.data;
  assert.equal(dashboard.orders[0].paymentMethod, "cash");
  assert.equal(dashboard.orders[0].total, 300000);
  assert.equal((await api("GET", "/api/demo/dashboard", { token: tokens.test })).json.data.orders.length, 0);
  const [[stored]] = await pool.query("SELECT snapshot FROM marketplace_trade_state WHERE id = 1");
  const productTrade = new Map(JSON.parse(stored.snapshot).products).get(7);
  assert.equal(productTrade.order.id, dashboard.orders[0].id);
  for (const viewer of [{}, other]) {
    assert.equal((await api("GET", "/api/products/7", viewer)).status, 404);
    const search = await api("GET", "/api/products?search=Yonex", viewer);
    assert.equal(search.json.pagination.total, 0);
    assert.deepEqual(search.json.data, []);
  }
  assert.equal((await api("GET", listing + "/public")).status, 404);
  assert.equal((await api("GET", listing, other)).status, 404);
  assert.deepEqual((await api("GET", "/api/wishlist/ids", other)).json.data, []);
  assert.deepEqual((await api("GET", "/api/wishlist", other)).json.data, []);
  for (const token of [tokens.an, tokens.binh]) {
    assert.equal((await api("GET", "/api/products/7", { token })).status, 200);
    assert.equal((await api("GET", listing, { token })).json.data.order.id, productTrade.order.id);
  }
  assert.equal((await api("POST", listing + "/ready", { token: tokens.an })).status, 200);
  assert.equal((await api("POST", listing + "/receive", { token: tokens.binh })).status, 200);
});

test("đổi email quản trị vô hiệu hóa phiên đăng nhập cũ", opts, async () => {
  const unpublishedProduct = "/api/products/6";
  assert.equal((await api("GET", unpublishedProduct, { token: tokens.admin })).status, 200);

  await pool.query("UPDATE users SET email = ? WHERE email = ?", ["new-admin@reuse.vn", "admin@reuse.vn"]);
  assert.equal((await api("GET", "/api/admin/stats", { token: tokens.admin })).status, 401);
  assert.equal((await api("GET", unpublishedProduct, { token: tokens.admin })).status, 404);

  const login = await api("POST", "/api/auth/login", { body: { email: "new-admin@reuse.vn", password: "Admin@123" } });
  assert.equal(login.status, 200);
  assert.equal((await api("GET", "/api/admin/stats", { token: login.json.data.token })).status, 200);
  assert.equal((await api("GET", unpublishedProduct, { token: login.json.data.token })).status, 200);
});
