/* Kiểm tra tĩnh giao diện: chặn lại các lỗi từng gặp (link tương đối ở file dùng chung, gọi API thừa /api). */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const client = path.join(__dirname, "..", "client");
const read = (file) => fs.readFileSync(path.join(client, file), "utf8");

test("main.js (chèn vào mọi trang) chỉ dùng link tuyệt đối tới trang .html", () => {
  const relative = [...read("js/main.js").matchAll(/(?:href="|location\.href\s*=\s*[`'])((?!\/|https?:|#)[\w-]+\.html)/g)].map((m) => m[1]);
  assert.deepEqual(relative, []);
});

test("home.js (trang chủ ở thư mục gốc) dùng link tuyệt đối", () => {
  const relative = [...read("js/home.js").matchAll(/href="((?!\/|https?:|#)[\w-]+\.html)/g)].map((m) => m[1]);
  assert.deepEqual(relative, []);
});

test("apiFetch đã tự thêm /api nên không được truyền thêm /api", () => {
  for (const file of fs.readdirSync(path.join(client, "js")).filter((f) => f.endsWith(".js"))) {
    assert.doesNotMatch(read("js/" + file), /apiFetch\(\s*['"`]\/api\//, file);
  }
});

test("mọi trang HTML tham chiếu tới file HTML/CSS/JS có thật", () => {
  const pages = ["index.html", ...fs.readdirSync(path.join(client, "pages")).map((f) => "pages/" + f)];
  for (const page of pages) {
    const dir = path.dirname(path.join(client, page));
    for (const m of read(page).matchAll(/(?:href|src)="((?!https?:|\/\/|#|data:)[^"?#]+\.(?:html|css|js))(?:[?#][^"]*)?"/g)) {
      const target = m[1].startsWith("/") ? path.join(client, m[1]) : path.join(dir, m[1]);
      assert.ok(fs.existsSync(target), page + " -> " + m[1]);
    }
  }
});

test("không còn file giao diện để trống (TODO)", () => {
  for (const file of ["css/header.css", "css/footer.css", "css/home.css", "css/admin.css", "js/admin.js", "pages/admin.html", "pages/404.html"]) {
    assert.doesNotMatch(read(file), /^\s*(?:\/\/|\/\*|<!--)?\s*TODO\b/m, file);
  }
});

test("trang nào có header chung (main.js) hoặc dùng icon fa-* thì phải nạp Font Awesome", () => {
  const pages = ["index.html", ...fs.readdirSync(path.join(client, "pages")).map((f) => "pages/" + f)];
  for (const page of pages) {
    const html = read(page);
    if (/js\/main\.js/.test(html) || /\bfa-(?:solid|regular|brands)\b/.test(html)) {
      assert.match(html, /font-awesome/, page + " thiếu Font Awesome");
    }
  }
});

test("không còn phụ thuộc placehold.co trong JS", () => {
  for (const file of fs.readdirSync(path.join(client, "js")).filter((f) => f.endsWith(".js"))) {
    assert.doesNotMatch(read("js/" + file), /placehold\.co/, file);
  }
});

test("trang đặt ?next=... khi chuyển sang đăng nhập thì auth.js phải xử lý next", () => {
  const usesNext = fs.readdirSync(path.join(client, "js")).some((f) => /login\.html\?next=/.test(read("js/" + f)));
  if (usesNext) assert.match(read("js/auth.js"), /safeNextPath/);
});
