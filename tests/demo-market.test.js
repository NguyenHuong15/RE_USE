const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createMarket } = require("../server/demo/market");

const seller = { id: 1, name: "Seller" };
const buyer = { id: 2, name: "Buyer" };
const secondBuyer = { id: 3, name: "Second buyer" };
const product = { id: 10, sellerId: seller.id, name: "Sample", price: 250000, status: "approved" };

test("a demo auction releases the previous bid and charges the winner only once after expiry", () => {
  let time = 0;
  const market = createMarket(() => time);
  market.topUp(buyer, 500000);
  market.topUp(secondBuyer, 500000);
  market.act(product, seller, "open-auction", { opening: 100000, minutes: 1 });
  market.act(product, buyer, "bid", { amount: 100000 });
  assert.equal(market.dashboard(buyer).wallet.available, 400000);
  market.act(product, secondBuyer, "bid", { amount: 110000 });
  assert.equal(market.dashboard(buyer).wallet.available, 500000);
  assert.equal(market.dashboard(secondBuyer).wallet.reserved, 110000);

  time = 60000;
  const order = market.view(product, secondBuyer).order;
  assert.equal(order.delivery, "pickup");
  assert.equal(order.total, 110000);
  assert.equal(market.view(product, buyer), null);
  assert.deepEqual(market.dashboard(secondBuyer).wallet, { total: 390000, reserved: 0, available: 390000 });
  assert.equal(market.dashboard(seller).wallet.total, 110000);
  assert.throws(() => market.act(product, seller, "close-auction", {}), { status: 409 });
});

test("demo purchase uses an accepted offer, validates wallet funds, and keeps private messages and delivery private", () => {
  const market = createMarket();
  market.act(product, buyer, "message", { threadBuyerId: buyer.id, content: "Private message" });
  assert.throws(() => market.messages(product, secondBuyer, buyer.id), { status: 403 });
  assert.equal(market.view(product, null).comments.length, 0);
  assert.equal(market.view(product, seller).threads[0].id, buyer.id);

  market.act(product, buyer, "offer", { amount: 200000 });
  const offer = market.view(product, seller).offers[0];
  market.act(product, seller, "decide-offer", { offerId: offer.id, decision: "accepted" });
  const checkout = { delivery: "home", address: "Sample address", voucher: "REUSE10" };
  assert.throws(() => market.act(product, buyer, "buy", checkout), { status: 409 });
  assert.equal(market.dashboard(buyer).voucherAvailable, true);
  market.topUp(buyer, 500000);
  market.act(product, buyer, "buy", checkout);
  const { order } = market.view(product, buyer);
  assert.equal(order.total, 210000);
  assert.equal(order.paymentMethod, "wallet");
  assert.equal(order.paymentStatus, "paid");
  assert.equal(order.address, checkout.address);
  assert.equal(market.view(product, secondBuyer), null);
  assert.equal(market.dashboard(buyer).voucherAvailable, true);
  assert.equal(market.dashboard(seller).wallet.total, 200000);
  assert.throws(() => market.act(product, buyer, "review", { stars: 5, content: "Good" }), { status: 409 });
  market.act(product, seller, "ready", {});
  market.act(product, buyer, "receive", {});
  market.act(product, buyer, "review", { stars: 5, content: "Good" });
  assert.equal(market.view(product, null), null);
  assert.equal(market.view(product, seller).reviews[0].stars, 5);
  assert.deepEqual(market.dashboard(buyer).impact, { items: 1, value: 200000 });
});

test("REUSE10 works on each order, including for accounts that used it before", () => {
  const market = createMarket();
  const checkout = { delivery: "pickup", paymentMethod: "cash", voucher: "reuse10" };
  market.act(product, buyer, "buy", checkout);
  const firstOrder = market.view(product, buyer).order;
  assert.equal(firstOrder.discount, 25000);

  const resumed = createMarket(Date.now, { ...market.snapshot(), vouchersUsed: [buyer.id] });
  const nextProduct = { ...product, id: 11, price: 1500000 };
  assert.equal(resumed.dashboard(buyer).voucherAvailable, true);
  resumed.act(nextProduct, buyer, "buy", checkout);
  const secondOrder = resumed.view(nextProduct, buyer).order;
  assert.equal(secondOrder.discount, 100000);
  assert.equal(secondOrder.total, 1400000);
  assert.deepEqual(resumed.view(product, buyer).order, firstOrder);
  assert.throws(() => resumed.act(nextProduct, buyer, "buy", checkout), { status: 409 });
});

