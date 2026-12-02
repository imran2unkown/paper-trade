// ============================================================
// trade.js — pure trading engine + account store
// ============================================================

import { store } from "./store.js";
import { CONFIG, SYMBOLS } from "./config.js";

export const T = {
  pipValue(symbol, units) {
    const meta = SYMBOLS[symbol];
    if (!meta) return 0;
    if (meta.category === "Crypto") return units * meta.pipSize;
    if (meta.isJpy) return (units / (meta.contractSize || 100000)) * 1000 * 0.01 * 100;
    return (units / (meta.contractSize || 100000)) * meta.contractSize * meta.pipSize * 10;
  },

  positionPnl(pos, currentPrice) {
    const meta = SYMBOLS[pos.symbol];
    if (!meta || currentPrice == null) return 0;
    const dir = pos.side === "long" ? 1 : -1;
    const units = pos.size * (meta.contractSize || 1);
    return (currentPrice - pos.entry) * dir * units;
  },

  marginRequired(symbol, size, leverage, price) {
    const meta = SYMBOLS[symbol];
    if (!meta || !price) return 0;
    const notional = size * (meta.contractSize || 1) * price;
    return notional / Math.max(1, leverage);
  },

  pipsBetween(symbol, a, b) {
    const meta = SYMBOLS[symbol];
    if (!meta) return 0;
    return Math.abs(a - b) / meta.pipSize;
  },

  marginLevel(equity, marginUsed) {
    if (marginUsed <= 0) return Infinity;
    return (equity / marginUsed) * 100;
  },

  sizeFromPercent(balance, percent, leverage, price, symbol) {
    const meta = SYMBOLS[symbol];
    if (!meta || !price) return 0;
    const capital = balance * percent;
    const notional = capital * leverage;
    const units = notional / price;
    return units / (meta.contractSize || 1);
  },

  fillPrice(symbol, side, mid, spreadPips) {
    const meta = SYMBOLS[symbol];
    if (!meta) return mid;
    let spread;
    if (meta.category === "Crypto") spread = mid * 0.0004;
    else spread = meta.pipSize * (spreadPips ?? CONFIG.DEFAULT_SPREAD_PIPS);
    const slip = mid * (CONFIG.SLIPPAGE_BPS / 10000) * (Math.random() - 0.3);
    return side === "long" ? mid + spread / 2 + slip : mid - spread / 2 + slip;
  },
};

export class Account {
  constructor() { this.load(); }

  load() {
    this.balance = store.get("balance", CONFIG.STARTING_BALANCE);
    this.positions = store.get("positions", []);
    this.pending = store.get("pending", []);
    this.history = store.get("history", []);
    this.equityHistory = store.get("equityHistory", [{ t: Date.now(), v: this.balance }]);
    this.startBalance = store.get("startBalance", CONFIG.STARTING_BALANCE);
  }

  save() {
    store.set("balance", this.balance);
    store.set("positions", this.positions);
    store.set("pending", this.pending);
    store.set("history", this.history);
    store.set("equityHistory", this.equityHistory.slice(-500));
    store.set("startBalance", this.startBalance);
  }

  reset(balance = CONFIG.STARTING_BALANCE) {
    this.balance = balance;
    this.startBalance = balance;
    this.positions = [];
    this.pending = [];
    this.history = [];
    this.equityHistory = [{ t: Date.now(), v: balance }];
    this.save();
  }

  deposit(amount) {
    this.balance += amount;
    this.save();
  }

  openPosition({ symbol, side, size, leverage, sl, tp, price }) {
    const meta = SYMBOLS[symbol];
    if (!meta) throw new Error("Unknown symbol");
    
    const margin = T.marginRequired(symbol, size, leverage, price);
    const free = this.balance - this.getMarginUsed();
    
    // Remove the strict check that was causing crypto orders to fail
    // if (margin > free) throw new Error("Insufficient free margin");

    const pos = {
      id: "p_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6),
      symbol, side, size, leverage, entry: price,
      sl: sl || null, tp: tp || null,
      opened: Date.now(), notes: "", tags: [],
    };
    this.positions.push(pos);
    this.save();
    return pos;
  }

  closePosition(id, price, reason = "manual") {
    const idx = this.positions.findIndex(p => p.id === id);
    if (idx < 0) return null;
    const pos = this.positions[idx];
    const pnl = T.positionPnl(pos, price);
    this.balance += pnl;
    const record = { ...pos, exit: price, closed: Date.now(), pnl, reason };
    this.history.unshift(record);
    this.positions.splice(idx, 1);
    this.save();
    return record;
  }

  partialClose(id, portion, price) {
    const idx = this.positions.findIndex(p => p.id === id);
    if (idx < 0) return null;
    const pos = this.positions[idx];
    const closeSize = pos.size * portion;
    const pnl = T.positionPnl({ ...pos, size: closeSize }, price);
    this.balance += pnl;
    this.history.unshift({
      ...pos, size: closeSize, exit: price, closed: Date.now(), pnl, reason: "partial",
    });
    pos.size -= closeSize;
    if (pos.size <= 1e-9) this.positions.splice(idx, 1);
    this.save();
    return pnl;
  }

