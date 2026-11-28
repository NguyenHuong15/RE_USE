const assert = require('node:assert/strict');
const { once } = require('node:events');
const { test } = require('node:test');
const { createSqlitePool } = require('./helpers/sqlite-pool');

let sqliteAvailable = true;
try { require('node:sqlite'); } catch { sqliteAvailable = false; }

test('Google và Facebook tạo phiên REUSE và liên kết tài khoản qua mật khẩu', { skip: !sqliteAvailable }, async t => {
  Object.assign(process.env, {
    JWT_SECRET: 'oauth_integration_test_secret',
    GOOGLE_CLIENT_ID: 'google-id-for-test',
    GOOGLE_CLIENT_SECRET: 'google-secret-for-test',
    FACEBOOK_APP_ID: 'facebook-id-for-test',
    FACEBOOK_APP_SECRET: 'facebook-secret-for-test',
    APP_URL: 'http://localhost:3000'
  });

  const pool = createSqlitePool();
  const databasePath = require.resolve('../server/config/database');
  require.cache[databasePath] = { id: databasePath, filename: databasePath, loaded: true, exports: pool };
  const oauthService = require('../server/services/oauthService');
  const profiles = {
    google: { providerId: 'google-234', email: 'google@example.com', full_name: 'Google test' },
    facebook: { providerId: 'facebook-234', email: 'facebook@example.com', full_name: 'Facebook test' }
  };
  t.mock.method(oauthService, 'fetchOAuthProfile', async ({ provider, redirectUri }) => {
    assert.equal(redirectUri, `http://localhost:3000/api/auth/oauth/${provider}/callback`);
    return profiles[provider];
  });

  const server = require('../server/server').listen(0, '127.0.0.1');
  t.after(async () => {
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    await pool.end();
    delete require.cache[databasePath];
  });
  await once(server, 'listening');
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const request = (path, options) => fetch(baseUrl + path, { redirect: 'manual', ...options });
  const cookie = response => response.headers.get('set-cookie').split(';', 1)[0];
  const next = '/pages/demo.html?id=6';

  async function begin(provider) {
    const start = await request(`/api/auth/oauth/${provider}?next=${encodeURIComponent(next)}`);
    assert.equal(start.status, 302);
    assert.match(start.headers.get('set-cookie'), /HttpOnly; SameSite=Lax/);
    const authorization = new URL(start.headers.get('location'));
    return { state: authorization.searchParams.get('state'), cookie: cookie(start) };
  }

  async function callback(provider) {
    const start = await begin(provider);
    const response = await request(`/api/auth/oauth/${provider}/callback?state=${start.state}&code=mock-provider-code`, {
      headers: { Cookie: start.cookie }
    });
    assert.equal(response.status, 302);
    const location = new URL(response.headers.get('location'), baseUrl);
    assert.equal(location.searchParams.get('oauth_error'), null);
    assert.equal(location.searchParams.get('next'), next);
    assert.notEqual(cookie(response), start.cookie);
    return { code: location.searchParams.get('oauth_code'), cookie: cookie(response) };
  }

  async function exchange(attempt, password) {
    const response = await request('/api/auth/oauth/exchange', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: attempt.cookie || '' },
      body: JSON.stringify({ code: attempt.code, password })
    });
    return { status: response.status, ...(await response.json()) };
  }

  const configured = await request('/api/auth/oauth/providers');
  assert.deepEqual((await configured.json()).data, { google: true, facebook: true });

  for (const provider of ['google', 'facebook']) {
    const attempt = await callback(provider);
    assert.equal((await exchange({ code: attempt.code })).status, 400);
    const login = await exchange(attempt);
    assert.equal(login.status, 200);
    assert.equal(login.data.user.email, profiles[provider].email);
    assert.equal(login.data.user.password, undefined);
    const me = await request('/api/auth/me', { headers: { Authorization: `Bearer ${login.data.token}` } });
    assert.equal((await me.json()).data.user.id, login.data.user.id);
    assert.equal((await exchange(attempt)).status, 400);
    profiles[provider].email = provider === 'facebook' ? null : 'changed@example.com';
    assert.equal((await exchange(await callback(provider))).data.user.id, login.data.user.id);
  }

  profiles.facebook = { providerId: 'facebook-existing', email: 'an@reuse.vn', full_name: 'Other name' };
  const linkAttempt = await callback('facebook');
  const challenge = await exchange(linkAttempt);
  assert.deepEqual(challenge.data, { passwordRequired: true, provider: 'facebook' });
  assert.equal((await exchange(linkAttempt, 'wrong-password')).status, 400);
  assert.equal((await exchange(linkAttempt, '123456')).status, 400);

  const linked = await exchange(await callback('facebook'), '123456');
  assert.equal(linked.status, 200);
  assert.equal(linked.data.user.id, 2);
  assert.equal((await exchange(await callback('facebook'))).data.user.id, 2);

  const start = await begin('google');
  const cancelled = await request(`/api/auth/oauth/google/callback?state=${start.state}&error=access_denied`, {
    headers: { Cookie: start.cookie }
  });
  const cancelledLocation = new URL(cancelled.headers.get('location'), baseUrl);
  assert.equal(cancelledLocation.searchParams.get('next'), next);
  assert.match(cancelledLocation.searchParams.get('oauth_error'), /hủy đăng nhập bằng Google/);

  const privacy = await request('/privacy');
  assert.equal(privacy.status, 200);
  assert.match(await privacy.text(), /REUSE Marketplace/);
  const dataDeletion = await request('/data-deletion');
  assert.equal(dataDeletion.status, 200);
  assert.match(await dataDeletion.text(), /support@reuse\.vn/);
});
