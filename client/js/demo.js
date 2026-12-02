(() => {
  const root = document.querySelector(".demo-page");
  if (!root) return;
  const byId = id => document.getElementById(id);
  const productSelect = byId("demo-product-select");
  const walletMenu = byId("demo-wallet-strip");
  const orderHistory = byId("demo-passport");
  const orderShortcut = byId("demo-orders-shortcut");
  const tabs = [...root.querySelectorAll('[role="tab"]')];
  const params = new URLSearchParams(location.search);
  const numberFormat = new Intl.NumberFormat("vi-VN");
  const money = value => numberFormat.format(value) + " đ";
  const chatClock = new Intl.DateTimeFormat("vi-VN", { hour: "2-digit", minute: "2-digit" });
  const escape = escapeHtml;
  const sessionToken = getToken();
  const quickQuestions = ["Còn hàng không?", "Có bớt thêm không?", "Hẹn nhận trực tiếp"];
  const products = new Map();
  let me;
  let config;
  let tradeView;
  let previewOfferId;
  let currentProduct;
  let thread;
  let activeTab;
  let seller;
  let communityOpen = false;
  let communityTab = "communication";
  let discussion = location.hash === "#communication" || params.get("view") === "communication" ? "chat" : "comments";
  let gallery = [];
  let photoIndex = 0;
  let galleryProduct;
  let requestSeq = 0;
  let busy = false;
  let refreshing = false;

  const orderStatuses = DEMO_ORDER_STATUSES;
  const offerStatuses = { pending: "Đang chờ", accepted: "Đã chấp nhận", rejected: "Đã từ chối", used: "Đã dùng", closed: "Đã kết thúc", replaced: "Đã thay thế" };
  const sources = { auction: "Đấu giá", offer: "Giá đề xuất", buy: "Mua ngay" };
  const paymentChoices = {
    wallet: { icon: "fa-wallet", hint: "Trừ vào số dư ví thử.", submit: "Mua ngay" },
    bank: { icon: "fa-building-columns", hint: "Nhận mã QR thử sau khi đặt hàng.", submit: "Đặt hàng và lấy mã QR" },
    momo: { icon: "fa-mobile-screen", hint: "Nhận mã QR MoMo thử sau khi đặt hàng.", submit: "Đặt hàng và lấy mã QR" },
    cash: { icon: "fa-money-bill-wave", hint: "Trả tiền khi nhận hàng.", submit: "Đặt hàng" }
  };

  function status(message, type = "success") {
    const node = byId("demo-status");
    node.hidden = !message;
    node.dataset.type = type;
    node.textContent = message || "";
    node.classList.toggle("demo-status--announce", type === "success" && !byId("demo-content").hidden);
    if (message && typeof showToast === "function") showToast(message, type);
  }

  function endpoint(productId = currentProduct) {
    return "/demo/products/" + encodeURIComponent(productId);
  }

  function requireLoginLink(view = activeTab) {
    const next = new URLSearchParams(location.search);
    if (view) next.set("view", view);
    return "/pages/login.html?next=" + encodeURIComponent("/pages/demo.html" + (next.size ? "?" + next : ""));
  }

  function selectTab(id, updateUrl = false) {
    const target = tabs.find(tab => tab.dataset.tab === id);
    if (!target) return;
    activeTab = id;
    if (target.parentElement.classList.contains("demo-community-tabs")) {
      communityOpen = true;
      communityTab = id;
      byId("demo-community-card").hidden = false;
      byId("demo-contact").setAttribute("aria-expanded", "true");
      byId("demo-chat-privacy").hidden = id !== "communication";
    }
    for (const tab of target.parentElement.querySelectorAll('[role="tab"]')) {
      const selected = tab === target;
      tab.setAttribute("aria-selected", String(selected));
      tab.tabIndex = selected ? 0 : -1;
      byId(tab.getAttribute("aria-controls")).hidden = !selected;
    }
    if (updateUrl) {
      const url = new URL(location.href);
      url.hash = id;
      history.replaceState(null, "", url);
    }
    byId("demo-sign-in").href = requireLoginLink();
    if (id === "communication" || id === "checkout") refreshListingState();
  }

  function messageList(messages) {
    return messages.map(message => {
      const name = message.authorName || "Người dùng REUSE";
      const words = name.trim().split(/\s+/).filter(Boolean);
      const initials = [words[0], words.length > 1 ? words.at(-1) : ""]
        .map(word => word?.[0] || "").join("").toLocaleUpperCase("vi-VN");
      const fromSeller = seller?.id === message.authorId;
      const time = new Date(message.createdAt);
      return `<li class="demo-chat-entry" data-tone="${Number(message.authorId) % 3}"
        ${me?.id === message.authorId ? "data-self" : ""} ${fromSeller ? "data-seller" : ""}>
        <span class="demo-chat-avatar" aria-hidden="true">${escape(initials)}</span>
        <div class="demo-chat-bubble">
          <div class="demo-chat-message-meta">
            <strong>${escape(name)}</strong>
            ${fromSeller ? '<span class="demo-chat-seller">Người bán</span>' : ""}
            ${Number.isFinite(time.getTime()) ? `<time datetime="${time.toISOString()}">${chatClock.format(time)}</time>` : ""}
          </div>
          <p>${escape(message.content)}</p>
        </div>
      </li>`;
    }).join("");
  }

  function setTabCount(id, count) {
    const badge = byId(id);
    badge.textContent = count;
    badge.hidden = !count;
  }

  function updateChatCount() {
    const log = byId(discussion === "chat" ? "demo-private-messages" : "demo-comments");
    setTabCount("demo-chat-count", Number(log?.dataset.count) || 0);
  }

  function orderSummary(order) {
    return `<div class="demo-stack">
      <div><strong>${escape(order.productName)}</strong> · ${orderStatuses[order.status]}</div>
      <p>${sources[order.source]} · ${order.delivery === "home" ? "Giao tại nhà" : "Tự nhận"} · ${money(order.total)}</p>
      ${order.source === "offer" ? `<p>Giá đã thương lượng ${money(order.price)}</p>` : ""}
      ${order.address ? `<p>Địa chỉ thử: ${escape(order.address)}</p>` : ""}
      ${order.discount ? `<p>Voucher giảm ${money(order.discount)}</p>` : ""}
      <dl class="demo-order-payment">
        <div><dt>Phương thức</dt><dd>${DEMO_PAYMENT_LABELS[order.paymentMethod] || DEMO_PAYMENT_LABELS.wallet}</dd></div>
        <div><dt>Thanh toán</dt><dd data-payment-status="${order.paymentStatus === "pending" ? "pending" : "paid"}">${demoPaymentStatus(order)}</dd></div>
      </dl>
    </div>`;
  }

  function needsOnlinePayment(order) {
    return order.paymentStatus === "pending" && (order.paymentMethod === "bank" || order.paymentMethod === "momo");
  }

  function orderButton(order) {
    if (needsOnlinePayment(order)) {
      return order.sellerId === me?.id ? '<p class="demo-muted">Chờ người mua xác nhận thanh toán thử để chuẩn bị hàng.</p>' : "";
    }
    if (order.status === "ordered" && order.sellerId === me?.id) {
      return '<button type="button" class="btn btn-primary" data-demo-action="ready">Đã chuẩn bị hàng</button>';
    }
    if (order.status === "ready" && order.buyerId === me?.id) {
      const label = order.paymentMethod === "cash" ? "Xác nhận đã nhận và trả tiền" : "Xác nhận đã nhận";
      return `<button type="button" class="btn btn-primary" data-demo-action="receive">${label}</button>`;
    }
    return "";
  }

  function renderPaymentQr(order) {
    const section = byId("demo-order-detail");
    section.insertAdjacentHTML("beforeend", `<section class="demo-payment-qr" aria-labelledby="demo-qr-title">
      <div class="demo-qr-image">
        <img alt="Mã QR minh họa thanh toán đơn hàng thử" width="208" height="208" hidden>
        <p data-qr-status role="status">Đang tạo mã QR…</p>
      </div>
      <div class="demo-qr-details">
        <h3 id="demo-qr-title"><i class="fa-solid fa-qrcode" aria-hidden="true"></i> QR ${DEMO_PAYMENT_LABELS[order.paymentMethod]}</h3>
        <dl>
          <div><dt>Mã đơn</dt><dd>REUSE-DH${Number(order.id)}</dd></div>
          <div><dt>Số tiền</dt><dd>${money(order.total)}</dd></div>
        </dl>
        <p>Mã QR chỉ chứa thông tin đơn thử. Bấm xác nhận để mô phỏng thanh toán.</p>
        <button type="button" class="btn btn-primary" data-demo-action="confirm-payment">Xác nhận thanh toán thử</button>
      </div>
    </section>`);
    const image = section.querySelector(".demo-qr-image img");
    const note = section.querySelector("[data-qr-status]");
    apiFetch(endpoint(order.productId) + "/payment-qr").then(({ data }) => {
      if (!section.isConnected || getToken() !== sessionToken) return;
      image.src = data.image;
      image.hidden = false;
      note.hidden = true;
    }).catch(() => {
      note.textContent = "Chưa tải được mã QR. Bạn có thể bấm Làm mới để thử lại.";
    });
  }

  function renderWallet(info) {
    byId("demo-wallet").textContent = money(info.wallet.available);
    byId("demo-held").textContent = info.wallet.reserved ? "Đang giữ để đấu giá " + money(info.wallet.reserved) : "";
    byId("demo-held").hidden = !info.wallet.reserved;
    byId("demo-impact").textContent = info.impact.items + " món đã được dùng lại";
    byId("demo-impact-value").textContent = "Giá trị đồ đã trao tay " + money(info.impact.value);
    byId("demo-orders").innerHTML = info.orders.length
      ? `<ul class="demo-list">${info.orders.map(order => `<li class="demo-stack demo-stack--compact">
          <strong>${escape(order.productName)}</strong>
          <p class="demo-muted">${orderStatuses[order.status]} · ${money(order.total)}</p>
          <a href="/pages/demo.html?id=${Number(order.productId)}#order" data-open-order="${Number(order.productId)}">Mở đơn hàng</a>
        </li>`).join("")}</ul>`
      : '<p class="demo-muted">Chưa có đơn hàng thử.</p>';
  }

  function acceptedOffers(data) {
    return (data.offers || []).filter(offer => offer.status === "accepted");
  }

  function acceptedOffer(data) {
    const offers = acceptedOffers(data);
    if (data.isSeller) return offers.find(offer => offer.id === previewOfferId) ?? offers.at(-1);
    return offers.find(offer => offer.buyerId === me?.id);
  }

  function renderTradePrice(data) {
    const offer = acceptedOffer(data);
    const order = data.order;
    const price = order?.price ?? offer?.amount ?? data.price;
    const buyerName = data.isSeller && (order?.source === "offer" ? order.buyerName : offer?.buyerName);
    byId("demo-price-label").textContent = buyerName ? "Giá đã chấp nhận cho " + buyerName
      : order?.source === "offer" || offer ? "Giá đã thương lượng"
      : order ? "Giá giao dịch" : "Giá bán";
    byId("demo-product-price").textContent = money(price);
    const discounted = price < data.price;
    const previous = byId("demo-price-original");
    previous.hidden = !discounted;
    previous.textContent = discounted ? money(data.price) : "";
    const discount = discounted ? Math.floor(1000 * (data.price - price) / data.price) / 10 : 0;
    const saving = byId("demo-price-saving");
    saving.hidden = !discount;
    saving.textContent = discount ? "−" + numberFormat.format(discount) + "%" : "";
    const form = byId("demo-checkout").querySelector('[data-demo-form="buy"]');
    if (form) {
      form.dataset.checkoutPrice = price;
      updateCheckoutQuote(form);
    }
  }

  function voucherCode(form) {
    return form.elements.voucher.value.trim().toUpperCase();
  }

  function updateCheckoutQuote(form) {
    const price = Number(form.dataset.checkoutPrice);
    if (!Number.isFinite(price)) return;
    const shipping = form.elements.delivery.value === "home" ? config.homeFee : 0;
    const discount = form.dataset.appliedVoucher ? Math.min(Math.floor(price / 10), 100000) : 0;
    const breakdown = "Tạm tính " + money(price) + (shipping ? " + Giao hàng " + money(shipping) : "");
    byId("demo-total-detail").textContent = breakdown + (discount ? " − Voucher " + money(discount) : "");
    byId("demo-total").textContent = money(price + shipping - discount);
  }

  function setDeliveryAddress(form) {
    const show = Boolean(me) && form.elements.delivery.value === "home";
    form.elements.address.disabled = !show;
    byId("demo-address").hidden = !show;
  }

  function paymentOptions(methods) {
    return `<fieldset class="demo-payment-picker">
      <legend>Thanh toán</legend>
      <div class="demo-payment-grid">
        ${methods.map((method, index) => `<label>
          <input class="demo-sr-only" type="radio" name="paymentMethod" value="${method}" aria-describedby="demo-payment-hint" ${index === 0 ? "checked" : ""}>
          <i class="fa-solid ${paymentChoices[method].icon}" aria-hidden="true"></i>
          <span>${DEMO_PAYMENT_LABELS[method]}</span>
        </label>`).join("")}
      </div>
      <p class="demo-muted" id="demo-payment-hint" aria-live="polite"></p>
    </fieldset>`;
  }

  function updatePaymentSelection(form) {
    const choice = paymentChoices[form.elements.paymentMethod?.value];
    if (!choice) return;
    byId("demo-payment-hint").textContent = choice.hint;
    const submitLabel = byId("demo-buy-label");
    if (submitLabel) submitLabel.textContent = choice.submit;
  }

  function renderCheckoutActions(data, available) {
    const cart = byId("demo-cart-action");
    const offer = byId("demo-offer-action");
    cart.hidden = !available || data.isSeller || data.canBuy === false;
    offer.hidden = !available || data.price <= 1 || (!data.isSeller && data.canBuy === false);
    cart.replaceChildren();
    if (!cart.hidden) cart.append(createDemoCartButton(currentProduct));
    offer.innerHTML = offer.hidden ? "" : me
      ? '<button class="btn btn-outline" type="button" data-show-offers><i class="fa-solid fa-hand-holding-dollar" aria-hidden="true"></i> <span id="demo-offer-toggle-label">Đề xuất giá</span></button>'
      : `<a class="btn btn-outline" href="${escape(requireLoginLink("checkout"))}">Đề xuất giá</a>`;
  }

  function renderCheckout(data) {
    const node = byId("demo-checkout");
    const auctionOpen = data.auction?.status === "open";
    renderCheckoutActions(data, !data.order && !auctionOpen && !data.sold);
    if (data.order) {
      const canReview = data.order.status === "received" && data.order.buyerId === me?.id && !data.reviews.length;
      const action = canReview
        ? '<button class="btn btn-outline" type="button" data-open-tab="reviews">Viết đánh giá</button>'
        : orderButton(data.order);
      node.innerHTML = `<section class="demo-stack demo-order-detail" id="demo-order-detail" aria-labelledby="demo-order-heading" tabindex="-1">
        <h2 id="demo-order-heading">Đơn hàng #${Number(data.order.id)}</h2>
        ${orderSummary(data.order)}${action}
      </section>`;
      if (needsOnlinePayment(data.order) && data.order.buyerId === me?.id) renderPaymentQr(data.order);
      return;
    }
    if (auctionOpen) {
      node.innerHTML = '<div class="demo-stack"><p class="demo-muted">Tin đang được đấu giá.</p><button class="btn btn-outline" type="button" data-open-tab="negotiation">Xem đấu giá</button></div>';
      return;
    }
    if (data.sold) {
      node.innerHTML = '<p class="demo-muted">Tin này đã bán hoặc đã có đơn mua thử.</p>';
      return;
    }
    if (data.canBuy === false) {
      node.innerHTML = data.isSeller ? '<p class="demo-muted">Chưa có đơn mua cho tin của bạn.</p>'
        : '<p class="demo-muted">Tài khoản quản trị viên không được mua sản phẩm.</p>';
      return;
    }
    const methods = (config.paymentMethods || []).filter(method => Object.hasOwn(paymentChoices, method));
    const previous = node.querySelector('[data-demo-form="buy"]');
    const sameProduct = previous?.dataset.productId === String(currentProduct);
    const draft = sameProduct ? {
      delivery: previous.elements.delivery.value,
      address: previous.elements.address.value,
      voucher: previous.elements.voucher.value,
      appliedVoucher: previous.dataset.appliedVoucher,
      payment: previous.elements.paymentMethod?.value
    } : null;
    node.innerHTML = `<form data-demo-form="buy" data-preview-order="${Boolean(data.isSeller)}" class="demo-checkout-form">
      <div class="demo-checkout-section">
        <fieldset class="demo-delivery">
          <legend>Nhận hàng</legend>
          <div class="demo-delivery-options">
            <label class="demo-choice">
              <input type="radio" name="delivery" value="home" checked>
              <span>Giao tận nhà <small>+${money(config.homeFee)}</small></span>
            </label>
            <label class="demo-choice">
              <input type="radio" name="delivery" value="pickup">
              <span>Tự đến nhận</span>
            </label>
          </div>
        </fieldset>
        <label class="demo-address-field" id="demo-address" hidden>Địa chỉ nhận hàng thử
          <input name="address" placeholder="Ví dụ: 12 Đường Mẫu, Quận 1" minlength="5" maxlength="200" disabled ${data.isSeller ? "" : "required"}>
        </label>
      </div>
      <div class="demo-voucher demo-checkout-section">
        <div class="demo-voucher-heading">
          <label for="demo-voucher-code">Voucher</label>
          <button class="demo-text-action" id="demo-pick-voucher" type="button">Dùng ${escape(config.voucher)}</button>
        </div>
        <div class="demo-voucher-row">
          <input id="demo-voucher-code" name="voucher" placeholder="Nhập mã giảm giá" maxlength="20" autocomplete="off" spellcheck="false" aria-describedby="demo-voucher-note">
          <button class="btn btn-outline" type="button" id="demo-apply-voucher">Áp dụng</button>
        </div>
        <p id="demo-voucher-note" class="demo-muted" role="status" hidden></p>
      </div>
      ${methods.length ? `<div class="demo-checkout-section">${paymentOptions(methods)}</div>` : ""}
      <div id="demo-quote" class="demo-quote demo-checkout-section">
        <p id="demo-total-detail"></p>
        <div class="demo-total-row"><span>Tổng cộng</span><strong id="demo-total" aria-live="polite"></strong></div>
      </div>
      <div class="demo-buy-actions">
        ${me ? '<button class="btn btn-primary" type="submit"><i class="fa-solid fa-bag-shopping" aria-hidden="true"></i> <span id="demo-buy-label">Mua ngay</span></button>'
          : `<a class="btn btn-primary" href="${escape(requireLoginLink("checkout"))}">Đăng nhập để mua</a>`}
      </div>
      ${data.isSeller ? '<p class="demo-preview-note" id="demo-preview-note" role="status" hidden>Đây là bản xem thử giao diện mua cho tin của bạn. Dùng tài khoản người mua để đặt đơn thử.</p>' : ""}
    </form>`;
    const form = node.querySelector("form");
    form.dataset.productId = currentProduct;
    if (draft) {
      form.elements.delivery.value = draft.delivery;
      form.elements.address.value = draft.address;
      form.elements.voucher.value = draft.voucher;
      form.dataset.appliedVoucher = draft.appliedVoucher || "";
      if (methods.includes(draft.payment)) form.elements.paymentMethod.value = draft.payment;
    }
    setDeliveryAddress(form);
    updatePaymentSelection(form);
    const voucherNote = byId("demo-voucher-note");
    form.elements.voucher.addEventListener("input", () => {
      delete form.dataset.appliedVoucher;
      voucherNote.hidden = true;
      updateCheckoutQuote(form);
    });
    const applyVoucher = () => {
      const code = voucherCode(form);
      const valid = Boolean(code) && code === config.voucher;
      form.dataset.appliedVoucher = valid ? code : "";
      voucherNote.textContent = valid ? "Đã áp dụng mã " + code + "."
        : code ? "Mã giảm giá không hợp lệ." : "Nhập mã để áp dụng.";
      voucherNote.dataset.type = valid ? "success" : "error";
      voucherNote.hidden = false;
      updateCheckoutQuote(form);
    };
    if (form.dataset.appliedVoucher) applyVoucher();
    form.elements.voucher.addEventListener("keydown", event => {
      if (event.key !== "Enter" || event.isComposing) return;
      event.preventDefault();
      applyVoucher();
    });
    byId("demo-apply-voucher").addEventListener("click", applyVoucher);
    byId("demo-pick-voucher").addEventListener("click", () => {
      form.elements.voucher.value = config.voucher;
      applyVoucher();
    });
    form.addEventListener("change", event => {
      if (event.target.name === "delivery") setDeliveryAddress(form);
      if (event.target.name === "paymentMethod") updatePaymentSelection(form);
      updateCheckoutQuote(form);
    });
  }

  function offerAmount(input) {
    const value = input.trim();
    if (!/^(?:\d+|[1-9]\d{0,2}(?:\.\d{3})+)$/.test(value)) return NaN;
    return Number(value.replaceAll(".", ""));
  }

  function renderOffers(data) {
    const card = byId("demo-offers-card");
    const offers = data.offers || [];
    const canOffer = me && data.canBuy !== false && !data.isSeller && !data.sold && data.auction?.status !== "open";
    const canChoosePreview = data.isSeller && acceptedOffers(data).length > 1 && !data.order;
    const visibleOfferId = acceptedOffer(data)?.id;
    const activeOffer = offers.find(offer => ["pending", "accepted"].includes(offer.status));
    const label = byId("demo-offer-toggle-label");
    if (label) label.textContent = activeOffer ? "Xem đề xuất" : "Đề xuất giá";
    const offerList = offers.map(offer => `<li class="demo-stack">
      ${data.isSeller ? escape(offer.buyerName) + " · " : ""}${money(offer.amount)} · ${offerStatuses[offer.status]}
      ${canChoosePreview && offer.status === "accepted" ? `<div>
        <button class="demo-text-action" type="button" data-preview-offer="${Number(offer.id)}"
          aria-pressed="${visibleOfferId === offer.id}">Xem tổng tiền</button>
      </div>` : ""}
      ${data.isSeller && offer.status === "pending" && !data.sold && data.auction?.status !== "open" ? `<div class="demo-row">
        <button class="btn btn-primary" type="button" data-demo-action="decide-offer" data-offer="${Number(offer.id)}" data-decision="accepted">Chấp nhận</button>
        <button class="btn btn-outline" type="button" data-demo-action="decide-offer" data-offer="${Number(offer.id)}" data-decision="rejected">Từ chối</button></div>` : ""}
    </li>`).join("");
    const offerForm = canOffer && data.price > 1 && (!activeOffer || config.offerReplacement)
      ? `<form data-demo-form="offer" data-max="${data.price - 1}" class="demo-form"
          ${activeOffer ? `data-replace-offer-id="${Number(activeOffer.id)}"` : ""}>
          <div class="demo-row"><label>Giá đề xuất (đ)
            <input name="amount" type="text" inputmode="numeric" maxlength="20" placeholder="Ví dụ 300.000"
              aria-describedby="demo-offer-amount-note" required></label>
            <button class="btn btn-outline" type="submit">${activeOffer ? "Gửi giá mới" : "Gửi đề xuất"}</button></div>
          <p id="demo-offer-amount-note" class="demo-muted demo-offer-note" role="status">Nhập số tiền bằng đồng, ví dụ 300.000 hoặc 300000.</p>
        </form>` : "";
    card.open = card.open || Boolean(activeOffer);
    card.hidden = !card.open && !offerList;
    const list = offerList ? `<ul class="demo-list">${offerList}</ul>`
      : data.isSeller ? '<p class="demo-muted">Chưa có đề xuất nào.</p>' : "";
    const formSection = activeOffer && offerForm ? `<details class="demo-edit-offer">
      <summary>Sửa giá đề xuất</summary>
      <p class="demo-muted demo-offer-note">Giá mới sẽ thay đề xuất hiện tại và cần người bán xác nhận lại.</p>
      ${offerForm}
    </details>` : offerForm;
    byId("demo-offers").innerHTML = activeOffer ? list + formSection : formSection + list;
  }

  function renderNegotiation(data) {
    const auction = data.auction;
    let auctionContent = '<p class="demo-muted">Chưa có phiên đấu giá.</p>';
    if (auction?.status === "closed") auctionContent = '<p class="demo-muted">Phiên gần nhất đã kết thúc.</p>';
    if (auction?.status === "open") {
      const nextBid = auction.highestBid ? auction.highestBid + 1 : auction.opening;
      auctionContent = `<div class="demo-stack">
        <p>${auction.highestBid ? "Giá cao nhất" : "Giá mở đầu"} <strong>${money(auction.highestBid || auction.opening)}</strong> · ${auction.bidCount} lượt</p>
        <p data-auction-end="${Number(auction.endsAt)}"></p>
        ${data.isLeading ? "<p>Bạn đang dẫn đầu. Ví đã giữ tiền đặt giá.</p>" : ""}
        ${data.isSeller ? '<button class="btn btn-outline" type="button" data-demo-action="close-auction">Chốt phiên thử</button>' : ""}
        ${me && data.canBuy !== false && !data.isSeller && nextBid <= 9999999999 ? `<form data-demo-form="bid" class="demo-row"><label>Giá đặt
          <input name="amount" type="number" min="${nextBid}" max="9999999999" step="1" value="${nextBid}" required></label>
          <button class="btn btn-primary" type="submit">Đặt giá</button></form>` : ""}
      </div>`;
    }
    if (data.isSeller && !data.sold && auction?.status !== "open") {
      auctionContent += `<form data-demo-form="open-auction" class="demo-row">
        <label>Giá mở đầu<input name="opening" type="number" min="1" max="9999999999" step="1" required></label>
        <label>Thời lượng<select name="minutes"><option value="1">1 phút</option><option value="5">5 phút</option><option value="15">15 phút</option></select></label>
        <button class="btn btn-primary" type="submit">Mở đấu giá</button>
      </form>`;
    }
    byId("demo-negotiation").innerHTML = `<div class="demo-stack"><h2>Đấu giá sản phẩm</h2>${auctionContent}</div>`;
    updateAuctionClock();
  }

  function renderCommunication(data) {
    const node = byId("demo-communication");
    const canShowOffer = !data.isSeller && Boolean(byId("demo-offer-action").querySelector("[data-show-offers]"));
    node.innerHTML = `<div class="demo-chat-window">
      <div class="demo-chat-window-head">
        <h2 id="demo-chat-title"></h2>
        ${canShowOffer ? '<button type="button" class="btn demo-chat-offer" data-show-offers>Gửi đề xuất giá nhanh</button>' : ""}
      </div>
      <div class="demo-discussion-switch" role="group" aria-label="Hình thức trao đổi">
        <button type="button" aria-pressed="false" data-discussion="chat" aria-controls="demo-private-panel">Chat riêng</button>
        <button type="button" aria-pressed="false" data-discussion="comments" aria-controls="demo-public-panel">Hỏi đáp công khai</button>
      </div>
      <div id="demo-public-panel" data-discussion-panel="comments">
        <ul id="demo-comments" class="demo-list demo-chat-log" aria-label="Hỏi đáp công khai" aria-live="polite"></ul>
        ${chatComposer("comment")}
      </div>
      <div id="demo-private-panel" data-discussion-panel="chat" hidden></div>
    </div>`;
    renderComments(data.comments);
    renderPrivatePanel(data);
    selectDiscussion(discussion);
  }

  function chatComposer(action) {
    if (!me) {
      return `<p class="demo-chat-sign-in"><a href="${escape(requireLoginLink("communication"))}">Đăng nhập</a> để gửi nội dung.</p>`;
    }
    const label = action === "message" ? "Tin nhắn riêng" : "Câu hỏi công khai";
    return `<div class="demo-chat-quick"><span>Hỏi nhanh</span>
      ${quickQuestions.map(question => `<button type="button" data-quick-question="${escape(question)}">${escape(question)}</button>`).join("")}
      </div><form class="demo-chat-compose" data-demo-form="${action}">
        <label><span class="demo-sr-only">${label}</span><textarea name="content" rows="1" maxlength="500"
          placeholder="${action === "message" ? "Nhập tin nhắn riêng…" : "Nhập câu hỏi công khai…"}" required></textarea></label>
        <button type="submit" class="btn btn-primary">Gửi <i class="fa-solid fa-paper-plane" aria-hidden="true"></i></button>
      </form>`;
  }

  function updateChatHeading() {
    const inChat = discussion === "chat";
    const isSeller = me && seller?.id === me.id;
    const title = byId("demo-chat-title");
    if (title) {
      const buyerName = byId("demo-thread")?.selectedOptions[0]?.textContent;
      title.textContent = !inChat ? "Hỏi đáp về sản phẩm"
        : isSeller && !buyerName ? "Hộp thư người bán"
        : "Nhắn tin với " + (isSeller ? buyerName : seller?.full_name || "người bán");
    }
    byId("demo-chat-privacy").textContent = inChat
      ? "Chỉ người mua và người bán xem cuộc trò chuyện."
      : "Mọi người có thể xem câu hỏi công khai.";
  }

  function selectDiscussion(mode) {
    discussion = mode;
    for (const button of root.querySelectorAll("[data-discussion]")) {
      button.setAttribute("aria-pressed", String(button.dataset.discussion === mode));
    }
    for (const panel of root.querySelectorAll("[data-discussion-panel]")) {
      panel.hidden = panel.dataset.discussionPanel !== mode;
    }
    updateChatHeading();
    updateChatCount();
    if (mode === "chat" && communityOpen && communityTab === "communication") refreshChat();
  }

  function renderComments(comments) {
    const list = byId("demo-comments");
    const marker = String(comments[comments.length - 1]?.id || 0);
    if (list.dataset.last === marker) return;
    list.dataset.last = marker;
    list.dataset.count = comments.length;
    list.innerHTML = messageList(comments) || '<li class="demo-chat-empty">Chưa có câu hỏi về sản phẩm này.</li>';
    list.scrollTop = list.scrollHeight;
    updateChatCount();
  }

  function renderPrivatePanel(data) {
    if (data.isSeller) {
      if (!data.threads.some(entry => entry.id === thread)) thread = data.threads[0]?.id;
    } else {
      thread = me?.id;
    }
    const threadChoices = data.isSeller && data.threads.length
      ? `<label class="demo-thread-picker">Người mua<select id="demo-thread">${data.threads.map(entry =>
          `<option value="${Number(entry.id)}" ${thread === entry.id ? "selected" : ""}>${escape(entry.name)}</option>`
        ).join("")}</select></label>` : "";
    const empty = me && !thread ? "Chưa có người mua bắt đầu cuộc trò chuyện." : "Chưa có tin nhắn riêng.";
    byId("demo-private-panel").innerHTML = `${threadChoices}
      <ul id="demo-private-messages" class="demo-list demo-chat-log" aria-label="Tin nhắn riêng" aria-live="polite">
        <li class="demo-chat-empty">${empty}</li>
      </ul>
      ${!me || thread ? chatComposer("message") : ""}`;
    updateChatHeading();
    updateChatCount();
  }

  async function refreshListingState() {
    const id = currentProduct;
    const seq = requestSeq;
    const wantsChat = communityOpen && !byId("demo-community-card").hidden && communityTab === "communication";
    const wantsCheckout = tradeView && (!tradeView.sold || tradeView.order) && !byId("demo-product-sections").hidden && !byId("demo-panel-checkout").hidden;
    if (!id || !tradeView || document.hidden || busy || refreshing || getToken() !== sessionToken) return;
    refreshing = true;
    try {
      const { data } = await apiFetch(endpoint(id) + (me ? "" : "/public"));
      if (seq !== requestSeq || id !== currentProduct || busy || getToken() !== sessionToken) return;
      if (wantsCheckout) {
        if (data.sold !== tradeView.sold || data.auction?.status !== tradeView.auction?.status ||
            data.order?.id !== tradeView.order?.id || data.order?.status !== tradeView.order?.status ||
            data.order?.paymentStatus !== tradeView.order?.paymentStatus || data.isSeller !== tradeView.isSeller ||
            data.canBuy !== tradeView.canBuy) {
          await updatePage();
          return;
        }
        const offersChanged = JSON.stringify(data.offers) !== JSON.stringify(tradeView.offers);
        if (offersChanged || data.price !== tradeView.price) {
          renderTradePrice(data);
          renderOffers(data);
        }
        tradeView = data;
      }
      if (!wantsChat || communityTab !== "communication" || byId("demo-community-card").hidden) return;
      renderComments(data.comments);
      if (data.isSeller && data.threads.length) {
        const choices = byId("demo-thread");
        if (!choices) renderPrivatePanel(data);
        else {
          const existing = new Set([...choices.options].map(option => Number(option.value)));
          for (const entry of data.threads) {
            if (!existing.has(entry.id)) choices.add(new Option(entry.name, entry.id));
          }
        }
      }
      if (discussion === "chat") await refreshChat();
    } catch (error) {
      if (error.status === 404 && seq === requestSeq && id === currentProduct) location.replace("/pages/products.html");
    }
    finally { refreshing = false; }
  }

  function renderReviews(data) {
    setTabCount("demo-review-count", data.reviews.length);
    const reviews = data.reviews.map(review => `<li>
      <strong>${escape(review.authorName)}</strong> · <span class="demo-stars" aria-label="${review.stars} trên 5 sao">
      ${"★".repeat(review.stars)}${"☆".repeat(5 - review.stars)}</span><p>${escape(review.content)}</p>
    </li>`).join("");
    const canReview = me && data.order?.buyerId === me.id && data.order.status === "received" && !reviews;
    byId("demo-reviews").innerHTML = `<ul id="demo-review-list" class="demo-list">${reviews || '<li class="demo-muted">Chưa có đánh giá.</li>'}</ul>
      ${canReview ? `<form data-demo-form="review" class="demo-form">
        <label>Số sao<select name="stars"><option value="5">5 sao</option><option value="4">4 sao</option><option value="3">3 sao</option><option value="2">2 sao</option><option value="1">1 sao</option></select></label>
        <label>Nội dung đánh giá<textarea name="content" maxlength="500" required></textarea></label>
        <button class="btn btn-outline" type="submit">Gửi đánh giá</button>
      </form>` : "<p class=\"demo-muted\">Người mua có thể đánh giá sau khi xác nhận nhận hàng.</p>"}`;
  }

  async function refreshChat() {
    const log = byId("demo-private-messages");
    if (!log || !thread || document.hidden) return;
    const buyer = thread;
    const id = currentProduct;
    try {
      const { data } = await apiFetch(endpoint(id) + "/chat/" + encodeURIComponent(buyer));
      if (!log.isConnected || buyer !== thread || id !== currentProduct) return;
      const marker = String(data[data.length - 1]?.id || 0);
      if (log.dataset.last !== marker) {
        log.dataset.last = marker;
        log.dataset.count = data.length;
        log.innerHTML = messageList(data) || '<li class="demo-chat-empty">Chưa có tin nhắn riêng. Bạn có thể gửi câu hỏi đầu tiên.</li>';
        log.scrollTop = log.scrollHeight;
        updateChatCount();
      }
    } catch (error) {
      if (log.isConnected && !log.dataset.last) {
        const notice = document.createElement("li");
        notice.className = "demo-chat-empty";
        notice.textContent = error.message;
        log.replaceChildren(notice);
      }
    }
  }

  function updateAuctionClock() {
    const clock = root.querySelector("[data-auction-end]");
    if (!clock) return;
    const seconds = Math.max(0, Math.ceil((Number(clock.dataset.auctionEnd) - Date.now()) / 1000));
    clock.textContent = seconds ? Math.floor(seconds / 60) + " phút " + seconds % 60 + " giây còn lại" : "Đã hết giờ. Bấm Làm mới để xem kết quả.";
  }

  function showPhoto(index) {
    photoIndex = index;
    const source = gallery[index];
    const container = byId("demo-product-image");
    const node = document.createElement(source ? "img" : "p");
    if (source) {
      node.src = source;
      node.alt = byId("demo-product-name").textContent;
    } else {
      node.textContent = "Tin này chưa có ảnh.";
    }
    container.replaceChildren(node);
    byId("demo-expand-photo").hidden = !source;
    for (const button of byId("demo-thumbnails").children) {
      button.setAttribute("aria-pressed", String(Number(button.dataset.photo) === index));
    }
  }

  function renderGallery(product) {
    if (galleryProduct !== product.id) photoIndex = 0;
    galleryProduct = product.id;
    gallery = (product.images || []).map(image => image.image_url)
      .filter(url => typeof url === "string" && url.startsWith("/uploads/"));
    const strip = byId("demo-thumbnails");
    strip.hidden = gallery.length < 2;
    strip.replaceChildren();
    if (!strip.hidden) {
      for (const [index, source] of gallery.entries()) {
        const button = document.createElement("button");
        button.className = "demo-thumb";
        button.type = "button";
        button.dataset.photo = index;
        button.setAttribute("aria-label", "Xem ảnh " + (index + 1));
        const img = document.createElement("img");
        img.src = source;
        img.alt = "";
        button.append(img);
        strip.append(button);
      }
    }
    showPhoto(Math.min(photoIndex, Math.max(0, gallery.length - 1)));
  }

  function renderProduct(product, data) {
    seller = product.seller;
    byId("demo-product-name").textContent = product.name;
    byId("demo-crumb-product").textContent = product.name;
    document.title = product.name + " | Giao dịch thử REUSE";
    const condition = CONDITION_LABELS[product.condition] || product.condition || "";
    byId("demo-condition").textContent = condition;
    byId("demo-condition").hidden = !condition;
    const state = byId("demo-listing-state");
    state.dataset.status = data.sold ? "closed" : "open";
    state.textContent = data.sold ? (product.status === "sold" ? "Đã bán" : "Đã có đơn thử")
      : data.auction?.status === "open" ? "Đang đấu giá" : "Đang mở bán";
    byId("demo-product-owner").hidden = !data.isSeller;
    byId("demo-role").textContent = data.isSeller ? "Góc nhìn người bán" : data.canBuy === false ? "Quản trị viên" : me ? "Góc nhìn người mua" : "Giao dịch mô phỏng";
    byId("demo-tab-checkout").textContent = data.canBuy === false ? "Giao dịch" : "Mua ngay";
    byId("demo-contact-label").textContent = data.isSeller ? "Chat với người mua" : "Chat với người bán";
    byId("demo-product-link").href = "/pages/product-detail.html?id=" + encodeURIComponent(product.id);
    if (galleryProduct !== product.id) byId("demo-offers-card").open = false;
    renderGallery(product);
    const listing = byId("demo-listing-details");
    listing.innerHTML = renderListingInformation(product, condition);
    listing.hidden = false;
  }

  async function updatePage() {
    const id = currentProduct;
    if (!id) {
      if (me) renderWallet((await apiFetch("/demo/dashboard")).data);
      return;
    }
    const seq = ++requestSeq;
    const [view, overview, listing] = await Promise.all([
      apiFetch(endpoint(id) + (me ? "" : "/public")),
      me ? apiFetch("/demo/dashboard") : null,
      apiFetch("/products/" + encodeURIComponent(id))
    ]).catch(error => {
      if (error.status === 404 && seq === requestSeq && id === currentProduct) location.replace("/pages/products.html");
      throw error;
    });
    if (seq !== requestSeq || getToken() !== sessionToken) return;
    const data = view.data;
    tradeView = data;
    if (overview) renderWallet(overview.data);
    renderProduct(listing.data, data);
    renderCheckout(data);
    renderTradePrice(data);
    renderOffers(data);
    renderNegotiation(data);
    renderCommunication(data);
    renderReviews(data);
    byId("demo-product-sections").hidden = false;
    byId("demo-community-card").hidden = !communityOpen;
    if (!activeTab) {
      const requested = location.hash.slice(1) || params.get("view");
      const initialTab = tabs.some(tab => tab.dataset.tab === requested) ? requested : "checkout";
      selectTab(initialTab);
    }
  }

  async function perform(path, body, button, purchasedProductId) {
    if (busy) return;
    if (getToken() !== sessionToken) {
      location.reload();
      return;
    }
    busy = true;
    if (button) button.disabled = true;
    try {
      const result = await apiFetch(path, { method: "POST", body });
      if (purchasedProductId && getToken() === sessionToken) setDemoCartItem(purchasedProductId, false);
      status(result.data.message || "Đã nạp tiền thử.");
      await updatePage();
      if (purchasedProductId === currentProduct && tradeView?.order?.paymentStatus === "pending") {
        history.replaceState(null, "", "#order");
        openOrderDetails();
      }
    } catch (error) {
      status(error.message, "error");
    } finally {
      busy = false;
      if (button?.isConnected) button.disabled = false;
    }
  }

  root.addEventListener("submit", event => {
    const form = event.target;
    if (!form.matches("form[data-demo-form], #demo-top-up")) return;
    event.preventDefault();
    if (!me) {
      location.href = requireLoginLink();
      return;
    }
    const action = form.dataset.demoForm;
    if (action === "buy" && form.dataset.previewOrder === "true") {
      byId("demo-preview-note").hidden = false;
      return;
    }
    const body = Object.fromEntries(new FormData(form));
    if (action === "offer") {
      const field = form.elements.amount;
      const price = offerAmount(field.value);
      const maximum = Number(form.dataset.max);
      field.setCustomValidity(Number.isSafeInteger(price) && price >= 1 && price <= maximum
        ? "" : "Nhập giá từ 1 đ đến " + money(maximum) + ", ví dụ 300.000.");
      if (!field.reportValidity()) return;
      body.amount = price;
      if (form.dataset.replaceOfferId) body.replaceOfferId = Number(form.dataset.replaceOfferId);
    }
    if (action === "buy") {
      body.expectedPrice = Number(form.dataset.checkoutPrice);
      body.voucher = form.dataset.appliedVoucher || "";
    }
    for (const key of ["amount", "minutes", "opening", "stars"]) {
      if (key in body) body[key] = Number(body[key]);
    }
    if (action === "message") body.threadBuyerId = thread;
    const boughtId = action === "buy" ? Number(form.dataset.productId) : undefined;
    perform(action ? endpoint() + "/" + action : "/demo/wallet/top-up", body, event.submitter, boughtId);
  });

  root.addEventListener("input", event => {
    const field = event.target;
    if (!field.matches('[data-demo-form="offer"] [name="amount"]')) return;
    field.setCustomValidity("");
    const price = offerAmount(field.value);
    const valid = Number.isSafeInteger(price) && price > 0 && price <= Number(field.form.dataset.max);
    byId("demo-offer-amount-note").textContent = valid ? "Bạn đang đề xuất " + money(price)
      : "Nhập số tiền bằng đồng, ví dụ 300.000 hoặc 300000.";
  });

  root.addEventListener("click", event => {
    const orderLink = event.target.closest("[data-open-order]");
    if (orderLink && Number(orderLink.dataset.openOrder) === currentProduct &&
        event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
      event.preventDefault();
      history.replaceState(null, "", orderLink.href);
      openOrderDetails();
      return;
    }
    const question = event.target.closest("[data-quick-question]");
    if (question) {
      const field = question.closest("[data-discussion-panel]").querySelector("textarea");
      const separator = field.value.trim() ? "\n" : "";
      field.value = (field.value + separator + question.dataset.quickQuestion).slice(0, field.maxLength);
      field.focus();
      return;
    }
    const thumbnail = event.target.closest("[data-photo]");
    if (thumbnail) {
      showPhoto(Number(thumbnail.dataset.photo));
      return;
    }
    if (event.target.closest("[data-show-offers]")) {
      selectTab("checkout", true);
      const offers = byId("demo-offers-card");
      offers.hidden = false;
      offers.open = true;
      offers.querySelector("summary").focus();
      return;
    }
    const preview = event.target.closest("[data-preview-offer]");
    if (preview) {
      if (!tradeView?.isSeller) return;
      const id = Number(preview.dataset.previewOffer);
      if (!acceptedOffers(tradeView).some(offer => offer.id === id)) return;
      previewOfferId = id;
      renderTradePrice(tradeView);
      for (const button of root.querySelectorAll("[data-preview-offer]")) {
        button.setAttribute("aria-pressed", String(button === preview));
      }
      return;
    }
    const tab = event.target.closest('[role="tab"], [data-open-tab]');
    if (tab) {
      const id = tab.dataset.openTab || tab.dataset.tab;
      selectTab(id, true);
      if (tab.dataset.openTab) tabs.find(item => item.dataset.tab === id)?.focus();
      return;
    }
    const switcher = event.target.closest("[data-discussion]");
    if (switcher) {
      selectDiscussion(switcher.dataset.discussion);
      return;
    }
    const button = event.target.closest("[data-demo-action]");
    if (!button) return;
    const { demoAction, offer, decision } = button.dataset;
    perform(endpoint() + "/" + demoAction, offer ? { offerId: Number(offer), decision } : {}, button);
  });

  root.addEventListener("keydown", event => {
    if (!tabs.includes(event.target)) return;
    const group = tabs.filter(tab => tab.parentElement === event.target.parentElement);
    const index = group.indexOf(event.target);
    const next = {
      ArrowLeft: (index - 1 + group.length) % group.length,
      ArrowRight: (index + 1) % group.length,
      Home: 0,
      End: group.length - 1
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    selectTab(group[next].dataset.tab, true);
    group[next].focus();
  });

  function openOrderDetails() {
    walletMenu.open = false;
    selectTab("checkout");
    const details = byId("demo-order-detail");
    if (!details) {
      status("Không tìm thấy đơn hàng thử cho tin này trong tài khoản hiện tại.", "error");
      return;
    }
    details.scrollIntoView({ block: "start" });
    details.focus({ preventScroll: true });
  }

  window.addEventListener("hashchange", () => {
    if (location.hash === "#order") openOrderDetails();
    else selectTab(location.hash.slice(1));
  });
  document.addEventListener("visibilitychange", refreshListingState);
  window.addEventListener("storage", event => {
    if ((event.key === "token" || event.key === null) && getToken() !== sessionToken) location.reload();
  });

  root.addEventListener("change", event => {
    if (event.target.id !== "demo-thread") return;
    thread = Number(event.target.value);
    const log = byId("demo-private-messages");
    log.replaceChildren();
    delete log.dataset.last;
    delete log.dataset.count;
    updateChatHeading();
    updateChatCount();
    refreshChat();
  });

  productSelect.addEventListener("change", () => {
    currentProduct = Number(productSelect.value);
    thread = undefined;
    previewOfferId = undefined;
    tradeView = null;
    params.set("id", currentProduct);
    history.replaceState(null, "", "?" + params.toString() + (activeTab ? "#" + activeTab : ""));
    byId("demo-sign-in").href = requireLoginLink();
    byId("demo-product-sections").hidden = true;
    byId("demo-listing-details").hidden = true;
    byId("demo-community-card").hidden = true;
    updatePage().then(() => status("")).catch(error => status(error.message, "error"));
  });

  byId("demo-refresh").addEventListener("click", () => {
    if (busy) return;
    updatePage().then(() => status("Đã làm mới dữ liệu.")).catch(error => status(error.message, "error"));
  });

  function syncOrderShortcut() {
    orderShortcut.setAttribute("aria-expanded", String(walletMenu.open && orderHistory.open));
  }

  orderShortcut.addEventListener("click", () => {
    const show = !walletMenu.open || !orderHistory.open;
    walletMenu.open = show;
    orderHistory.open = show;
    syncOrderShortcut();
    if (show) orderHistory.querySelector("summary").focus({ preventScroll: true });
  });
  walletMenu.addEventListener("toggle", syncOrderShortcut);
  orderHistory.addEventListener("toggle", syncOrderShortcut);
  walletMenu.addEventListener("keydown", event => {
    if (event.key !== "Escape" || !walletMenu.open) return;
    event.preventDefault();
    const toggle = orderHistory.open ? orderShortcut : walletMenu.querySelector("summary");
    walletMenu.open = false;
    toggle.focus({ preventScroll: true });
  });

  byId("demo-expand-photo").addEventListener("click", () => {
    const source = gallery[photoIndex];
    if (!source) return;
    const image = byId("demo-zoom-img");
    image.src = source;
    image.alt = byId("demo-product-name").textContent;
    byId("demo-photo-dialog").showModal();
  });

  byId("demo-share").addEventListener("click", async () => {
    const url = new URL("/pages/demo.html", location.origin);
    url.searchParams.set("id", currentProduct);
    try {
      await navigator.clipboard.writeText(url.href);
      status("Đã sao chép link sản phẩm.");
    } catch {
      window.prompt("Sao chép link sản phẩm", url.href);
    }
  });

  function openPrivateChat() {
    selectTab("communication", true);
    selectDiscussion("chat");
    byId("demo-community-card").scrollIntoView({ block: "start" });
    byId("demo-tab-communication").focus({ preventScroll: true });
  }

  byId("demo-contact").addEventListener("click", openPrivateChat);
  byId("demo-swap").addEventListener("click", () => {
    openPrivateChat();
    const field = byId("demo-private-panel").querySelector("textarea[name=content]");
    if (!field) return;
    if (!field.value.trim()) field.value = "Mình muốn đề xuất đổi đồ cũ. Món mình có là ";
    field.focus({ preventScroll: true });
  });

  async function init() {
    config = await loadReuseDemoConfig();
    if (!config) {
      status("Chưa kết nối được với phần giao dịch. Hãy tải lại trang.", "error");
      return;
    }
    if (config.integrated) byId("demo-mode-label").textContent = "Giao dịch REUSE";
    if (sessionToken) {
      try { me = JSON.parse(localStorage.getItem("user")); } catch { me = null; }
    }
    byId("demo-sign-in").href = requireLoginLink();
    byId("demo-content").hidden = false;
    byId("demo-guest").hidden = Boolean(me);
    walletMenu.hidden = !me;
    orderHistory.hidden = !me;
    orderShortcut.hidden = !me;
    const { data } = await apiFetch("/products?limit=50");
    for (const product of data) products.set(product.id, product);
    const wanted = Number(params.get("id"));
    if (Number.isSafeInteger(wanted) && wanted > 0 && !products.has(wanted)) {
      const { data: product } = await apiFetch("/products/" + wanted);
      if (["approved", "sold"].includes(product.status)) {
        products.set(wanted, { ...product, thumbnail: product.images?.[0]?.image_url });
      }
    }
    currentProduct = products.has(wanted) ? wanted : products.keys().next().value;
    for (const product of products.values()) productSelect.add(new Option(product.name, product.id));
    if (!currentProduct) {
      root.querySelector(".demo-layout").hidden = true;
      await updatePage();
      status("Chưa có sản phẩm công khai để thử.");
      return;
    }
    productSelect.value = currentProduct;
    await updatePage();
    status("");
    byId("demo-refresh").hidden = false;
    if (location.hash === "#order") {
      openOrderDetails();
    } else if (activeTab === "reviews" || activeTab === "communication") {
      byId("demo-community-card").scrollIntoView({ block: "start" });
    } else if (activeTab === "checkout" && (location.hash === "#checkout" || params.get("view") === "checkout")) {
      byId("demo-product-sections").scrollIntoView({ block: "start" });
    }
    setInterval(refreshListingState, 4000);
    setInterval(updateAuctionClock, 1000);
  }

  init().catch(error => {
    if (error.status === 404) location.replace("/pages/products.html");
    else status(error.message, "error");
  });
})();
