/* Test hàm safeNextPath của client/js/auth.js (chống open redirect) bằng vm, không cần trình duyệt. */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "..", "client", "js", "auth.js"), "utf8");
const context = vm.createContext({ document: { addEventListener() {} }, URLSearchParams, localStorage: {}, window: {} });
vm.runInContext(source, context);
const safe = (search) => context.safeNextPath(search);

test("next tương đối được hiểu là trong /pages/ và giữ query", () => {
  assert.equal(safe("?next=sell.html"), "/pages/sell.html");
  assert.equal(safe("?next=" + encodeURIComponent("sell.html?edit=5")), "/pages/sell.html?edit=5");
});

test("next tuyệt đối nội bộ được chấp nhận", () => {
  assert.equal(safe("?next=/pages/my-products.html"), "/pages/my-products.html");
});

test("next độc hại hoặc thiếu bị bỏ qua (open redirect)", () => {
  for (const bad of ["//evil.com", "https://evil.com", "javascript:alert(1)", "/\\evil.com", "../../etc/passwd", "/pages/../x.html"]) {
    assert.equal(safe("?next=" + encodeURIComponent(bad)), null, bad);
  }
  assert.equal(safe(""), null);
  assert.equal(safe("?a=1"), null);
});
