const { createMarket } = require("./market");

function createMarketStore(pool, { isolated = false } = {}) {
  function buyersFromSnapshot(state) {
    return new Map((state.products || []).filter(([, item]) => item.order)
      .map(([id, item]) => [id, item.order.buyerId]));
  }
  if (isolated) {
    const market = createMarket();
    return {
      withMarket: operation => operation(market, pool),
      purchaseBuyers: () => buyersFromSnapshot(market.snapshot())
    };
  }

  let initialization;

  async function initialize() {
    await pool.query(`CREATE TABLE IF NOT EXISTS marketplace_trade_state (
      id INT PRIMARY KEY,
      snapshot LONGTEXT NOT NULL
    ) ENGINE=InnoDB`);
    try {
      await pool.query(`INSERT INTO marketplace_trade_state (id, snapshot)
        SELECT 1, ? WHERE NOT EXISTS (SELECT 1 FROM marketplace_trade_state WHERE id = 1)`, ["{}"]);
    } catch (error) {
      if (error.code !== "ER_DUP_ENTRY") throw error;
    }
  }

  async function discardUnavailableAuctions(state, connection, now) {
    const expired = (state.products || []).filter(([, item]) =>
      item.auction?.status === "open" && item.auction.endsAt <= now
    );
    if (!expired.length) return;
    const ids = expired.map(([id]) => id);
    const [rows] = await connection.query(
      `SELECT id FROM products WHERE status = 'approved' AND id IN (${ids.map(() => "?").join(", ")}) FOR UPDATE`, ids
    );
    const available = new Set(rows.map(row => row.id));
    for (const [id, item] of expired) {
      if (!available.has(id)) item.auction.status = "closed";
    }
  }

  // Một lượt đặt giá cũ có thể tự tạo đơn khi người bán chốt hoặc khi hết giờ.
  async function releaseAdminBids(state, connection) {
    const auctions = (state.products || []).map(([, item]) => item.auction)
      .filter(auction => auction?.status === "open" && auction.leader);
    if (!auctions.length) return;
    const ids = [...new Set(auctions.map(auction => auction.leader.id))];
    const [rows] = await connection.query(
      `SELECT id FROM users WHERE role = 'admin' AND id IN (${ids.map(() => "?").join(", ")})`, ids
    );
    const admins = new Set(rows.map(row => row.id));
    for (const auction of auctions) {
      if (admins.has(auction.leader.id)) {
        auction.leader = null;
        auction.highestBid = 0;
      }
    }
  }

  async function ensureInitialized() {
    initialization ??= initialize().catch(error => {
      initialization = undefined;
      throw error;
    });
    return initialization;
  }

  async function withMarket(operation) {
    await ensureInitialized();
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      const [[row]] = await connection.query("SELECT snapshot FROM marketplace_trade_state WHERE id = 1 FOR UPDATE");
      const state = JSON.parse(row.snapshot);
      const previous = JSON.stringify(state);
      const now = Date.now();
      await releaseAdminBids(state, connection);
      await discardUnavailableAuctions(state, connection, now);
      const market = createMarket(() => now, state);
      const result = await operation(market, connection);
      const snapshot = JSON.stringify(market.snapshot());
      if (snapshot !== previous) {
        await connection.query("UPDATE marketplace_trade_state SET snapshot = ? WHERE id = 1", [snapshot]);
      }
      await connection.commit();
      return result;
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }

  return {
    withMarket,
    async purchaseBuyers() {
      await ensureInitialized();
      const [[row]] = await pool.query("SELECT snapshot FROM marketplace_trade_state WHERE id = 1");
      return buyersFromSnapshot(JSON.parse(row.snapshot));
    }
  };
}

module.exports = createMarketStore(require("../config/database"), { isolated: process.env.REUSE_DEMO === "1" });
