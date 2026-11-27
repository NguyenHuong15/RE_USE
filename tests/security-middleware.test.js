/* Test header bảo mật và rate limit (không cần DB, không cần thư viện ngoài). */
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { securityHeaders, createRateLimiter } = require("../server/middleware/securityMiddleware");

function fakeRes() {
  return {
    headers: {}, statusCode: 200, body: null,
    setHeader(k, v) { this.headers[k] = v; },
    status(c) { this.statusCode = c; return this; },
    json(b) { this.body = b; return this; },
  };
}

test("securityHeaders đặt các header cơ bản rồi gọi next", () => {
  const res = fakeRes();
  let called = false;
  securityHeaders({}, res, () => { called = true; });
  assert.ok(called);
  assert.equal(res.headers["X-Content-Type-Options"], "nosniff");
  assert.equal(res.headers["X-Frame-Options"], "SAMEORIGIN");
});

test("rateLimit chặn sau max lần, trả 429 + Retry-After, rồi mở lại khi hết cửa sổ", () => {
  let t = 1000;
  const limiter = createRateLimiter({ windowMs: 60000, max: 3, now: () => t });
  const hit = (ip) => { const res = fakeRes(); let passed = false; limiter({ ip }, res, () => { passed = true; }); return { res, passed }; };

  for (let i = 0; i < 3; i++) assert.ok(hit("1.1.1.1").passed, "lần " + (i + 1));
  const blocked = hit("1.1.1.1");
  assert.equal(blocked.passed, false);
  assert.equal(blocked.res.statusCode, 429);
  assert.equal(blocked.res.body.success, false);
  assert.ok(Number(blocked.res.headers["Retry-After"]) >= 1);

  assert.ok(hit("2.2.2.2").passed, "IP khác không bị ảnh hưởng");
  t += 60001;
  assert.ok(hit("1.1.1.1").passed, "hết cửa sổ thì được gọi lại");
});
