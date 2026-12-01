/* ==========================================================================
   HẰNG SỐ DÙNG CHUNG (Mục 3 & Mục 6.3)
   ========================================================================== */
const CONDITION_LABELS = {
  new: 'Mới 100%',
  like_new: 'Như mới (~99%)',
  good: 'Tốt (~90%)',
  fair: 'Khá (~70%)'
};

const LOCATIONS = [
  'TP. Hồ Chí Minh',
  'Hà Nội',
  'Đà Nẵng',
  'Cần Thơ',
  'Hải Phòng',
  'Khác'
];

// Ảnh thay thế nội tuyến (không phụ thuộc dịch vụ ảnh bên ngoài)
const PLACEHOLDER_IMG = 'data:image/svg+xml;utf8,' + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400" viewBox="0 0 400 400">' +
  '<rect width="400" height="400" fill="#dce9ce"/>' +
  '<text x="200" y="210" font-family="Arial,sans-serif" font-size="40" font-weight="700" fill="#306923" text-anchor="middle">REUSE</text></svg>'
);

/* ==========================================================================
   HÀM TIỆN ÍCH DÙNG CHUNG (Mục 6.3)
   ========================================================================== */

/**
 * Định dạng số tiền sang chuẩn VND: 7500000 -> '7.500.000 ₫'
 */
function formatPrice(n) {
  const num = Number(n) || 0;
  return num.toLocaleString('vi-VN') + ' ₫';
}

/**
 * Escape HTML để chèn dữ liệu người dùng vào innerHTML an toàn (chống XSS).
 */
