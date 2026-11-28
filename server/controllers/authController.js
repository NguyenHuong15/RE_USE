const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const OAuthAccount = require('../models/OAuthAccount');
const oauthService = require('../services/oauthService');

function signAuthToken(user) {
  return jwt.sign(
    { id: user.id, email: user.email, role: user.role },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
  );
}

function redirectToLoginWithError(res, message, nextPath) {
  const params = new URLSearchParams({ oauth_error: message });
  if (nextPath) params.set('next', nextPath);
  return res.redirect(`/pages/login.html?${params.toString()}`);
}

function buildCookieHeader(name, value, { maxAge, secure }) {
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    'Path=/api/auth/oauth',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAge}`
  ];
  if (secure) parts.push('Secure');
  return parts.join('; ');
}

function getOAuthNonce(req) {
  return oauthService.parseCookies(req.headers.cookie)[oauthService.OAUTH_COOKIE_NAME];
}

function setOAuthNonce(res, provider, nonce, maxAge) {
  res.setHeader('Set-Cookie', buildCookieHeader(oauthService.OAUTH_COOKIE_NAME, nonce, {
    maxAge,
    secure: oauthService.getRedirectUri(provider).startsWith('https://')
  }));
}

function rejectLockedUser(user) {
  if (user.status === 'locked') {
    throw Object.assign(new Error('Tài khoản của bạn đã bị khóa. Vui lòng liên hệ quản trị viên.'), { status: 403 });
  }
}

async function resolveOAuthSession(provider, profile) {
  let user = await OAuthAccount.findUser(provider, profile.providerId);
  if (!user) {
    if (!profile.email) {
      throw Object.assign(new Error('Vui lòng cho phép chia sẻ email để tạo tài khoản REUSE.'), { status: 400 });
    }

    const existing = await User.findByEmail(profile.email);
    if (existing) {
      rejectLockedUser(existing);
      return { link: { providerId: profile.providerId, email: existing.email, userId: existing.id } };
    }

    const password = await bcrypt.hash(crypto.randomBytes(32).toString('hex'), 10);
    try {
      const userId = await OAuthAccount.createUser(provider, profile.providerId, { ...profile, password });
      user = await User.findById(userId);
    } catch (error) {
      if (error.code !== 'ER_DUP_ENTRY') throw error;
      user = await OAuthAccount.findUser(provider, profile.providerId);
      if (!user) {
        throw Object.assign(new Error('Email vừa được đăng ký trên REUSE. Vui lòng đăng nhập lại để liên kết.'), { status: 409 });
      }
    }
  }
  rejectLockedUser(user);
  return { userId: user.id };
}

const authController = {
  register: async (req, res) => {
    try {
      const { full_name, email, phone, password, confirm_password } = req.body || {};

      // Thiếu trường thì để bước kiểm tra "đầy đủ" bên dưới báo; ở đây chỉ chặn sai KIỂU (số, object, mảng...)
      const badType = (v) => v !== undefined && v !== null && typeof v !== 'string';
      if ([full_name, email, phone, password, confirm_password].some(badType)) {
        return res.status(400).json({
          success: false,
          message: 'Dữ liệu gửi lên không hợp lệ.'
        });
      }

      if (!full_name || !email || !password || !full_name.trim()) {
        return res.status(400).json({
          success: false,
          message: 'Vui lòng nhập đầy đủ họ tên, email và mật khẩu.'
        });
      }

      if (full_name.trim().length > 100 || email.length > 150 || password.length > 72) {
        return res.status(400).json({
          success: false,
          message: 'Họ tên tối đa 100 ký tự, email tối đa 150 ký tự, mật khẩu tối đa 72 ký tự.'
        });
      }

      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(email)) {
        return res.status(400).json({
          success: false,
          message: 'Định dạng email không hợp lệ.'
        });
      }

      if (password.length < 6) {
        return res.status(400).json({
          success: false,
          message: 'Mật khẩu phải có ít nhất 6 ký tự.'
        });
      }

      if (confirm_password !== undefined && password !== confirm_password) {
        return res.status(400).json({
          success: false,
          message: 'Mật khẩu nhập lại không khớp.'
        });
      }

      const normalizedEmail = email.trim().toLowerCase();
      const existingUser = await User.findByEmail(normalizedEmail);
      if (existingUser) {
        return res.status(409).json({
          success: false,
          message: 'Email này đã được đăng ký.'
        });
      }

      const salt = await bcrypt.genSalt(10);
      const hashedPassword = await bcrypt.hash(password, salt);

      const newUserId = await User.create({
        full_name: full_name.trim(),
        email: normalizedEmail,
        password: hashedPassword,
        phone: phone ? phone.trim() : null
      });

      const newUser = await User.findById(newUserId);

      return res.status(201).json({
        success: true,
        message: 'Đăng ký tài khoản thành công!',
        data: { user: newUser }
      });
    } catch (error) {
      console.error('Register error:', error);
      return res.status(500).json({
        success: false,
        message: 'Lỗi máy chủ khi đăng ký.'
      });
    }
  },

  login: async (req, res) => {
    try {
      const { email, phone, password } = req.body || {};
      const byPhone = email === undefined && phone !== undefined;
      const digits = byPhone && typeof phone === 'string' && /^[+0-9 ().-]{6,20}$/.test(phone.trim())
        ? phone.replace(/\D/g, '') : '';
      const identifier = byPhone ? 'số điện thoại' : 'email';
      const validLogin = byPhone ? digits.length >= 6 : typeof email === 'string' && email;

      if (!validLogin || typeof password !== 'string' || !password) {
        return res.status(400).json({
          success: false,
          message: `Vui lòng nhập ${identifier} và mật khẩu.`
        });
      }

      const user = byPhone ? await User.findByPhone(digits) : await User.findByEmail(email.trim().toLowerCase());
      const invalidCredentials = byPhone ? 'Số điện thoại hoặc mật khẩu không chính xác.' : 'Email hoặc mật khẩu không chính xác.';
      if (!user) {
        return res.status(401).json({
          success: false,
          message: invalidCredentials
        });
      }

      if (user.status === 'locked') {
        return res.status(403).json({
          success: false,
          message: 'Tài khoản của bạn đã bị khóa. Vui lòng liên hệ quản trị viên.'
        });
      }

      const isMatch = await bcrypt.compare(password, user.password);
      if (!isMatch) {
        return res.status(401).json({
          success: false,
          message: invalidCredentials
        });
      }

      const token = jwt.sign(
        { id: user.id, email: user.email, role: user.role },
        process.env.JWT_SECRET,
        { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
      );

      const { password: _, ...userData } = user;

      return res.status(200).json({
        success: true,
        message: 'Đăng nhập thành công!',
        data: {
          token,
          user: userData
        }
      });
    } catch (error) {
      console.error('Login error:', error);
      return res.status(500).json({
        success: false,
        message: 'Lỗi máy chủ khi đăng nhập.'
      });
    }
  },

  logout: (req, res) => {
    return res.status(200).json({
      success: true,
      message: 'Đăng xuất thành công!'
    });
  },

  getMe: async (req, res) => {
    try {
      const user = await User.findById(req.user.id);
      if (!user) {
        return res.status(404).json({
          success: false,
          message: 'Không tìm thấy người dùng.'
        });
      }

      if (user.status === 'locked') {
        return res.status(403).json({
          success: false,
          message: 'Tài khoản của bạn đã bị khóa.'
        });
      }

      return res.status(200).json({
        success: true,
        message: 'Lấy thông tin người dùng thành công.',
        data: { user }
      });
    } catch (error) {
      console.error('GetMe error:', error);
      return res.status(500).json({
        success: false,
        message: 'Lỗi máy chủ.'
      });
    }
  },

  getOAuthProviders: (req, res) => {
    res.set('Cache-Control', 'no-store');
    return res.status(200).json({
      success: true,
      data: oauthService.getConfiguredProviders()
    });
  },

  startOAuth: (req, res) => {
    res.set('Cache-Control', 'no-store');
    const provider = String(req.params.provider || '').toLowerCase();
    const nextPath = oauthService.safeNextPath(req.query.next);
    const config = oauthService.getProviderConfig(provider);

    if (!config) {
      return redirectToLoginWithError(res, 'Phương thức đăng nhập không được hỗ trợ.', nextPath);
    }

    if (!config.configured) {
      return redirectToLoginWithError(
        res,
        `Đăng nhập bằng ${config.label} chưa được kích hoạt.`,
        nextPath
      );
    }

    const { state, nonce } = oauthService.createStateToken({ provider, nextPath });
    const redirectUri = oauthService.getRedirectUri(provider);
    setOAuthNonce(res, provider, nonce, oauthService.OAUTH_STATE_TTL_SECONDS);

    const authUrl = oauthService.buildAuthorizationUrl({
      provider,
      clientId: config.clientId,
      redirectUri,
      state
    });

    return res.redirect(authUrl);
  },

  handleOAuthCallback: async (req, res) => {
    res.set({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });
    const provider = String(req.params.provider || '').toLowerCase();
    const config = oauthService.getProviderConfig(provider);

    if (!config || !config.configured) {
      return redirectToLoginWithError(res, 'Phương thức đăng nhập chưa được cấu hình trên máy chủ.');
    }

    const code = typeof req.query.code === 'string' ? req.query.code : '';
    const state = typeof req.query.state === 'string' ? req.query.state : '';
    const cookieNonce = getOAuthNonce(req);

    let nextPath = null;
    try {
      const verified = oauthService.verifyStateToken({ state, provider, cookieNonce });
      nextPath = verified.next;
      setOAuthNonce(res, provider, '', 0);

      if (req.query.error) {
        const message = req.query.error === 'access_denied'
          ? `Bạn đã hủy đăng nhập bằng ${config.label}.`
          : `Đăng nhập bằng ${config.label} thất bại. Vui lòng thử lại.`;
        return redirectToLoginWithError(res, message, nextPath);
      }
      if (!code) {
        return redirectToLoginWithError(res, `Thiếu mã xác thực từ ${config.label}.`, nextPath);
      }

      const profile = await oauthService.fetchOAuthProfile({
        provider,
        code,
        redirectUri: oauthService.getRedirectUri(provider),
        config
      });

      const session = await resolveOAuthSession(provider, profile);
      const exchangeNonce = crypto.randomBytes(24).toString('hex');
      const exchangeCode = oauthService.issueExchangeCode({ ...session, provider }, exchangeNonce);
      setOAuthNonce(res, provider, exchangeNonce, session.link ? 300 : 60);

      const params = new URLSearchParams({ oauth_code: exchangeCode });
      if (nextPath) params.set('next', nextPath);
      return res.redirect(`/pages/login.html?${params.toString()}`);
    } catch (error) {
      if (!error.status || error.status >= 500) {
        console.error(
          `OAuth ${provider} callback error:`,
          error.providerError || error.code || error.name
        );
      }
      return redirectToLoginWithError(
        res,
        error.status ? error.message : `Không thể đăng nhập bằng ${config.label}. Vui lòng thử lại.`,
        nextPath
      );
    }
  },

  exchangeOAuthCode: async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const code = req.body && typeof req.body.code === 'string' ? req.body.code.trim() : '';
    const nonce = getOAuthNonce(req);
    const session = oauthService.readExchangeCode(code, nonce);
    if (!session) {
      return res.status(400).json({
        success: false,
        message: 'Mã phiên đăng nhập không hợp lệ hoặc đã hết hạn. Vui lòng đăng nhập lại.'
      });
    }

    const { password } = req.body;
    if (session.link && password === undefined) {
      return res.json({ success: true, data: { passwordRequired: true, provider: session.provider } });
    }

    oauthService.consumeExchangeCode(code, nonce);
    const { provider, link, userId } = session;
    setOAuthNonce(res, provider, '', 0);
    try {
      if (link) {
        const existing = await User.findByEmail(link.email);
        if (!existing || existing.id !== link.userId || typeof password !== 'string' ||
            password.length > 72 || !await bcrypt.compare(password, existing.password)) {
          return res.status(400).json({
            success: false,
            message: 'Mật khẩu REUSE không chính xác. Vui lòng bắt đầu lại đăng nhập.'
          });
        }
        rejectLockedUser(existing);
        await OAuthAccount.linkUser(provider, link.providerId, existing.id);
      }
      const user = await User.findById(link ? link.userId : userId);
      if (!user) return res.status(404).json({ success: false, message: 'Tài khoản REUSE không còn tồn tại.' });
      rejectLockedUser(user);
      return res.json({
        success: true,
        message: 'Đăng nhập thành công!',
        data: { token: signAuthToken(user), user }
      });
    } catch (error) {
      if (error.code === 'ER_DUP_ENTRY') {
        return res.status(409).json({ success: false, message: 'Tài khoản đã được liên kết. Vui lòng đăng nhập lại.' });
      }
      return res.status(error.status || 500).json({
        success: false,
        message: error.status ? error.message : 'Không thể hoàn tất đăng nhập. Vui lòng thử lại.'
      });
    }
  }
};

module.exports = authController;
