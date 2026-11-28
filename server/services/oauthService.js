'use strict';

const crypto = require('crypto');
const jwt = require('jsonwebtoken');

const OAUTH_STATE_TTL_SECONDS = 10 * 60;
const OAUTH_EXCHANGE_TTL_MS = 60 * 1000;
const OAUTH_LINK_TTL_MS = 5 * 60 * 1000;
const OAUTH_COOKIE_NAME = 'reuse_oauth_nonce';
const FACEBOOK_GRAPH_VERSION = 'v26.0';

const exchangeStore = new Map();

function cleanupExpiredCodes(now = Date.now()) {
  for (const [code, entry] of exchangeStore) {
    if (entry.expiresAt <= now) exchangeStore.delete(code);
  }
}

const cleanupTimer = setInterval(() => cleanupExpiredCodes(), OAUTH_EXCHANGE_TTL_MS);
if (cleanupTimer.unref) cleanupTimer.unref();

function safeNextPath(raw) {
  if (typeof raw !== 'string' || !raw) return null;
  const path = raw.startsWith('/') ? raw : '/pages/' + raw;
  if (path.startsWith('//')) return null;
  return /^\/[A-Za-z0-9_\-\/.]*(\?[A-Za-z0-9_\-=&%.]*)?$/.test(path) && !path.includes('..') ? path : null;
}

function getProviderConfig(provider) {
  if (provider === 'google') {
    const clientId = (process.env.GOOGLE_CLIENT_ID || '').trim();
    const clientSecret = (process.env.GOOGLE_CLIENT_SECRET || '').trim();
    return {
      provider: 'google',
      label: 'Google',
      configured: Boolean(clientId && clientSecret),
      clientId,
      clientSecret
    };
  }

  if (provider === 'facebook') {
    const clientId = (process.env.FACEBOOK_APP_ID || '').trim();
    const clientSecret = (process.env.FACEBOOK_APP_SECRET || '').trim();
    return {
      provider: 'facebook',
      label: 'Facebook',
      configured: Boolean(clientId && clientSecret),
      clientId,
      clientSecret
    };
  }

  return null;
}

function getConfiguredProviders() {
  return {
    google: getProviderConfig('google').configured,
    facebook: getProviderConfig('facebook').configured
  };
}

function getBaseUrl() {
  const configured = (process.env.APP_URL || process.env.RENDER_EXTERNAL_URL || '').trim().replace(/\/+$/, '');
  if (configured) return configured;
  return `http://localhost:${process.env.PORT || 3000}`;
}

function getRedirectUri(provider) {
  return `${getBaseUrl()}/api/auth/oauth/${provider}/callback`;
}

function parseCookies(cookieHeader) {
  const result = {};
  if (!cookieHeader || typeof cookieHeader !== 'string') return result;
  for (const part of cookieHeader.split(';')) {
    const index = part.indexOf('=');
    if (index === -1) continue;
    const key = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();
    if (key) {
      try {
        result[key] = decodeURIComponent(value);
      } catch {
        result[key] = value;
      }
    }
  }
  return result;
}

function createStateToken({ provider, nextPath }) {
  const nonce = crypto.randomBytes(16).toString('hex');
  const state = jwt.sign(
    { purpose: 'oauth_state', provider, nonce, next: safeNextPath(nextPath) },
    process.env.JWT_SECRET,
    { expiresIn: OAUTH_STATE_TTL_SECONDS }
  );
  return { state, nonce };
}

function verifyStateToken({ state, provider, cookieNonce }) {
  if (!state || !cookieNonce) {
    throw Object.assign(new Error('Phiên đăng nhập không hợp lệ hoặc đã hết hạn. Vui lòng thử lại.'), { status: 400 });
  }
  let payload;
  try {
    payload = jwt.verify(state, process.env.JWT_SECRET);
  } catch {
    throw Object.assign(new Error('Phiên đăng nhập đã hết hạn. Vui lòng thử lại.'), { status: 400 });
  }
  if (payload.purpose !== 'oauth_state' || payload.provider !== provider || payload.nonce !== cookieNonce) {
    throw Object.assign(new Error('Xác thực trạng thái OAuth không hợp lệ.'), { status: 400 });
  }
  return { next: safeNextPath(payload.next) };
}

function buildAuthorizationUrl({ provider, clientId, redirectUri, state }) {
  if (provider === 'google') {
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: 'openid email profile',
      state,
      prompt: 'select_account'
    });
    return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
  }

  if (provider === 'facebook') {
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: 'email,public_profile',
      auth_type: 'rerequest',
      state
    });
    return `https://www.facebook.com/${FACEBOOK_GRAPH_VERSION}/dialog/oauth?${params.toString()}`;
  }

  throw Object.assign(new Error('Nhà cung cấp đăng nhập không được hỗ trợ.'), { status: 400 });
}