function escapeHtml(value) {
  return String(value === undefined || value === null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Hiển thị thông báo góc màn hình
 * @param {string} message - Nội dung thông báo
 * @param {'success'|'error'} type - Loại thông báo
 */
function showToast(message, type = 'success') {
  let container = document.getElementById('toast-container');
  if (!container) {
    container = document.createElement('div');
    container.id = 'toast-container';
    container.setAttribute('aria-live', 'polite');
    document.body.appendChild(container);
  }

  const toastType = type === 'error' ? 'toast-error' : 'toast-success';
  const iconClass = type === 'error' ? 'fa-circle-exclamation' : 'fa-circle-check';

  const toast = document.createElement('div');
  toast.className = `toast ${toastType}`;
  toast.innerHTML = `
    <i class="fa-solid ${iconClass}"></i>
    <span>${escapeHtml(message)}</span>
  `;

  container.appendChild(toast);
  setTimeout(() => toast.remove(), 3000);
}

/**
 * Trả về chuỗi HTML của 1 thẻ sản phẩm chuẩn (TV3, TV4, TV5 tái sử dụng)
 * @param {Object} product - Đối tượng ProductCard theo Mục 4
 * @param {boolean} isWishlisted - Trạng thái đã yêu thích hay chưa
 */
function renderProductCard(product, isWishlisted = false) {
  const id = Number(product.id);
  const detail = '/pages/product-detail.html?id=' + id;
  const name = escapeHtml(product.name);
  const image = escapeHtml(product.thumbnail || PLACEHOLDER_IMG);
  const tag = escapeHtml(product.category_name || CONDITION_LABELS[product.condition] || 'Đồ cũ');
  const location = escapeHtml(product.location || 'Toàn quốc');

  return `
    <article class="product-card" data-product-id="${id}">
      <div class="product-card__img-wrap">
        <div class="product-card__controls">
          <span class="product-card__tag" title="${tag}">${tag}</span>
          <button type="button" class="btn-wishlist ${isWishlisted ? 'active' : ''}"
            data-product-id="${id}" aria-pressed="${isWishlisted}"
            aria-label="${isWishlisted ? 'Bỏ yêu thích sản phẩm' : 'Thêm sản phẩm vào yêu thích'}">
            <i class="fa-solid fa-heart" aria-hidden="true"></i>
          </button>
        </div>
        <a class="product-card__image-link" href="${detail}">
          <img class="product-card__img" src="${image}" alt="${name}" loading="lazy">
        </a>
      </div>
      <div class="product-card__body">
        <a class="product-card__name" href="${detail}" title="${name}">${name}</a>
        <p class="product-card__price">${formatPrice(product.price)}</p>
        <p class="product-card__meta">${location}</p>
        <a href="${detail}" class="btn btn-primary btn-icon product-card__jump" aria-label="Xem ${name}">
          <i class="fa-solid fa-up-right-from-square" aria-hidden="true"></i>
        </a>
      </div>
    </article>
  `;
}

function sessionUser() {
  try {
    return localStorage.getItem('token') ? JSON.parse(localStorage.getItem('user')) : null;
  } catch {
    return null;
  }
}

function renderHeader() {
  const host = document.getElementById('site-header');
  if (!host) return;
  host.classList.add('site-header');
  const user = sessionUser();
  const name = (typeof user?.full_name === 'string' && user.full_name.trim()) || 'Tài khoản';
  const initials = name.split(/\s+/).slice(-2).map(word => [...word][0]).join('').toLocaleUpperCase('vi-VN');
  const search = new URLSearchParams(location.search).get('search') || '';
  const isCatalog = ['/pages/products.html', '/pages/product-detail.html'].includes(location.pathname);

  host.innerHTML = `
    <div class="header-inner">
      <a href="/" class="header-brand" aria-label="REUSE · Trang chủ">
        <span class="header-brand-mark" aria-hidden="true"><i class="fa-solid fa-recycle"></i></span>
        <span class="header-brand-name">REUSE</span>
      </a>
      <nav class="header-nav" aria-label="Điều hướng chính">
        <a href="/#lineup" class="header-nav-item">Mới đăng</a>
        <a href="/#categories" class="header-nav-item">Danh mục</a>
        <a href="/pages/products.html" class="header-nav-item" ${isCatalog ? 'aria-current="page"' : ''}>Khám phá</a>
      </nav>
      <div class="header-actions">
        <button type="button" class="header-tool" data-open-search aria-label="Mở tìm kiếm" title="Tìm kiếm">
          <i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i>
        </button>
        <details class="header-dropdown header-shopping" hidden></details>
        <details class="header-dropdown header-account">
          <summary class="header-account-toggle header-tool" aria-label="${escapeHtml(name)}" title="${escapeHtml(name)}">
            ${user ? `<span class="header-avatar" aria-hidden="true">${escapeHtml(initials)}${user.avatar ? `<img src="${escapeHtml(user.avatar)}" alt="">` : ''}</span>` : '<i class="fa-regular fa-user" aria-hidden="true"></i>'}
            <i class="fa-solid fa-chevron-down" aria-hidden="true"></i>
          </summary>
          <div class="header-popover header-account-menu">
            ${user ? `
              <p class="header-menu-name">${escapeHtml(name)}</p>
              <a class="header-menu-item" href="/pages/profile.html"><i class="fa-regular fa-user" aria-hidden="true"></i> Hồ sơ cá nhân</a>
              <a class="header-menu-item" href="/pages/wishlist.html"><i class="fa-regular fa-heart" aria-hidden="true"></i> Đồ đã lưu</a>
              <a class="header-menu-item" href="/pages/my-products.html"><i class="fa-regular fa-rectangle-list" aria-hidden="true"></i> Tin đăng của tôi</a>
              ${user.role === 'admin' ? '<a class="header-menu-item" href="/pages/admin.html"><i class="fa-solid fa-gear" aria-hidden="true"></i> Quản trị</a>' : ''}
              <button class="header-menu-item" type="button" data-header-logout><i class="fa-solid fa-right-from-bracket" aria-hidden="true"></i> Đăng xuất</button>
            ` : `
              <a class="header-menu-item" href="/pages/login.html">Đăng nhập</a>
              <a class="header-menu-item" href="/pages/register.html">Tạo tài khoản</a>
            `}
          </div>
        </details>
        <a href="/pages/sell.html" class="header-sell" aria-label="Đăng bán"><i class="fa-solid fa-plus" aria-hidden="true"></i><span class="header-sell-label">Đăng bán</span></a>
      </div>
    </div>
    <dialog class="header-search" id="header-search-dialog" aria-labelledby="header-search-title">
      <div class="header-search-head">
        <h2 id="header-search-title">Tìm món đồ</h2>
        <form method="dialog"><button type="submit" class="btn btn-outline btn-icon" aria-label="Đóng tìm kiếm"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button></form>
      </div>
      <form action="/pages/products.html" class="search-box" role="search">
        <input class="form-input" type="search" name="search" id="header-search-input" maxlength="100" value="${escapeHtml(search)}" aria-label="Tên sản phẩm" placeholder="Ví dụ: máy ảnh, áo khoác…" autofocus>
        <button class="btn btn-primary" type="submit">Tìm</button>
      </form>
    </dialog>`;

  const avatar = host.querySelector('.header-avatar img');
  avatar?.addEventListener('error', () => avatar.remove(), { once: true });
  host.querySelector('[data-open-search]').addEventListener('click', openHeaderSearch);
  host.querySelector('[data-header-logout]')?.addEventListener('click', handleHeaderLogout);
  host.addEventListener('toggle', event => {
    const menu = event.target;
    if (menu.matches('.header-dropdown[open]')) {
      for (const other of host.querySelectorAll('.header-dropdown[open]')) {
        if (other !== menu) other.open = false;
      }
    }
  }, true);
  document.addEventListener('click', event => {
    for (const menu of host.querySelectorAll('.header-dropdown[open]')) {
      if (!menu.contains(event.target)) menu.open = false;
    }
  });
  host.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || event.defaultPrevented) return;
    const menu = event.target.closest('.header-dropdown[open]');
    if (!menu) return;
    menu.open = false;
    menu.querySelector('summary').focus();
  });
  const updateHeight = () => document.documentElement.style.setProperty(
    '--site-header-height', `${Math.ceil(host.getBoundingClientRect().height)}px`
  );
  updateHeight();
  if (typeof ResizeObserver === 'function') new ResizeObserver(updateHeight).observe(host);
}