for (const method of ["bank", "momo"]) {
  test(`demo ${method} payment uses the final total and waits for the buyer's confirmation`, () => {
    const market = createMarket();
    const checkout = { delivery: "home", address: "Sample address", voucher: "REUSE10" };
    market.act(product, buyer, "offer", { amount: 200000 });
    const [offer] = market.view(product, seller).offers;
    market.act(product, seller, "decide-offer", { offerId: offer.id, decision: "accepted" });
    assert.throws(() => market.act(product, buyer, "buy", { ...checkout, paymentMethod: "card" }), { status: 400 });
    assert.equal(market.dashboard(buyer).voucherAvailable, true);
    market.act(product, buyer, "buy", { ...checkout, paymentMethod: method, expectedPrice: 200000 });
    const { order } = market.view(product, buyer);
    assert.equal(order.paymentMethod, method);
    assert.equal(order.paymentStatus, "pending");
    assert.equal(order.total, 210000);
    assert.deepEqual(market.paymentDetails(product, buyer), { reference: `REUSE-DH${order.id}`, total: 210000, method });
    assert.throws(() => market.paymentDetails(product, secondBuyer), { status: 404 });
    assert.throws(() => market.act(product, secondBuyer, "confirm-payment", {}), { status: 404 });
    assert.throws(() => market.act(product, seller, "ready", {}), { status: 409 });
    market.act(product, buyer, "confirm-payment", {});
    market.act(product, buyer, "confirm-payment", {});
    assert.equal(market.view(product, seller).order.paymentStatus, "paid");
    assert.throws(() => market.paymentDetails(product, buyer), { status: 409 });
    assert.equal(market.dashboard(buyer).wallet.total, 0);
    assert.equal(market.dashboard(seller).wallet.total, 0);
    market.act(product, seller, "ready", {});
    market.act(product, buyer, "receive", {});
    assert.equal(market.dashboard(buyer).orders[0].status, "received");
  });
}

test("cash stays unpaid until receipt and never changes demo wallet balances", () => {
  const market = createMarket();
  market.topUp(buyer, 300000);
  market.act(product, buyer, "buy", { delivery: "pickup", paymentMethod: "cash" });
  assert.equal(market.view(product, buyer).order.paymentStatus, "pending");
  assert.throws(() => market.paymentDetails(product, buyer), { status: 409 });
  assert.throws(() => market.act(product, buyer, "confirm-payment", {}), { status: 409 });
  market.act(product, seller, "ready", {});
  assert.equal(market.dashboard(buyer).orders[0].paymentStatus, "pending");
  market.act(product, buyer, "receive", {});
  assert.equal(market.dashboard(buyer).orders[0].paymentStatus, "paid");
  assert.equal(market.dashboard(buyer).wallet.total, 300000);
  assert.equal(market.dashboard(seller).wallet.total, 0);
});

test("a buyer can replace an incorrect accepted price and pay only the newly approved price", () => {
  const market = createMarket();
  const listing = { ...product, price: 400000 };
  market.topUp(buyer, 500000);
  market.act(listing, buyer, "offer", { amount: 300 });
  const [oldOffer] = market.view(listing, buyer).offers;
  market.act(listing, seller, "decide-offer", { offerId: oldOffer.id, decision: "accepted" });

  const correction = { amount: 300000, replaceOfferId: oldOffer.id };
  assert.throws(() => market.act(listing, secondBuyer, "offer", correction), { status: 409 });
  assert.throws(() => market.act(listing, buyer, "offer", { ...correction, amount: 500000 }), { status: 400 });
  assert.equal(market.view(listing, buyer).offers[0].status, "accepted");
  market.act(listing, buyer, "offer", correction);
  const [previous, replacement] = market.view(listing, buyer).offers;
  assert.equal(previous.status, "replaced");
  assert.equal(replacement.status, "pending");
  assert.throws(() => market.act(listing, buyer, "offer", correction), { status: 409 });
  const checkout = { delivery: "home", address: "Sample address" };
  assert.throws(() => market.act(listing, buyer, "buy", { ...checkout, expectedPrice: 300 }), { status: 409 });
  assert.equal(market.dashboard(buyer).wallet.available, 500000);

  market.act(listing, seller, "decide-offer", { offerId: replacement.id, decision: "accepted" });
  market.act(listing, buyer, "buy", { ...checkout, expectedPrice: 300000 });
  const { order } = market.view(listing, buyer);
  assert.equal(order.price, 300000);
  assert.equal(order.total, 330000);
  assert.equal(market.dashboard(buyer).wallet.available, 170000);
});
