function showAuthMessage(message, type = 'error') {
  const alertBox = document.getElementById('auth-message');
  if (!alertBox) return;
  alertBox.textContent = message;
  alertBox.className = `auth-alert ${type}`;
}

/**
 * Đường dẫn quay lại sau khi đăng nhập (?next=...). Chỉ chấp nhận đường dẫn nội bộ,
 * chống "open redirect" (không nhận http://..., //evil.com, javascript:...).
 * Đường dẫn tương đối (vd sell.html?edit=5) được hiểu là nằm trong /pages/.
 */
function safeNextPath(search) {
  const raw = new URLSearchParams(search || '').get('next');
  if (!raw) return null;
  const path = raw.startsWith('/') ? raw : '/pages/' + raw;
  if (path.startsWith('//')) return null;
  return /^\/[A-Za-z0-9_\-\/.]*(\?[A-Za-z0-9_\-=&%.]*)?$/.test(path) && !path.includes('..') ? path : null;
}

function getCurrentUser() {
  try {
    const userStr = localStorage.getItem('user');
    return userStr ? JSON.parse(userStr) : null;
  } catch (e) {
    return null;
  }
}

function requireLogin() {
  const token = getToken();
  const user = getCurrentUser();
  if (!token || !user) {
    alert('Vui lòng đăng nhập để tiếp tục!');
    window.location.href = '/pages/login.html';
    return false;
  }
  return true;
}

async function logout() {
  try {
    if (getToken()) {
      await apiFetch('/auth/logout', { method: 'POST' });
    }
  } catch (err) {
    console.warn('Logout warning:', err.message);
  } finally {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    window.location.href = '/pages/login.html';
  }
}