function renderFooter() {
  const footer = document.getElementById('site-footer');
  if (!footer) return;
  footer.classList.add('site-footer');
  footer.innerHTML = `
    <div class="container">
      <div class="footer-brand">
        <a href="/" class="brand-logo" aria-label="REUSE · Trang chủ">REUSE</a>
        <p>Chợ đồ cũ trực tuyến</p>
      </div>
      <div class="footer-sections">
        <nav aria-label="Chợ đồ cũ">
          <h2 class="footer-title">Chợ đồ cũ</h2>
          <div class="footer-links">
            <a href="/#lineup">Món mới đăng</a>
            <a href="/pages/products.html">Khám phá tất cả</a>
            <a href="/pages/sell.html">Đăng bán đồ cũ</a>
          </div>
        </nav>
        <nav aria-label="Tài khoản">
          <h2 class="footer-title">Tài khoản</h2>
          <div class="footer-links">
            <a href="/pages/profile.html">Hồ sơ cá nhân</a>
            <a href="/pages/wishlist.html">Đồ đã lưu</a>
            <a href="/pages/login.html">Đăng nhập</a>
          </div>
        </nav>
      </div>
      <div class="footer-bottom">
        <p>&copy; 2026 REUSE</p>
        <div class="footer-links">
          <a href="mailto:support@reuse.vn">support@reuse.vn</a>
          <a href="https://zalo.me/g/dzw3go8cvt9cfyjgblin" target="_blank" rel="noopener noreferrer">Nhóm Zalo</a>
        </div>
      </div>
    </div>`;
}

function openHeaderSearch() {
  const dialog = document.getElementById('header-search-dialog');
  if (!dialog || dialog.open) return;
  dialog.showModal();
  dialog.querySelector('input').select();
}

function handleHeaderLogout() {
  if (typeof logout === 'function') {
    logout(); // Gọi hàm của TV2 nếu trang có nhúng auth.js
  } else {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    window.location.href = '/pages/login.html';
  }
}

