const QUICK_QUESTIONS = ['Phí giao hàng', 'Cách thanh toán', 'Đổi trả', 'Tìm iPhone'];
const SEARCH_PREFIX = /^(?:(?:minh|toi|em|ban|shop) )?(?:(?:muon|can|giup minh) )?(?:tim(?: kiem)?|co ban)(?: |$)/;

function normalizeQuestion(text) {
  return text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd');
}

function readSearchTerm(question, prefix) {
  const skippedWords = prefix ? prefix.trim().split(' ').length : 0;
  const words = question.split(' ').slice(skippedWords);
  const ending = normalizeQuestion(words.join(' ')).match(/ (?:(?:duoc )?khong|o dau)(?: a)?$/);
  if (ending) words.splice(-ending[0].trim().split(' ').length);
  return words.join(' ').slice(0, 100).trim();
}

async function answerQuestion(question, loadConfig, formatPrice) {
  const cleaned = question.replace(/[?!.]+$/, '').trim().replace(/\s+/g, ' ');
  const normalized = normalizeQuestion(cleaned);
  const searchPrefix = normalized.match(SEARCH_PREFIX)?.[0];
  if (!searchPrefix) {
    if (/\b(doi tra|hoan tra|hoan tien|tra hang|bao hanh)\b/.test(normalized)) {
      return {
        text: 'Bạn nên thỏa thuận điều kiện đổi trả với người bán trước khi mua. Nếu món đồ khác mô tả, hãy nhắn người bán trong phần Giao dịch hoặc chọn Báo cáo tin ở trang sản phẩm.',
        link: { href: '/pages/orders.html', label: 'Xem đơn mua' }
      };
    }
    if (/\b(thanh toan|tra tien|chuyen khoan|momo|cod|tien mat|vi thu)\b/.test(normalized)) {
      return {
        text: 'REUSE có thanh toán thử bằng ví, chuyển khoản, MoMo hoặc tiền mặt khi nhận hàng. Chọn phương thức khi đặt mua. Mã QR chỉ dùng để mô phỏng.',
        link: { href: '/pages/cart.html', label: 'Mở giỏ hàng' }
      };
    }
    if (/\b(giao hang|giao tan nha|van chuyen|phi ship|ship|nhan hang)\b/.test(normalized)) {
      const config = await loadConfig();
      const fee = Number.isFinite(config?.homeFee)
        ? `Phí giao tận nhà trong đơn thử là ${formatPrice(config.homeFee)}.`
        : 'Phí giao tận nhà sẽ hiện ở bước đặt mua.';
      return { text: `Bạn có thể nhận trực tiếp hoặc chọn giao tận nhà khi đặt mua. ${fee}` };
    }
    if (/\b(dang ban|dang tin|ban do)\b/.test(normalized)) {
      return {
        text: 'Đăng nhập, mở trang Đăng bán rồi điền thông tin và ảnh sản phẩm. Tin sẽ xuất hiện trên chợ sau khi được duyệt.',
        link: { href: '/pages/sell.html', label: 'Đăng bán' }
      };
    }
    if (/\b(don hang|don mua|theo doi don)\b/.test(normalized)) {
      return { text: 'Bạn có thể xem trạng thái giao hàng và thanh toán trong Đơn mua.', link: { href: '/pages/orders.html', label: 'Xem đơn mua' } };
    }
    if (/^(xin chao|chao(?: ban)?|hello|hi)[!?.,\s]*$/.test(normalized)) {
      return { text: 'Chào bạn! Bạn muốn tìm món gì trên REUSE?' };
    }
  }

  const prefix = searchPrefix || normalized.match(/^(?:(?:shop|ban) )?co /)?.[0];
  const term = readSearchTerm(cleaned, prefix);
  if (normalizeQuestion(term) === 'san pham' || !term) {
    return { text: 'Bạn muốn tìm món gì? Hãy nhập tên, ví dụ: Áo len hoặc iPhone.' };
  }

  const catalog = '/pages/products.html?' + new URLSearchParams({ search: term });
  try {
    const query = new URLSearchParams({ search: term, limit: '3' });
    const response = await fetch('/api/products?' + query, { signal: AbortSignal.timeout(10000) });
    if (!response.ok) throw new Error('Product search failed');
    const { data, pagination } = await response.json();
    if (!Array.isArray(data)) throw new Error('Invalid product search result');
    const products = data.filter(product => Number.isSafeInteger(product.id) && product.id > 0);
    if (!products.length) {
      return {
        text: `Chưa có món nào khớp với “${term}”. Bạn thử tên ngắn hơn hoặc xem các món đang bán nhé.`,
        link: { href: '/pages/products.html', label: 'Khám phá sản phẩm' }
      };
    }
    return {
      text: `Mình tìm được ${pagination?.total || products.length} tin đang bán cho “${term}”.`,
      products,
      link: pagination?.total > products.length ? { href: catalog, label: 'Xem thêm kết quả' } : null
    };
  } catch {
    return {
      text: 'Mình chưa tải được kết quả. Bạn có thể thử lại hoặc tìm trực tiếp ở trang Khám phá.',
      link: { href: catalog, label: 'Mở tìm kiếm' }
    };
  }
}