document.addEventListener('DOMContentLoaded', () => {
  // 1. Xử lý Form Đăng nhập
  const loginForm = document.getElementById('login-form');
  if (loginForm) {
    const loginId = document.getElementById('email');
    const method = document.getElementById('login-phone-mode');
    const socialButtons = [...document.querySelectorAll('[data-oauth-provider]')];
    const socialStatus = document.getElementById('auth-social-status');
    const linkForm = document.getElementById('oauth-link-form');
    const linkPassword = document.getElementById('oauth-link-password');
    let byPhone = false;

    // Xử lý kết quả trả về từ OAuth (Google / Facebook)
    const params = new URLSearchParams(window.location.search);
    const oauthError = params.get('oauth_error');
    const oauthCode = params.get('oauth_code');
    const nextPath = safeNextPath(window.location.search);

    if (oauthError || oauthCode) {
      const cleanParams = new URLSearchParams();
      if (nextPath) cleanParams.set('next', nextPath);
      const cleanUrl = window.location.pathname + (cleanParams.toString() ? `?${cleanParams.toString()}` : '');
      window.history.replaceState({}, '', cleanUrl);
    }

    const finishOAuth = ({ token, user }) => {
      localStorage.setItem('token', token);
      localStorage.setItem('user', JSON.stringify(user));
      window.location.replace(nextPath || '/index.html');
    };

    if (oauthError) {
      showAuthMessage(oauthError, 'error');
    } else if (oauthCode) {
      showAuthMessage('Đang hoàn tất đăng nhập...', 'success');
      apiFetch('/auth/oauth/exchange', {
        method: 'POST',
        body: { code: oauthCode }
      })
        .then(({ data }) => {
          if (!data.passwordRequired) return finishOAuth(data);
          const provider = data.provider === 'google' ? 'Google' : 'Facebook';
          showAuthMessage(`Email này đã có tài khoản REUSE. Nhập mật khẩu REUSE để liên kết với ${provider}.`, 'success');
          loginForm.hidden = true;
          linkForm.hidden = false;
          linkPassword.focus();
        })
        .catch((error) => {
          showAuthMessage(error.message || 'Đăng nhập thất bại. Vui lòng thử lại.');
        });
    }

    const hideLinkForm = () => {
      linkForm.reset();
      linkForm.hidden = true;
      loginForm.hidden = false;
    };
    document.getElementById('oauth-link-cancel').addEventListener('click', () => {
      hideLinkForm();
      document.getElementById('auth-message').className = 'auth-alert';
      loginId.focus();
    });
    linkForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      const submitButton = linkForm.querySelector('[type="submit"]');
      submitButton.disabled = true;
      try {
        const { data } = await apiFetch('/auth/oauth/exchange', {
          method: 'POST',
          body: { code: oauthCode, password: linkPassword.value }
        });
        finishOAuth(data);
      } catch (error) {
        hideLinkForm();
        showAuthMessage(error.message || 'Không thể liên kết tài khoản. Vui lòng thử lại.');
        loginId.focus();
      } finally {
        submitButton.disabled = false;
      }
    });

    if (socialButtons.length) {
      apiFetch('/auth/oauth/providers').then(({ data }) => {
        const unavailable = socialButtons.filter(button => !data[button.dataset.oauthProvider]);
        for (const button of unavailable) button.disabled = true;
        if (!unavailable.length) return;
        const labels = unavailable.map(button => button.textContent.trim()).join(' và ');
        socialStatus.textContent = `Đăng nhập bằng ${labels} chưa được kích hoạt.`;
        socialStatus.hidden = false;
      }).catch(() => {}); // Tuyến OAuth vẫn tự kiểm tra cấu hình khi bấm nút.

      for (const btn of socialButtons) {
        btn.addEventListener('click', () => {
          const provider = btn.dataset.oauthProvider;
          const query = new URLSearchParams();
          if (nextPath) query.set('next', nextPath);
          const suffix = query.toString() ? `?${query.toString()}` : '';
          window.location.href = `/api/auth/oauth/${encodeURIComponent(provider)}${suffix}`;
        });
      }
    }

    if (method) {
      loadReuseDemoConfig().then(config => { method.hidden = !config; });
      method.addEventListener('click', () => {
        byPhone = !byPhone;
        document.getElementById('login-id-label').textContent = byPhone ? 'Số điện thoại' : 'Email';
        loginId.type = byPhone ? 'tel' : 'email';
        loginId.name = byPhone ? 'phone' : 'email';
        loginId.placeholder = byPhone ? '0901234567' : 'nhapemail@example.com';
        loginId.value = '';
        method.textContent = byPhone ? 'Đăng nhập bằng email' : 'Đăng nhập bằng số điện thoại';
        loginId.focus();
      });
    }
    loginForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const identifier = loginId.value.trim();
      const password = document.getElementById('password').value;
      const submitBtn = document.getElementById('submit-btn');

      if (!identifier || !password) {
        return showAuthMessage(byPhone ? 'Vui lòng nhập số điện thoại và mật khẩu.' : 'Vui lòng nhập đầy đủ email và mật khẩu.');
      }

      submitBtn.disabled = true;
      submitBtn.textContent = 'Đang xử lý...';

      try {
        const result = await apiFetch('/auth/login', {
          method: 'POST',
          body: byPhone ? { phone: identifier, password } : { email: identifier, password }
        });

        localStorage.setItem('token', result.data.token);
        localStorage.setItem('user', JSON.stringify(result.data.user));

        showAuthMessage('Đăng nhập thành công! Đang chuyển hướng...', 'success');
        const nextPath = safeNextPath(window.location.search);
        setTimeout(() => {
          window.location.href = nextPath || '/index.html';
        }, 800);
      } catch (error) {
        showAuthMessage(error.message || 'Đăng nhập thất bại.');
        submitBtn.disabled = false;
        submitBtn.textContent = 'Đăng nhập';
      }
    });
  }

  const registerForm = document.getElementById('register-form');
  if (registerForm) {
    registerForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const full_name = document.getElementById('full_name').value.trim();
      const email = document.getElementById('email').value.trim();
      const phone = document.getElementById('phone').value.trim();
      const password = document.getElementById('password').value;
      const confirm_password = document.getElementById('confirm_password').value;
      const submitBtn = document.getElementById('submit-btn');

      if (!full_name || !email || !password || !confirm_password) {
        return showAuthMessage('Vui lòng điền đầy đủ các trường bắt buộc (*).');
      }

      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(email)) {
        return showAuthMessage('Email không đúng định dạng.');
      }

      if (password.length < 6) {
        return showAuthMessage('Mật khẩu phải có ít nhất 6 ký tự.');
      }

      if (password !== confirm_password) {
        return showAuthMessage('Mật khẩu nhập lại không khớp.');
      }

      submitBtn.disabled = true;
      submitBtn.textContent = 'Đang đăng ký...';

      try {
        await apiFetch('/auth/register', {
          method: 'POST',
          body: { full_name, email, phone, password, confirm_password }
        });

        showAuthMessage('Đăng ký thành công! Đang chuyển sang trang đăng nhập...', 'success');
        setTimeout(() => {
          window.location.href = '/pages/login.html';
        }, 1200);
      } catch (error) {
        showAuthMessage(error.message || 'Đăng ký thất bại.');
        submitBtn.disabled = false;
        submitBtn.textContent = 'Đăng ký';
      }
    });
  }
});