function setupSearchShortcut() {
  window.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      openHeaderSearch();
    }
  });
}

let reuseDemoConfigPromise;
const DEMO_ORDER_STATUSES = { ordered: 'Đã đặt', ready: 'Sẵn sàng nhận', received: 'Đã nhận' };
const DEMO_PAYMENT_LABELS = { wallet: 'Ví thử', bank: 'Chuyển khoản', momo: 'MoMo', cash: 'Tiền mặt' };

function demoPaymentStatus(order) {
  if (order.paymentStatus !== 'pending') return 'Đã thanh toán';
  return order.paymentMethod === 'cash' ? 'Trả khi nhận hàng' : 'Chờ thanh toán';
}

function loadReuseDemoConfig() {
  if (!reuseDemoConfigPromise) {
    reuseDemoConfigPromise = fetch('/api/demo/config', { cache: 'no-store' })
      .then(response => response.ok ? response.json() : null)
      .then(result => result?.data?.enabled ? result.data : null)
      .catch(() => null);
  }
  return reuseDemoConfigPromise;
}

function getDemoUserId() {
  try {
    const id = Number(JSON.parse(localStorage.getItem('user'))?.id);
    if (getToken() && Number.isSafeInteger(id) && id > 0) return id;
  } catch { /* The visitor may have signed out. */ }
  return null;
}

function demoCartKey() {
  if (sessionUser()?.role === 'admin') return null;
  const id = getDemoUserId();
  return id ? 'reuse-demo-cart:' + id : null;
}

function getDemoCartIds() {
  try {
    const key = demoCartKey();
    const ids = key ? JSON.parse(localStorage.getItem(key)) : null;
    return Array.isArray(ids) ? [...new Set(ids.filter(id => Number.isSafeInteger(id) && id > 0))] : [];
  } catch {
    return [];
  }
}

function setDemoCartItem(id, added) {
  const key = demoCartKey();
  if (!key || !Number.isSafeInteger(id) || id < 1) return false;
  const ids = getDemoCartIds();
  if (ids.includes(id) === added) return true;
  try {
    const updated = added ? [...ids, id] : ids.filter(itemId => itemId !== id);
    localStorage.setItem(key, JSON.stringify(updated));
  } catch {
    return false;
  }
  window.dispatchEvent(new Event('reuse-cart-change'));
  return true;
}

function updateDemoCartControls() {
  const ids = getDemoCartIds();
  for (const button of document.querySelectorAll('[data-demo-cart-item]')) {
    const inCart = ids.includes(Number(button.dataset.demoCartItem));
    button.querySelector('span').textContent = inCart ? 'Xem trong giỏ hàng' : 'Thêm vào giỏ';
  }
  const count = document.getElementById('header-cart-count');
  if (count) {
    count.textContent = ids.length;
    count.hidden = !ids.length;
    count.closest('summary').setAttribute('aria-label', ids.length ? `Giỏ hàng, ${ids.length} sản phẩm` : 'Mua hàng');
  }
}

function createDemoCartButton(id) {
  const button = document.createElement('button');
  button.className = 'btn btn-outline';
  button.type = 'button';
  button.dataset.demoCartItem = id;
  button.innerHTML = '<i class="fa-solid fa-cart-shopping" aria-hidden="true"></i><span></span>';
  button.querySelector('span').textContent = getDemoCartIds().includes(id) ? 'Xem trong giỏ hàng' : 'Thêm vào giỏ';
  button.addEventListener('click', () => {
    if (!demoCartKey()) {
      location.href = '/pages/login.html?next=' + encodeURIComponent(location.pathname + location.search);
    } else if (getDemoCartIds().includes(id)) {
      location.href = '/pages/cart.html';
    } else if (setDemoCartItem(id, true)) {
      showToast('Đã thêm sản phẩm vào giỏ hàng.');
    } else {
      showToast('Không lưu được giỏ hàng trong trình duyệt.', 'error');
    }
  });
  return button;
}

