'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const oauthService = require('../server/services/oauthService');

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_oauth_secret_key_for_unit_tests';

test('oauthService: state token xác thực đúng provider, nonce và chặn open redirect ở next', () => {
  const { state, nonce } = oauthService.createStateToken({
    provider: 'google',
    nextPath: '/pages/sell.html?edit=5'
  });

  const verified = oauthService.verifyStateToken({
    state,
    provider: 'google',
    cookieNonce: nonce
  });
  assert.equal(verified.next, '/pages/sell.html?edit=5');

  // Sai provider bị từ chối
  assert.throws(() => oauthService.verifyStateToken({
    state,
    provider: 'facebook',
    cookieNonce: nonce
  }), /không hợp lệ/);

  // Sai nonce cookie bị từ chối (chống CSRF)
  assert.throws(() => oauthService.verifyStateToken({
    state,
    provider: 'google',
    cookieNonce: 'wrong-nonce'
  }), /không hợp lệ/);

  // next độc hại bị loại bỏ
  const evil = oauthService.createStateToken({
    provider: 'facebook',
    nextPath: 'https://evil.com/steal'
  });
  assert.equal(
    oauthService.verifyStateToken({ state: evil.state, provider: 'facebook', cookieNonce: evil.nonce }).next,
    null
  );
});

test('oauthService: buildAuthorizationUrl tạo URL chuẩn cho Google và Facebook', () => {
  const googleUrl = new URL(oauthService.buildAuthorizationUrl({
    provider: 'google',
    clientId: 'gid-123',
    redirectUri: 'http://localhost:3000/api/auth/oauth/google/callback',
    state: 'state-abc'
  }));
  assert.equal(googleUrl.origin, 'https://accounts.google.com');
  assert.equal(googleUrl.searchParams.get('client_id'), 'gid-123');
  assert.equal(googleUrl.searchParams.get('scope'), 'openid email profile');
  assert.equal(googleUrl.searchParams.get('state'), 'state-abc');

  const fbUrl = new URL(oauthService.buildAuthorizationUrl({
    provider: 'facebook',
    clientId: 'fb-456',
    redirectUri: 'http://localhost:3000/api/auth/oauth/facebook/callback',
    state: 'state-xyz'
  }));
  assert.equal(fbUrl.origin, 'https://www.facebook.com');
  assert.equal(fbUrl.pathname, '/v26.0/dialog/oauth');
  assert.equal(fbUrl.searchParams.get('client_id'), 'fb-456');
  assert.equal(fbUrl.searchParams.get('scope'), 'email,public_profile');
  assert.equal(fbUrl.searchParams.get('state'), 'state-xyz');
});

test('oauthService: mã exchange chỉ dùng được đúng 1 lần', () => {
  const session = { userId: 1, provider: 'google' };
  const code = oauthService.issueExchangeCode(session, 'browser-nonce');
  assert.equal(oauthService.consumeExchangeCode(code, 'wrong-nonce'), null);
  assert.deepEqual(oauthService.consumeExchangeCode(code, 'browser-nonce'), session);

  // Dùng lại lần 2 trả về null
  assert.equal(oauthService.consumeExchangeCode(code, 'browser-nonce'), null);
  assert.equal(oauthService.consumeExchangeCode('invalid-code', 'browser-nonce'), null);
});

test('oauthService: fetchOAuthProfile đổi code lấy thông tin Google & Facebook chuẩn', async () => {
  const googleFetch = async (url) => {
    if (url.includes('oauth2.googleapis.com/token')) {
      return { ok: true, json: async () => ({ access_token: 'g-access' }) };
    }
    if (url.includes('openidconnect.googleapis.com/v1/userinfo')) {
      return {
        ok: true,
        json: async () => ({
          sub: 'google-user-123',
          email: 'TestUser@gmail.com',
          email_verified: true,
          name: 'Nguyễn Test',
          picture: 'https://lh3.googleusercontent.com/avatar.jpg'
        })
      };
    }
    throw new Error('Unexpected URL: ' + url);
  };

  const gProfile = await oauthService.fetchOAuthProfile({
    provider: 'google',
    code: 'auth-code',
    redirectUri: 'http://localhost:3000/api/auth/oauth/google/callback',
    config: { clientId: 'cid', clientSecret: 'csec' },
    fetchImpl: googleFetch
  });
  assert.deepEqual(gProfile, {
    providerId: 'google-user-123',
    email: 'testuser@gmail.com',
    full_name: 'Nguyễn Test',
    avatar: 'https://lh3.googleusercontent.com/avatar.jpg'
  });

  const fbFetch = async (url, options) => {
    if (url.includes('oauth/access_token')) {
      return { ok: true, json: async () => ({ access_token: 'fb-access' }) };
    }
    if (url.includes('graph.facebook.com/v26.0/me')) {
      assert.equal(options.headers.Authorization, 'Bearer fb-access');
      assert.match(new URL(url).searchParams.get('appsecret_proof'), /^[a-f0-9]{64}$/);
      return {
        ok: true,
        json: async () => ({
          id: '12345',
          name: 'Trần Facebook',
          email: 'FbUser@Example.com',
          picture: { data: { url: 'https://platform-lookaside.fbsbx.com/pic.jpg' } }
        })
      };
    }
    throw new Error('Unexpected URL: ' + url);
  };

  const fbProfile = await oauthService.fetchOAuthProfile({
    provider: 'facebook',
    code: 'fb-code',
    redirectUri: 'http://localhost:3000/api/auth/oauth/facebook/callback',
    config: { clientId: 'fbid', clientSecret: 'fbsec' },
    fetchImpl: fbFetch
  });
  assert.deepEqual(fbProfile, {
    providerId: '12345',
    email: 'fbuser@example.com',
    full_name: 'Trần Facebook',
    avatar: 'https://platform-lookaside.fbsbx.com/pic.jpg'
  });
});

test('oauthService: lỗi từ Meta/Google giữ providerError để ghi log chẩn đoán', async () => {
  const failingFetch = async () => ({
    ok: false,
    status: 400,
    json: async () => ({
      error: {
        message: 'Error validating client secret.',
        type: 'OAuthException',
        code: 1,
        error_subcode: 99
      }
    })
  });

  await assert.rejects(
    oauthService.fetchOAuthProfile({
      provider: 'facebook',
      code: 'bad-code',
      redirectUri: 'https://reuse-marketplace.onrender.com/api/auth/oauth/facebook/callback',
      config: { clientId: 'fbid', clientSecret: 'badsec' },
      fetchImpl: failingFetch
    }),
    (err) => {
      assert.equal(err.status, 502);
      assert.deepEqual(err.providerError, {
        httpStatus: 400,
        code: 1,
        subcode: 99,
        type: 'OAuthException',
        message: 'Error validating client secret.'
      });
      return true;
    }
  );
});