function createResult(product, formatPrice) {
  const link = document.createElement('a');
  link.className = 'support-chat__result';
  link.href = '/pages/product-detail.html?id=' + product.id;
  if (typeof product.thumbnail === 'string' && product.thumbnail.startsWith('/uploads/products/')) {
    const image = document.createElement('img');
    image.src = product.thumbnail;
    image.alt = '';
    image.addEventListener('error', () => image.remove(), { once: true });
    link.append(image);
  }
  const info = document.createElement('span');
  const name = document.createElement('span');
  name.textContent = product.name;
  const price = document.createElement('strong');
  price.textContent = formatPrice(product.price);
  info.append(name, price);
  link.append(info);
  return link;
}

export function mountSupportChat({ loadConfig, formatPrice }) {
  const widget = document.createElement('div');
  widget.className = 'support-chat';
  widget.innerHTML = `
    <button type="button" class="support-chat__launcher" aria-label="Mở hỗ trợ REUSE"
      aria-expanded="false" aria-controls="support-chat-panel">
      <span class="support-chat__bubble-icon" aria-hidden="true">⋯</span>
      <span>Hỗ trợ</span>
    </button>
    <section class="support-chat__panel" id="support-chat-panel" aria-labelledby="support-chat-title" hidden>
      <header class="support-chat__head">
        <span class="support-chat__mark" aria-hidden="true">♻︎</span>
        <h2 id="support-chat-title">Trợ lý REUSE</h2>
        <button type="button" class="support-chat__close" aria-label="Đóng hỗ trợ REUSE">
          <span aria-hidden="true">×</span>
        </button>
      </header>
      <div class="support-chat__log" role="log" aria-label="Cuộc trò chuyện" aria-live="polite"></div>
      <div class="support-chat__status" role="status"></div>
      <div class="support-chat__quick" role="group" aria-label="Câu hỏi nhanh"></div>
      <form class="support-chat__form">
        <input type="text" maxlength="160" required autocomplete="off"
          aria-label="Nhập câu hỏi" placeholder="Nhập câu hỏi hoặc tên món đồ…">
        <button type="submit" class="support-chat__send" aria-label="Gửi câu hỏi">
          <span aria-hidden="true">↑</span>
        </button>
      </form>
    </section>`;

  const launcher = widget.querySelector('.support-chat__launcher');
  const panel = widget.querySelector('.support-chat__panel');
  const close = widget.querySelector('.support-chat__close');
  const log = widget.querySelector('.support-chat__log');
  const status = widget.querySelector('.support-chat__status');
  const quick = widget.querySelector('.support-chat__quick');
  const form = widget.querySelector('form');
  const input = form.querySelector('input');
  const sendButton = form.querySelector('button');
  let busy = false;

  const quickButtons = QUICK_QUESTIONS.map(question => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = question;
    button.addEventListener('click', () => sendQuestion(question));
    quick.append(button);
    return button;
  });

  function appendMessage(author, { text, link, products }) {
    const message = document.createElement('div');
    message.className = 'support-chat__message support-chat__message--' + author;
    const speaker = document.createElement('span');
    speaker.className = 'visually-hidden';
    speaker.textContent = author === 'visitor' ? 'Bạn: ' : 'Trợ lý REUSE: ';
    const bubble = document.createElement('p');
    bubble.textContent = text;
    message.append(speaker, bubble);
    for (const product of products || []) message.append(createResult(product, formatPrice));
    if (link) {
      const action = document.createElement('a');
      action.className = 'support-chat__action';
      action.href = link.href;
      action.textContent = link.label;
      message.append(action);
    }
    log.append(message);
    log.scrollTop = log.scrollHeight;
  }

  function setOpen(open) {
    panel.hidden = !open;
    launcher.setAttribute('aria-expanded', String(open));
    launcher.setAttribute('aria-label', open ? 'Thu gọn hỗ trợ REUSE' : 'Mở hỗ trợ REUSE');
    (open ? close : launcher).focus({ preventScroll: true });
    if (open) log.scrollTop = log.scrollHeight;
  }

  async function sendQuestion(value) {
    const question = value.trim();
    if (!question || busy) return;
    busy = true;
    sendButton.disabled = true;
    for (const button of quickButtons) button.disabled = true;
    appendMessage('visitor', { text: question });
    status.textContent = 'Đang trả lời…';
    try {
      appendMessage('assistant', await answerQuestion(question, loadConfig, formatPrice));
    } catch {
      appendMessage('assistant', { text: 'Mình chưa trả lời được câu này. Bạn thử lại nhé.' });
    } finally {
      status.textContent = '';
      busy = false;
      sendButton.disabled = false;
      for (const button of quickButtons) button.disabled = false;
    }
  }

  form.addEventListener('submit', event => {
    event.preventDefault();
    if (busy || !input.value.trim()) return;
    const question = input.value;
    input.value = '';
    sendQuestion(question);
    input.focus({ preventScroll: true });
  });
  launcher.addEventListener('click', () => setOpen(panel.hidden));
  close.addEventListener('click', () => setOpen(false));
  widget.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || panel.hidden) return;
    event.preventDefault();
    setOpen(false);
  });

  appendMessage('assistant', { text: 'Chào bạn! Mình có thể tìm món đồ đang bán hoặc trả lời về giao hàng, thanh toán và đổi trả.' });
  document.body.append(widget);
}