async function renderDemoHeaderLinks() {
  const config = await loadReuseDemoConfig();
  const menu = document.querySelector('#site-header .header-shopping');
  if (!config || !menu) return;
  if (sessionUser()?.role === 'admin') {
    const orders = document.createElement('a');
    orders.href = '/pages/orders.html';
    orders.className = 'header-menu-item';
    orders.textContent = 'Lịch sử đơn mua';
    document.querySelector('.header-account-menu [data-header-logout]')?.before(orders);
    return;
  }
  menu.innerHTML = `
    <summary class="header-tool" aria-label="Mua hàng" title="Giỏ hàng và đơn mua">
      <i class="fa-solid fa-bag-shopping" aria-hidden="true"></i>
      <b class="header-cart-indicator" id="header-cart-count" aria-hidden="true" hidden></b>
    </summary>
    <div class="header-popover">
      <a href="/pages/cart.html" class="header-menu-item"><i class="fa-solid fa-cart-shopping" aria-hidden="true"></i> Giỏ hàng</a>
      <a href="/pages/orders.html" class="header-menu-item"><i class="fa-solid fa-box" aria-hidden="true"></i> Đơn mua</a>
      ${config.voucher ? `<div class="header-voucher">
        <strong>Voucher giao dịch</strong>
        <p>Giảm 10% tiền hàng, tối đa 100.000 ₫ cho mỗi đơn mua thử.</p>
        <div class="header-voucher-code">
          <input value="${escapeHtml(config.voucher)}" aria-label="Mã voucher" readonly>
          <button type="button" data-copy-voucher>Sao chép</button>
        </div>
        <p class="header-voucher-feedback" role="status" hidden></p>
      </div>` : ''}
    </div>`;
  for (const link of menu.querySelectorAll('a')) {
    if (link.pathname === location.pathname) link.setAttribute('aria-current', 'page');
  }
  menu.hidden = false;
  menu.querySelector('[data-copy-voucher]')?.addEventListener('click', async () => {
    const feedback = menu.querySelector('.header-voucher-feedback');
    try {
      await navigator.clipboard.writeText(config.voucher);
      feedback.textContent = 'Đã sao chép mã voucher.';
    } catch {
      const code = menu.querySelector('.header-voucher-code input');
      code.focus();
      code.select();
      feedback.textContent = 'Hãy sao chép mã đã chọn.';
    }
    feedback.hidden = false;
  });
  updateDemoCartControls();
  window.addEventListener('reuse-cart-change', updateDemoCartControls);
  window.addEventListener('pageshow', updateDemoCartControls);
  window.addEventListener('storage', event => {
    if (!event.key || event.key === 'user' || event.key === 'token' || event.key.startsWith('reuse-demo-cart:')) {
      updateDemoCartControls();
    }
  });
}

async function renderDemoFooterLinks() {
  const config = await loadReuseDemoConfig();
  const links = document.querySelector('.footer-bottom');
  if (!config || !links) return;
  const nav = document.createElement('nav');
  nav.className = 'footer-links';
  nav.setAttribute('aria-label', 'Giao dịch và nhóm dự án');
  const demo = document.createElement('a');
  demo.href = '/pages/demo.html';
  demo.textContent = config.integrated ? 'Giao dịch' : 'Giao dịch thử';
  const group = document.createElement('a');
  group.href = config.groupUrl;
  group.textContent = 'Nhóm REUSE';
  group.target = '_blank';
  group.rel = 'noopener noreferrer';
  nav.append(demo, group);
  links.append(nav);
}

document.addEventListener('DOMContentLoaded', () => {
  renderHeader();
  renderFooter();
  setupSearchShortcut();
  renderDemoHeaderLinks();
  renderDemoFooterLinks();
  if (location.pathname !== '/pages/admin.html') {
    import('/js/support-chat.js')
      .then(({ mountSupportChat }) => mountSupportChat({ loadConfig: loadReuseDemoConfig, formatPrice }))
      .catch(error => console.error('Không tải được trợ lý REUSE:', error));
  }
});