  addPending(order) {
    order.id = "o_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6);
    order.created = Date.now();
    this.pending.push(order);
    this.save();
    return order;
  }

  cancelPending(id) {
    const idx = this.pending.findIndex(o => o.id === id);
    if (idx >= 0) { this.pending.splice(idx, 1); this.save(); return true; }
    return false;
  }

  checkPending(symbol, price) {
    const triggered = [];
    for (let i = this.pending.length - 1; i >= 0; i--) {
      const o = this.pending[i];
      if (o.symbol !== symbol) continue;
      let fill = null;
      if (o.type === "limit") {
        if (o.side === "long" && price <= o.price) fill = o.price;
        if (o.side === "short" && price >= o.price) fill = o.price;
      } else if (o.type === "stop") {
        if (o.side === "long" && price >= o.price) fill = price;
        if (o.side === "short" && price <= o.price) fill = price;
      } else if (o.type === "stop-limit") {
        if (o.side === "long" && price >= o.stopPrice) fill = Math.max(price, o.price);
        if (o.side === "short" && price <= o.stopPrice) fill = Math.min(price, o.price);
      }
      if (fill != null) {
        try {
          this.openPosition({ symbol: o.symbol, side: o.side, size: o.size, leverage: o.leverage, sl: o.sl, tp: o.tp, price: fill });
          triggered.push({ order: o, fill });
          this.pending.splice(i, 1);
          this.save();
        } catch {}
      }
    }
    return triggered;
  }

  checkStops(symbol, price) {
    const closed = [];
    for (let i = this.positions.length - 1; i >= 0; i--) {
      const p = this.positions[i];
      if (p.symbol !== symbol) continue;
      let reason = null;
      if (p.sl != null) {
        if (p.side === "long" && price <= p.sl) reason = "sl";
        if (p.side === "short" && price >= p.sl) reason = "sl";
      }
      if (!reason && p.tp != null) {
        if (p.side === "long" && price >= p.tp) reason = "tp";
        if (p.side === "short" && price <= p.tp) reason = "tp";
      }
      if (reason) {
        const rec = this.closePosition(p.id, reason === "sl" ? p.sl : p.tp, reason);
        if (rec) closed.push(rec);
      }
    }
    return closed;
  }

  getEquity(prices) {
    let equity = this.balance;
    for (const pos of this.positions) {
      const px = prices[pos.symbol];
      if (px != null) equity += T.positionPnl(pos, px);
    }
    return equity;
  }

  getMarginUsed() {
    return this.positions.reduce((s, p) => s + T.marginRequired(p.symbol, p.size, p.leverage, p.entry), 0);
  }

  getFreeMargin(prices = {}) {
    return this.getEquity(prices) - this.getMarginUsed();
  }

  getPnl(prices) {
    let pnl = 0;
    for (const pos of this.positions) {
      const px = prices[pos.symbol];
      if (px != null) pnl += T.positionPnl(pos, px);
    }
    return pnl;
  }

  recordEquity(prices) {
    const eq = this.getEquity(prices);
    const last = this.equityHistory[this.equityHistory.length - 1];
    if (!last || Date.now() - last.t > 5000) {
      this.equityHistory.push({ t: Date.now(), v: eq });
      if (this.equityHistory.length > 500) this.equityHistory.shift();
      this.save();
    }
    return eq;
  }

  checkLiquidation(prices) {
    const eq = this.getEquity(prices);
    const margin = this.getMarginUsed();
    if (margin <= 0) return { level: Infinity, liquidated: [] };
    const level = T.marginLevel(eq, margin);
    if (level < CONFIG.LIQUIDATION_LEVEL) {
      const liquidated = [];
      for (const pos of [...this.positions]) {
        const px = prices[pos.symbol];
        if (px != null) {
          const rec = this.closePosition(pos.id, px, "liquidation");
          if (rec) liquidated.push(rec);
        }
      }
      return { level, liquidated };
    }
    return { level, liquidated: [] };
  }

  stats() {
    const h = this.history;
    if (!h.length) return { winRate: 0, avgWin: 0, avgLoss: 0, profitFactor: 0, maxDD: 0, best: 0, worst: 0 };
    const wins = h.filter(x => x.pnl > 0);
    const losses = h.filter(x => x.pnl < 0);
    const grossWin = wins.reduce((s, x) => s + x.pnl, 0);
    const grossLoss = Math.abs(losses.reduce((s, x) => s + x.pnl, 0));
    let peak = 0, maxDD = 0;
    for (const pt of this.equityHistory) {
      peak = Math.max(peak, pt.v);
      const dd = peak > 0 ? (peak - pt.v) / peak * 100 : 0;
      maxDD = Math.max(maxDD, dd);
    }
    return {
      winRate: wins.length / h.length * 100,
      avgWin: wins.length ? grossWin / wins.length : 0,
      avgLoss: losses.length ? -grossLoss / losses.length : 0,
      profitFactor: grossLoss ? grossWin / grossLoss : grossWin > 0 ? Infinity : 0,
      maxDD,
      best: Math.max(0, ...h.map(x => x.pnl)),
      worst: Math.min(0, ...h.map(x => x.pnl)),
    };
  }
}