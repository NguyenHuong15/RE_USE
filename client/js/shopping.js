(() => {
  const root = document.querySelector('[data-shopping-page]');
  if (!root) return;

  const isCart = root.dataset.shoppingPage === 'cart';
  const byId = id => document.getElementById(id);
  const list = byId('shopping-list');
  const state = byId('shopping-state');
  const filter = byId('order-filter');
  const cartSummary = byId('cart-summary');
  const orderFilters = byId('order-filters');
  const orderDate = new Intl.DateTimeFormat('vi-VN', {
    dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh'
  });
  let cart = [];
  let orders = [];
  let loadSequence = 0;

  function showState(message, action = '') {
    state.hidden = !message;
    state.innerHTML = message ? `<p>${escapeHtml(message)}</p>${action}` : '';
  }

  function productImage(product) {
    const image = product?.images?.[0]?.image_url;
    return typeof image === 'string' && image.startsWith('/uploads/') ? image : PLACEHOLDER_IMG;
  }

  async function readCartItem(id, userId) {
    const [listing, trade] = await Promise.allSettled([
      apiFetch('/products/' + id), apiFetch('/demo/products/' + id)
    ]);
    const product = listing.value?.data;
    const view = trade.value?.data;
    if (listing.reason?.status === 404 || trade.reason?.status === 404) return { id, unavailable: true };
    const offer = view?.offers?.find(entry => entry.buyerId === userId && entry.status === 'accepted');
    const problem = view?.sold || product?.status === 'sold' ? 'Đã bán hoặc đã có đơn thử'
      : !product || !view ? 'Không tải được tin hoặc tin đã bị gỡ'
      : view.isSeller ? 'Tin đăng của bạn'
      : view.auction?.status === 'open' ? 'Đang đấu giá'
      : '';
    return { id, product, offer, problem, price: offer?.amount ?? view?.price, bought: view?.order?.buyerId === userId };
  }

  function renderCart() {
    const ids = getDemoCartIds();
    const items = cart.filter(item => ids.includes(item.id));
    const available = items.filter(item => !item.problem);
    cartSummary.hidden = !available.length;
    byId('cart-summary-count').textContent = `${available.length} món có thể mua`;
    byId('cart-summary-total').textContent = formatPrice(available.reduce((total, item) => total + item.price, 0));
    showState(items.length ? '' : 'Giỏ hàng của bạn đang trống.',
      '<a class="btn btn-primary" href="/pages/products.html">Khám phá sản phẩm</a>');
    list.innerHTML = items.map(({ id, product, offer, problem, price }) => `
      <li class="shopping-card shopping-cart-item">
        <img class="shopping-thumb" src="${escapeHtml(productImage(product))}" alt="" loading="lazy">
        <div class="shopping-item-info">
          <h2>${product ? `<a href="/pages/product-detail.html?id=${id}">${escapeHtml(product.name)}</a>` : `Tin #${id}`}</h2>
          ${problem ? `<p class="shopping-unavailable">${escapeHtml(problem)}</p>` : `
            <p class="shopping-price">${formatPrice(price)}</p>
            ${offer ? '<p class="shopping-muted">Giá đã thương lượng</p>' : ''}`}
        </div>
        <div class="shopping-actions">
          ${problem ? '' : `<a class="btn btn-primary" href="/pages/demo.html?id=${id}#checkout">Thanh toán</a>`}
          <button class="btn btn-outline" type="button" data-remove-item="${id}">Xóa khỏi giỏ<span class="shopping-sr-only"> · ${escapeHtml(product?.name || `Tin #${id}`)}</span></button>
        </div>
      </li>`).join('');
  }

  function renderOrders() {
    const visible = orders.filter(order => !filter.value || order.status === filter.value);
    orderFilters.hidden = !orders.length;
    byId('order-count').textContent = filter.value ? `${visible.length} / ${orders.length} đơn mua` : `${orders.length} đơn mua`;
    showState(visible.length ? '' : orders.length ? 'Chưa có đơn ở trạng thái này.' : 'Bạn chưa có đơn mua thử.',
      orders.length ? '' : '<a class="btn btn-primary" href="/pages/products.html">Khám phá sản phẩm</a>');
    list.innerHTML = visible.map(order => {
      const date = new Date(order.createdAt);
      const time = Number.isFinite(date.getTime()) ? `<time datetime="${date.toISOString()}">${orderDate.format(date)}</time>` : '';
      const status = DEMO_ORDER_STATUSES[order.status];
      return `<li class="shopping-card shopping-order">
        <div class="shopping-order-head">
          <div><span class="shopping-order-id">Đơn #${Number(order.id)}</span>${time}</div>
          <span class="shopping-pill" data-status="${status ? escapeHtml(order.status) : ''}">${status || 'Chưa rõ trạng thái'}</span>
        </div>
        <div class="shopping-order-body">
          <div>
            <h2>${escapeHtml(order.productName)}</h2>
            <p class="shopping-muted">${order.delivery === 'home' ? 'Giao tận nhà' : 'Nhận trực tiếp'} · ${DEMO_PAYMENT_LABELS[order.paymentMethod] || DEMO_PAYMENT_LABELS.wallet}${order.source === 'offer' ? ' · Giá đã thương lượng' : order.source === 'auction' ? ' · Đấu giá' : ''}</p>
          </div>
          <div class="shopping-order-total"><span>${demoPaymentStatus(order)}</span><strong>${formatPrice(order.total)}</strong></div>
        </div>
        <div class="shopping-order-foot">
          <p>Tiền hàng ${formatPrice(order.price)}${order.shipping ? ` · Phí giao ${formatPrice(order.shipping)}` : ''}${order.discount ? ` · Voucher −${formatPrice(order.discount)}` : ''}</p>
          <a class="shopping-link" href="/pages/demo.html?id=${Number(order.productId)}#order" aria-label="Xem chi tiết đơn #${Number(order.id)}">Xem chi tiết <i class="fa-solid fa-arrow-right" aria-hidden="true"></i></a>
        </div>
      </li>`;
    }).join('');
  }

  async function load() {
    const sequence = ++loadSequence;
    if (isCart && sessionUser()?.role === 'admin') {
      cart = [];
      list.replaceChildren();
      cartSummary.hidden = true;
      showState('Tài khoản quản trị viên không được mua sản phẩm.',
        '<a class="btn btn-outline" href="/pages/admin.html#products">Quản lý sản phẩm</a>');
      return;
    }
    const config = await loadReuseDemoConfig();
    if (sequence !== loadSequence) return;
    const userId = getDemoUserId();
    if (!config || !userId) {
      list.replaceChildren();
      (cartSummary || orderFilters).hidden = true;
      const next = escapeHtml(encodeURIComponent(location.pathname));
      showState(config ? 'Đăng nhập để xem ' + (isCart ? 'giỏ hàng của bạn.' : 'lịch sử mua hàng của bạn.')
        : 'Giao dịch thử chưa được bật trên phiên bản này.', config
        ? `<a class="btn btn-primary" href="/pages/login.html?next=${next}">Đăng nhập</a>`
        : '<a class="btn btn-outline" href="/pages/products.html">Xem sản phẩm</a>');
      return;
    }

    const token = getToken();
    try {
      if (isCart) {
        const ids = getDemoCartIds();
        const items = [];
        for (let start = 0; start < ids.length; start += 6) {
          items.push(...await Promise.all(ids.slice(start, start + 6).map(id => readCartItem(id, userId))));
          if (sequence !== loadSequence || token !== getToken()) return;
        }
        cart = items.filter(item => !item.bought && !item.unavailable);
        items.filter(item => item.bought || item.unavailable).forEach(item => setDemoCartItem(item.id, false));
        renderCart();
      } else {
        const { data } = await apiFetch('/demo/dashboard');
        if (sequence !== loadSequence || token !== getToken()) return;
        orders = data.orders.filter(order => order.buyerId === userId);
        renderOrders();
      }
    } catch (error) {
      if (sequence !== loadSequence || token !== getToken()) return;
      showState(error.message, '<button class="btn btn-outline" type="button" data-shopping-retry>Thử lại</button>');
    }
  }

  root.addEventListener('click', event => {
    if (event.target.closest('[data-shopping-retry]')) load();
    const button = event.target.closest('[data-remove-item]');
    if (!button) return;
    const buttons = [...list.querySelectorAll('[data-remove-item]')];
    const index = buttons.indexOf(button);
    if (!setDemoCartItem(Number(button.dataset.removeItem), false)) {
      showToast('Không cập nhật được giỏ hàng.', 'error');
      return;
    }
    renderCart();
    const remaining = list.querySelectorAll('[data-remove-item]');
    (remaining[Math.min(index, remaining.length - 1)] || state.querySelector('a'))?.focus();
    showToast('Đã xóa sản phẩm khỏi giỏ.');
  });
  filter?.addEventListener('change', renderOrders);
  window.addEventListener('pageshow', event => { if (event.persisted) load(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) load(); });
  window.addEventListener('storage', event => {
    if (!event.key || ['token', 'user', demoCartKey()].includes(event.key)) load();
  });
  load();
})();
