const VOUCHER = "REUSE10";
const HOME_FEE = 30000;
const MAX_PRICE = 9999999999;
const PAYMENT_METHODS = ["wallet", "bank", "momo", "cash"];

function isOnlinePayment(method) {
  return method === "bank" || method === "momo";
}

function fail(status, message) {
  throw Object.assign(new Error(message), { status });
}

function amount(value, max = MAX_PRICE) {
  if (!Number.isSafeInteger(value) || value < 1 || value > max) {
    fail(400, "Số tiền phải là số nguyên dương trong giới hạn cho phép.");
  }
  return value;
}

function text(value, minimum, maximum, name) {
  const content = typeof value === "string" ? value.trim() : "";
  if (content.length < minimum || content.length > maximum) {
    fail(400, name + " cần có từ " + minimum + " đến " + maximum + " ký tự.");
  }
  return content;
}

function createMarket(now = Date.now, state = {}) {
  const products = new Map(state.products);
  const balances = new Map(state.balances);
  let nextId = state.nextId ?? 1;

  function itemFor(product) {
    if (!products.has(product.id)) {
      products.set(product.id, { product, offers: [], messages: [], reviews: [], auction: null, order: null });
    }
    return products.get(product.id);
  }

  function addFunds(userId, change) {
    balances.set(userId, (balances.get(userId) || 0) + change);
  }

  function balance(userId) {
    const total = balances.get(userId) || 0;
    let reserved = 0;
    for (const { auction } of products.values()) {
      if (auction?.status === "open" && auction.leader?.id === userId) reserved += auction.highestBid;
    }
    return { total, reserved, available: total - reserved };
  }

  function recordOrder(item, buyer, price, delivery, address, discount, source, paymentMethod = "wallet") {
    const shipping = delivery === "home" ? HOME_FEE : 0;
    const total = price + shipping - discount;
    if (paymentMethod === "wallet") {
      if (balance(buyer.id).available < total) fail(409, "Ví thử chưa đủ tiền cho giao dịch này.");
      addFunds(buyer.id, -total);
      addFunds(item.product.sellerId, price);
    }
    item.order = {
      id: nextId++, productId: item.product.id, productName: item.product.name,
      sellerId: item.product.sellerId, buyerId: buyer.id, buyerName: buyer.name,
      price, shipping, discount, total, delivery, address, source, paymentMethod,
      paymentStatus: paymentMethod === "wallet" ? "paid" : "pending",
      status: "ordered", createdAt: now()
    };
    for (const offer of item.offers) {
      if (offer.status === "pending" || offer.status === "accepted") {
        offer.status = source === "offer" && offer.buyerId === buyer.id && offer.status === "accepted"
          ? "used" : "closed";
      }
    }
    return item.order;
  }

  function closeAuction(item) {
    const auction = item.auction;
    if (auction?.status !== "open") fail(409, "Phiên đấu giá đã kết thúc.");
    auction.status = "closed";
    if (auction.leader) recordOrder(item, auction.leader, auction.highestBid, "pickup", "", 0, "auction");
  }

  function settleExpired() {
    for (const item of products.values()) {
      if (item.auction?.status === "open" && item.auction.endsAt <= now()) closeAuction(item);
    }
  }

  function dashboard(actor) {
    settleExpired();
    const orders = [...products.values()].map(item => item.order).filter(order =>
      order && (order.buyerId === actor.id || order.sellerId === actor.id)
    ).sort((a, b) => b.id - a.id);
    const received = orders.filter(order => order.status === "received");
    return {
      wallet: balance(actor.id),
      orders,
      impact: {
        items: received.length,
        value: received.reduce((sum, order) => sum + order.price, 0)
      },
      voucherAvailable: true
    };
  }

  function conversation(item, actor, threadBuyerId) {
    if (!Number.isSafeInteger(threadBuyerId) || threadBuyerId < 1 || threadBuyerId === item.product.sellerId) {
      fail(400, "Chọn cuộc trò chuyện hợp lệ.");
    }
    if (actor.id !== item.product.sellerId && actor.id !== threadBuyerId) {
      fail(403, "Bạn chỉ có thể xem cuộc trò chuyện của mình.");
    }
    return item.messages.filter(message => message.threadBuyerId === threadBuyerId);
  }

  function publicInfo(item) {
    return {
      comments: item.messages.filter(message => message.threadBuyerId === null).slice(-40),
      reviews: item.reviews,
      auction: item.auction && {
        status: item.auction.status, opening: item.auction.opening,
        highestBid: item.auction.highestBid, endsAt: item.auction.endsAt,
        bidCount: item.auction.bidCount
      },
      price: Math.round(Number(item.product.price)),
      sold: Boolean(item.order) || item.product.status === "sold"
    };
  }

  function view(product, actor) {
    settleExpired();
    const item = itemFor(product);
    item.product = product;
    if (!canSeeOrder(item.order, actor)) return null;
    const data = publicInfo(item);
    if (!actor) return data;
    const own = product.sellerId === actor.id;
    const order = item.order;
    const threads = new Map();
    if (own) {
      for (const message of item.messages) {
        if (message.threadBuyerId && message.authorId === message.threadBuyerId) {
          threads.set(message.threadBuyerId, message.authorName);
        }
      }
    }
    return {
      ...data,
      isSeller: own,
      canBuy: actor.role !== "admin",
      isLeading: item.auction?.status === "open" && item.auction.leader?.id === actor.id,
      offers: item.offers.filter(offer => own || offer.buyerId === actor.id),
      threads: [...threads].map(([id, name]) => ({ id, name })),
      order: order && (own || order.buyerId === actor.id) ? order : null
    };
  }

  function canSeeOrder(order, actor) {
    return !order || actor?.id === order.sellerId || actor?.id === order.buyerId || actor?.role === "admin";
  }

  function act(product, actor, action, body) {
    if (actor.role === "admin" && ["buy", "bid", "offer"].includes(action)) {
      fail(403, "Tài khoản quản trị viên không được mua sản phẩm.");
    }
    settleExpired();
    const item = itemFor(product);
    item.product = product;
    const isSeller = product.sellerId === actor.id;
    const order = item.order;
    if (!canSeeOrder(order, actor)) fail(404, "Không tìm thấy sản phẩm.");

    if (action === "comment" || action === "message") {
      const threadBuyerId = action === "comment" ? null : Number(body.threadBuyerId);
      if (threadBuyerId !== null) {
        conversation(item, actor, threadBuyerId);
        if (isSeller && !item.messages.some(message => message.threadBuyerId === threadBuyerId)) {
          fail(404, "Chưa có người mua mở cuộc trò chuyện này.");
        }
      }
      item.messages.push({
        id: nextId++, authorId: actor.id, authorName: actor.name, threadBuyerId,
        content: text(body.content, 1, 500, "Nội dung"), createdAt: now()
      });
      return "Đã gửi nội dung.";
    }

    if (action === "ready" || action === "receive" || action === "review" || action === "confirm-payment") {
      if (!order) fail(404, "Chưa có đơn hàng thử cho sản phẩm này.");
      if (action === "ready") {
        if (order.sellerId !== actor.id) fail(403, "Chỉ người bán có thể chuẩn bị đơn.");
        if (order.status !== "ordered") fail(409, "Đơn hàng đã được chuẩn bị.");
        if (isOnlinePayment(order.paymentMethod) && order.paymentStatus !== "paid") {
          fail(409, "Đơn đang chờ người mua xác nhận thanh toán thử.");
        }
        order.status = "ready";
        return "Đã cập nhật tình trạng đơn.";
      }
      if (order.buyerId !== actor.id) fail(403, "Chỉ người mua của đơn có thể thao tác.");
      if (action === "confirm-payment") {
        if (!isOnlinePayment(order.paymentMethod)) fail(409, "Phương thức này không dùng xác nhận thanh toán trực tuyến.");
        order.paymentStatus = "paid";
        return "Đã xác nhận thanh toán thử.";
      }
      if (action === "receive") {
        if (order.status !== "ready") fail(409, "Đơn phải ở trạng thái sẵn sàng nhận.");
        if (order.paymentMethod === "cash") order.paymentStatus = "paid";
        order.status = "received";
        return "Đã xác nhận nhận hàng.";
      }
      if (order.status !== "received") fail(409, "Hãy xác nhận nhận hàng trước khi đánh giá.");
      if (item.reviews.length) fail(409, "Đơn hàng này đã được đánh giá.");
      item.reviews.push({
        stars: amount(body.stars, 5), content: text(body.content, 1, 500, "Đánh giá"),
        authorName: actor.name, createdAt: now()
      });
      return "Đã gửi đánh giá.";
    }

    if (order || product.status === "sold") fail(409, "Tin này đã bán hoặc đã có đơn mua thử.");
    if (action === "open-auction") {
      if (!isSeller) fail(403, "Chỉ người bán có thể mở phiên đấu giá.");
      if (item.auction?.status === "open") fail(409, "Đã có một phiên đang mở.");
      if (![1, 5, 15].includes(body.minutes)) fail(400, "Chọn thời lượng 1, 5 hoặc 15 phút.");
      item.auction = {
        status: "open", opening: amount(body.opening), highestBid: 0, leader: null,
        bidCount: 0, endsAt: now() + body.minutes * 60000
      };
      return "Đã mở phiên đấu giá.";
    }

    if (action === "close-auction") {
      if (!isSeller) fail(403, "Chỉ người bán có thể chốt phiên.");
      closeAuction(item);
      return "Đã chốt phiên đấu giá thử.";
    }

    if (action === "bid") {
      if (isSeller) fail(403, "Người bán không thể đặt giá tin của mình.");
      const auction = item.auction;
      if (auction?.status !== "open") fail(409, "Sản phẩm chưa có phiên đang mở.");
      const bid = amount(body.amount);
      const minimum = auction.highestBid ? auction.highestBid + 1 : auction.opening;
      if (bid < minimum) fail(400, "Giá đặt cần từ " + minimum.toLocaleString("vi-VN") + " đ.");
      const previousBid = auction.leader?.id === actor.id ? auction.highestBid : 0;
      if (balance(actor.id).available + previousBid < bid) fail(409, "Ví thử chưa đủ để đặt giá.");
      auction.highestBid = bid;
      auction.leader = actor;
      auction.bidCount++;
      return "Đã đặt giá và giữ số tiền tương ứng trong ví thử.";
    }

    if (item.auction?.status === "open") fail(409, "Tin đang được đấu giá.");
    if (action === "offer") {
      if (isSeller) fail(403, "Người bán không thể đề xuất giá cho tin của mình.");
      const proposed = amount(body.amount);
      if (proposed >= Math.round(Number(product.price))) fail(400, "Giá đề xuất cần thấp hơn giá niêm yết.");
      const active = item.offers.find(offer => offer.buyerId === actor.id && ["pending", "accepted"].includes(offer.status));
      if (body.replaceOfferId !== undefined) {
        if (!active || active.id !== body.replaceOfferId) fail(409, "Đề xuất đã thay đổi. Hãy làm mới để xem giá hiện tại.");
        active.status = "replaced";
      } else if (active) {
        fail(409, "Bạn đã có một đề xuất đang chờ hoặc đã được chấp nhận.");
      }
      item.offers.push({ id: nextId++, buyerId: actor.id, buyerName: actor.name, amount: proposed, status: "pending" });
      return "Đã gửi đề xuất giá.";
    }

    if (action === "decide-offer") {
      if (!isSeller) fail(403, "Chỉ người bán có thể phản hồi đề xuất.");
      const offer = item.offers.find(entry => entry.id === body.offerId);
      if (!offer || offer.status !== "pending") fail(409, "Đề xuất này đã được xử lý hoặc không tồn tại.");
      if (!["accepted", "rejected"].includes(body.decision)) fail(400, "Phản hồi đề xuất không hợp lệ.");
      offer.status = body.decision;
      return "Đã phản hồi đề xuất giá.";
    }

    if (action === "buy") {
      if (isSeller) fail(403, "Bạn không thể mua tin của chính mình.");
      const paymentMethod = body.paymentMethod === undefined ? "wallet" : body.paymentMethod;
      if (!PAYMENT_METHODS.includes(paymentMethod)) fail(400, "Chọn phương thức thanh toán hợp lệ.");
      const delivery = body.delivery;
      if (delivery !== "home" && delivery !== "pickup") fail(400, "Hãy chọn cách nhận hàng.");
      const address = delivery === "home" ? text(body.address, 5, 200, "Địa chỉ mô phỏng") : "";
      const offer = item.offers.find(entry => entry.buyerId === actor.id && entry.status === "accepted");
      const price = offer?.amount ?? amount(Math.round(Number(product.price)));
      if (body.expectedPrice !== undefined && body.expectedPrice !== price) {
        fail(409, "Giá sản phẩm đã thay đổi. Hãy làm mới và kiểm tra tổng tiền trước khi mua.");
      }
      const code = typeof body.voucher === "string" ? body.voucher.trim().toUpperCase() : "";
      if (code && code !== VOUCHER) fail(400, "Mã giảm giá không hợp lệ.");
      const discount = code ? Math.min(Math.floor(price / 10), 100000) : 0;
      recordOrder(item, actor, price, delivery, address, discount, offer ? "offer" : "buy", paymentMethod);
      return "Đã tạo đơn mua thử.";
    }
    fail(400, "Thao tác thử không hợp lệ.");
  }

  return {
    dashboard, view, act,
    snapshot() {
      return {
        products: [...products].filter(([, item]) => item.order || item.auction || item.offers.length || item.messages.length || item.reviews.length),
        balances: [...balances], nextId
      };
    },
    paymentDetails(product, actor) {
      const order = products.get(product.id)?.order;
      if (!order || order.buyerId !== actor.id) fail(404, "Không tìm thấy thanh toán cho đơn này.");
      if (order.paymentStatus !== "pending" || !isOnlinePayment(order.paymentMethod)) {
        fail(409, "Đơn này không chờ thanh toán bằng mã QR.");
      }
      return { reference: `REUSE-DH${order.id}`, method: order.paymentMethod, total: order.total };
    },
    messages(product, actor, threadBuyerId) {
      const item = itemFor(product);
      if (!canSeeOrder(item.order, actor)) fail(404, "Không tìm thấy sản phẩm.");
      return conversation(item, actor, threadBuyerId).slice(-60);
    },
    topUp(actor, value) {
      settleExpired();
      const credit = amount(value, 50000000);
      if (balance(actor.id).total + credit > 100000000) fail(409, "Ví thử đã đạt giới hạn nạp.");
      addFunds(actor.id, credit);
      return balance(actor.id);
    }
  };
}

module.exports = { createMarket, HOME_FEE, VOUCHER, PAYMENT_METHODS };