async function fetchJson(url, options, fetchImpl = fetch) {
  const response = await fetchImpl(url, { ...options, signal: AbortSignal.timeout(10_000) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const errObj = data && typeof data.error === 'object' ? data.error : null;
    const providerError = {
      httpStatus: response.status,
      code: errObj?.code ?? null,
      subcode: errObj?.error_subcode ?? null,
      type: errObj?.type ?? (typeof data?.error === 'string' ? data.error : null),
      message: data?.error_description || errObj?.message || null
    };
    throw Object.assign(
      new Error('Không thể xác thực với nhà cung cấp. Vui lòng thử lại.'),
      { status: 502, providerError }
    );
  }
  return data;
}

function normalizeProfile(providerId, email, name, avatar) {
  if (typeof providerId !== 'string' || !providerId || Buffer.byteLength(providerId) > 255) {
    throw Object.assign(new Error('Nhà cung cấp không trả về mã tài khoản hợp lệ.'), { status: 502 });
  }
  const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
  if (normalizedEmail && (normalizedEmail.length > 150 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail))) {
    throw Object.assign(new Error('Địa chỉ email từ nhà cung cấp không hợp lệ.'), { status: 400 });
  }
  return {
    providerId,
    email: normalizedEmail || null,
    full_name: (typeof name === 'string' && name.trim() || normalizedEmail.split('@')[0] || 'Người dùng REUSE').slice(0, 100),
    avatar: typeof avatar === 'string' && avatar.startsWith('https://') && avatar.length <= 255 ? avatar : null
  };
}

async function fetchOAuthProfile({ provider, code, redirectUri, config, fetchImpl = fetch }) {
  if (provider === 'google') {
    const tokenBody = new URLSearchParams({
      code,
      client_id: config.clientId,
      client_secret: config.clientSecret,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code'
    });

    const tokenData = await fetchJson('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: tokenBody.toString()
    }, fetchImpl);

    if (!tokenData.access_token) {
      throw Object.assign(new Error('Google không trả về access token.'), { status: 502 });
    }

    const profile = await fetchJson('https://openidconnect.googleapis.com/v1/userinfo', {
      headers: { Authorization: `Bearer ${tokenData.access_token}` }
    }, fetchImpl);

    if (!profile.email) {
      throw Object.assign(new Error('Tài khoản Google không cung cấp địa chỉ email.'), { status: 400 });
    }
    if (profile.email_verified !== true) {
      throw Object.assign(new Error('Email Google của bạn chưa được xác minh.'), { status: 400 });
    }

    return normalizeProfile(profile.sub, profile.email, profile.name, profile.picture);
  }

  if (provider === 'facebook') {
    const tokenParams = new URLSearchParams({
      client_id: config.clientId,
      client_secret: config.clientSecret,
      redirect_uri: redirectUri,
      code
    });

    const tokenData = await fetchJson(
      `https://graph.facebook.com/${FACEBOOK_GRAPH_VERSION}/oauth/access_token?${tokenParams.toString()}`,
      { method: 'GET' },
      fetchImpl
    );

    if (!tokenData.access_token) {
      throw Object.assign(new Error('Facebook không trả về access token.'), { status: 502 });
    }

    const appSecretProof = crypto.createHmac('sha256', config.clientSecret).update(tokenData.access_token).digest('hex');
    const profileParams = new URLSearchParams({
      fields: 'id,name,email,picture.type(large)',
      appsecret_proof: appSecretProof
    });

    const profile = await fetchJson(
      `https://graph.facebook.com/${FACEBOOK_GRAPH_VERSION}/me?${profileParams.toString()}`,
      { headers: { Authorization: `Bearer ${tokenData.access_token}` } },
      fetchImpl
    );

    return normalizeProfile(profile.id, profile.email, profile.name, profile.picture?.data?.url);
  }

  throw Object.assign(new Error('Nhà cung cấp đăng nhập không được hỗ trợ.'), { status: 400 });
}

function issueExchangeCode(payload, nonce) {
  cleanupExpiredCodes();
  const code = crypto.randomBytes(24).toString('hex');
  exchangeStore.set(code, {
    payload,
    nonce,
    expiresAt: Date.now() + (payload.link ? OAUTH_LINK_TTL_MS : OAUTH_EXCHANGE_TTL_MS)
  });
  return code;
}

function readExchangeCode(code, nonce) {
  if (typeof code !== 'string' || !code || !nonce) return null;
  const entry = exchangeStore.get(code);
  return entry && entry.nonce === nonce && entry.expiresAt > Date.now() ? entry.payload : null;
}

function consumeExchangeCode(code, nonce) {
  const payload = readExchangeCode(code, nonce);
  if (!payload) return null;
  exchangeStore.delete(code);
  return payload;
}

module.exports = {
  OAUTH_COOKIE_NAME,
  OAUTH_STATE_TTL_SECONDS,
  safeNextPath,
  getProviderConfig,
  getConfiguredProviders,
  getRedirectUri,
  parseCookies,
  createStateToken,
  verifyStateToken,
  buildAuthorizationUrl,
  fetchOAuthProfile,
  issueExchangeCode,
  readExchangeCode,
  consumeExchangeCode
};

