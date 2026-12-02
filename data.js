// ============================================================
// data.js — live market data engine
// ============================================================

import { CONFIG, SYMBOLS, SIM_SEEDS, TIMEFRAMES } from "./config.js";

const listeners = new Map();

function on(event, fn) {
  if (!listeners.has(event)) listeners.set(event, new Set());
  listeners.get(event).add(fn);
  return () => listeners.get(event)?.delete(fn);
}
function emit(event, payload) {
  const set = listeners.get(event);
  if (set) set.forEach(fn => { try { fn(payload); } catch (e) { console.error(e); } });
}

export class DataEngine {
  constructor() {
    this.on = on;
    this.emit = emit;
    this.state = {};
    this.candles = {};
    this.trades = {};
    this.subscribed = new Set();
    this.simTimers = new Map();
    this.binanceSockets = new Map();
    this.binanceBackoff = new Map();
    this.finnhubSocket = null;
    this.finnhubBackoff = CONFIG.RECONNECT_BASE_MS;
    this.finnhubWanted = new Set();
    this.timeframe = CONFIG.DEFAULT_TIMEFRAME;
    this.visibilityHooked = false;
  }

  subscribe(symbol) {
    if (this.subscribed.has(symbol)) return;
    if (!SYMBOLS[symbol]) return;
    this.subscribed.add(symbol);
    this.initState(symbol);
    this.connectFeed(symbol);
  }

  initState(symbol) {
    if (this.state[symbol]) return;
    this.state[symbol] = {
      price: null, prevPrice: null, open24h: null,
      changePct: 0, feed: "pending", status: "connecting", candle: null,
    };
    this.trades[symbol] = [];
  }

  connectFeed(symbol) {
    const meta = SYMBOLS[symbol];
    if (!meta) return;
    if (meta.feed === "binance") {
      this.loadBinanceCandles(symbol).then(ok => {
        if (ok) this.connectBinanceKline(symbol);
        else this.startSimulator(symbol);
      });
      this.connectBinanceTrades(symbol);
    } else if (meta.feed === "finnhub") {
      if (CONFIG.FINNHUB_KEY) {
        this.loadFinnhubQuote(symbol).then(ok => {
          if (ok) this.enqueueFinnhub(symbol);
          else this.startSimulator(symbol);
        });
        this.ensureFinnhubSocket();
      } else {
        this.startSimulator(symbol);
      }
    } else {
      this.startSimulator(symbol);
    }
  }

  // ---------- Binance ----------
  async loadBinanceCandles(symbol) {
    const tf = TIMEFRAMES.find(t => t.id === this.timeframe) || TIMEFRAMES[2];
    try {
      const url = `${CONFIG.BINANCE_REST}/klines?symbol=${symbol}&interval=${tf.binance}&limit=${CONFIG.MAX_CANDLES}`;
      const res = await fetch(url);
      if (!res.ok) throw new Error("rest " + res.status);
      const data = await res.json();
      const candles = data.map(k => ({
        time: Math.floor(k[0] / 1000),
        open: +k[1], high: +k[2], low: +k[3], close: +k[4], volume: +k[5],
      }));
      this.candles[symbol] = candles;
      const last = candles[candles.length - 1];
      if (last) {
        const st = this.state[symbol];
        st.price = last.close; st.prevPrice = last.close;
        st.open24h = candles[0].open;
        st.changePct = ((last.close - candles[0].open) / candles[0].open) * 100;
        st.feed = "live"; st.status = "live";
      }
      emit("candles", { symbol, candles });
      emit("price", this.packPrice(symbol));
      emit("feedStatus", { symbol, feed: "live", status: "live" });
      return true;
    } catch (e) { console.warn("[binance]", symbol, e.message); return false; }
  }

  connectBinanceKline(symbol) {
    const tf = TIMEFRAMES.find(t => t.id === this.timeframe) || TIMEFRAMES[2];
    this.openBinanceSocket(symbol, `${symbol.toLowerCase()}@kline_${tf.binance}`, "kline");
  }
  connectBinanceTrades(symbol) {
    this.openBinanceSocket(symbol, `${symbol.toLowerCase()}@trade`, "trade");
  }

  openBinanceSocket(symbol, stream, kind) {
    const key = `${symbol}:${kind}`;
    if (this.binanceSockets.has(key)) return;
    try {
      const ws = new WebSocket(`${CONFIG.BINANCE_WS}/${stream}`);
      this.binanceSockets.set(key, ws);
      ws.onopen = () => {
        this.binanceBackoff.set(key, CONFIG.RECONNECT_BASE_MS);
        this.updateStatus(symbol, "live");
      };
      ws.onmessage = ev => {
        try {
          const msg = JSON.parse(ev.data);
          if (kind === "kline" && msg.k) {
            const k = msg.k;
            const candle = {
              time: Math.floor(k.t / 1000),
              open: +k.o, high: +k.h, low: +k.l, close: +k.c, volume: +k.v,
            };
            const arr = this.candles[symbol] = this.candles[symbol] || [];
            const idx = arr.findIndex(c => c.time === candle.time);
            if (idx >= 0) arr[idx] = candle; else arr.push(candle);
            if (arr.length > CONFIG.MAX_CANDLES) arr.shift();
            this.state[symbol].candle = candle;
            emit("candleUpdate", { symbol, candle, candles: arr });
            const open = arr[0]?.open;
            if (open) this.state[symbol].changePct = ((candle.close - open) / open) * 100;
            this.applyPrice(symbol, candle.close, +k.v, Date.now(), true);
          } else if (kind === "trade" && msg.p !== undefined) {
            this.pushTrade(symbol, {
              price: +msg.p, size: +msg.q,
              side: msg.m ? "sell" : "buy", time: msg.T,
            });
          }
        } catch {}
      };
      ws.onclose = () => {
        this.binanceSockets.delete(key);
        this.scheduleBinanceReconnect(symbol, stream, kind);
      };
      ws.onerror = () => { try { ws.close(); } catch {} };
    } catch { this.scheduleBinanceReconnect(symbol, stream, kind); }
  }

  scheduleBinanceReconnect(symbol, stream, kind) {
    const key = `${symbol}:${kind}`;
    const delay = this.binanceBackoff.get(key) || CONFIG.RECONNECT_BASE_MS;
    this.binanceBackoff.set(key, Math.min(delay * 1.8, CONFIG.RECONNECT_MAX_MS));
    this.updateStatus(symbol, "reconnecting");
    setTimeout(() => {
      if (this.subscribed.has(symbol)) this.openBinanceSocket(symbol, stream, kind);
    }, delay);
  }

  // ---------- Finnhub ----------
  ensureFinnhubSocket() {
    if (this.finnhubSocket && this.finnhubSocket.readyState <= 1) return;
    try {
      const ws = new WebSocket(`${CONFIG.FINNHUB_WS}?token=${CONFIG.FINNHUB_KEY}`);
      this.finnhubSocket = ws;
      ws.onopen = () => {
        this.finnhubBackoff = CONFIG.RECONNECT_BASE_MS;
        this.finnhubWanted.forEach(s => this.finnhubSubscribe(s));
        this.finnhubWanted.forEach(s => this.updateStatus(s, "live"));
      };
      ws.onmessage = ev => {
        try {
          const msg = JSON.parse(ev.data);
          if (msg.type === "trade" && msg.data) {
            msg.data.forEach(t => {
              if (SYMBOLS[t.s]) this.applyPrice(t.s, t.p, t.v, t.t, false);
            });
          }
        } catch {}
      };
      ws.onclose = () => {
        this.finnhubSocket = null;
        this.finnhubWanted.forEach(s => this.updateStatus(s, "reconnecting"));
        const delay = this.finnhubBackoff;
        this.finnhubBackoff = Math.min(delay * 1.8, CONFIG.RECONNECT_MAX_MS);
        setTimeout(() => { if (this.finnhubWanted.size) this.ensureFinnhubSocket(); }, delay);
      };
      ws.onerror = () => { try { ws.close(); } catch {} };
    } catch { this.finnhubWanted.forEach(s => this.startSimulator(s)); }
  }
  enqueueFinnhub(symbol) { this.finnhubWanted.add(symbol); this.finnhubSubscribe(symbol); }
  finnhubSubscribe(symbol) {
    if (!this.finnhubSocket || this.finnhubSocket.readyState !== 1) return;
    try { this.finnhubSocket.send(JSON.stringify({ type: "subscribe", symbol })); } catch {}
  }

  async loadFinnhubQuote(symbol) {
    if (!CONFIG.FINNHUB_KEY) return false;
    try {
      const res = await fetch(`${CONFIG.FINNHUB_REST}/quote?symbol=${symbol}&token=${CONFIG.FINNHUB_KEY}`);
      if (!res.ok) throw new Error("rest " + res.status);
      const q = await res.json();
      if (!q.c) return false;
      this.seedSimulator(symbol, q.c);
      this.state[symbol].feed = "live"; this.state[symbol].status = "live";
      emit("price", this.packPrice(symbol));
      return true;
    } catch (e) { console.warn("[finnhub]", symbol, e.message); return false; }
  }

  // ---------- Simulator ----------
  seedSimulator(symbol, price) {
    const meta = SYMBOLS[symbol];
    const tf = TIMEFRAMES.find(t => t.id === this.timeframe) || TIMEFRAMES[2];
    const now = Math.floor(Date.now() / 1000);
    const step = tf.seconds;
    const vol = this.volatilityFor(meta, price);
    const candles = [];
    let p = price;
    for (let i = CONFIG.MAX_CANDLES - 1; i >= 0; i--) {
      const t = now - i * step;
      const open = p;
      const change = (Math.random() - 0.5) * vol;
      const close = Math.max(0.0001, open + change);
      const high = Math.max(open, close) + Math.random() * vol * 0.4;
      const low = Math.min(open, close) - Math.random() * vol * 0.4;
      candles.push({ time: t, open, high, low, close, volume: Math.random() * 1000 });
      p = close;
    }
    this.candles[symbol] = candles;
    const st = this.state[symbol];
    st.price = p; st.prevPrice = p;
    st.open24h = candles[0].open;
    st.changePct = ((p - candles[0].open) / candles[0].open) * 100;
    st.feed = "sim"; st.status = "simulated";
    emit("candles", { symbol, candles });
    emit("price", this.packPrice(symbol));
  }

  volatilityFor(meta, price) {
    if (!price) return 0.001;
    if (meta.category === "Crypto") return price * 0.0018;
    if (meta.category === "Metals") return price * 0.0006;
    return price * 0.0003;
  }

  startSimulator(symbol) {
    const meta = SYMBOLS[symbol];
    if (!this.state[symbol]) this.initState(symbol);
    if (this.simTimers.has(symbol)) return;
    const seed = SIM_SEEDS[symbol] || meta.seedPrice || 1;
    if (!this.candles[symbol]) this.seedSimulator(symbol, seed);
    this.state[symbol].feed = "sim"; this.state[symbol].status = "simulated";
    emit("feedStatus", { symbol, feed: "sim", status: "simulated" });
    const timer = setInterval(() => this.simTick(symbol), 900 + Math.random() * 400);
    this.simTimers.set(symbol, timer);
  }

  simTick(symbol) {
    const meta = SYMBOLS[symbol];
    const st = this.state[symbol];
    if (!st || st.price == null) return;
    const vol = this.volatilityFor(meta, st.price) * 0.05;
    const change = (Math.random() - 0.5) * vol * 2;
    const newPrice = Math.max(0.0001, st.price + change);
    this.applyPrice(symbol, newPrice, 1 + Math.random() * 3, Date.now(), false);
  }

  // ---------- Shared ----------
  applyPrice(symbol, price, size, ts, updateCandle) {
    const st = this.state[symbol];
    if (!st) return;
    st.prevPrice = st.price;
    st.price = price;
    const open = this.candles[symbol]?.[0]?.open || st.open24h || price;
    st.changePct = ((price - open) / open) * 100;

    this.pushTrade(symbol, {
      price, size,
      side: price >= st.prevPrice ? "buy" : "sell",
      time: ts || Date.now(),
    });

    if (!updateCandle) {
      const tf = TIMEFRAMES.find(t => t.id === this.timeframe) || TIMEFRAMES[2];
      const arr = this.candles[symbol] = this.candles[symbol] || [];
      const bucket = Math.floor((ts || Date.now()) / 1000 / tf.seconds) * tf.seconds;
      let last = arr[arr.length - 1];
      if (!last || last.time < bucket) {
        last = { time: bucket, open: price, high: price, low: price, close: price, volume: size };
        arr.push(last);
        if (arr.length > CONFIG.MAX_CANDLES) arr.shift();
      } else {
        last.high = Math.max(last.high, price);
        last.low = Math.min(last.low, price);
        last.close = price;
        last.volume = (last.volume || 0) + size;
      }
      st.candle = last;
      emit("candleUpdate", { symbol, candle: last, candles: arr });
    }

    emit("price", this.packPrice(symbol));
  }

  pushTrade(symbol, trade) {
    const arr = this.trades[symbol] = this.trades[symbol] || [];
    arr.unshift(trade);
    if (arr.length > 40) arr.pop();
    emit("trade", { symbol, trade, trades: arr });
  }

  packPrice(symbol) {
    const st = this.state[symbol];
    return { symbol, price: st.price, prevPrice: st.prevPrice, changePct: st.changePct, feed: st.feed, status: st.status };
  }

  updateStatus(symbol, status) {
    const st = this.state[symbol];
    if (!st) return;
    st.status = status;
    if (status === "live" && st.feed !== "sim") st.feed = "live";
    emit("feedStatus", { symbol, feed: st.feed, status });
  }

  async setTimeframe(tf) {
    this.timeframe = tf;
    for (const symbol of this.subscribed) {
      const meta = SYMBOLS[symbol];
      if (!meta) continue;
      if (meta.feed === "binance") {
        const key = `${symbol}:kline`;
        const ws = this.binanceSockets.get(key);
        if (ws) { try { ws.close(); } catch {} this.binanceSockets.delete(key); }
        const ok = await this.loadBinanceCandles(symbol);
        if (ok) this.connectBinanceKline(symbol);
      } else {
        this.seedSimulator(symbol, this.state[symbol].price || SIM_SEEDS[symbol] || 1);
      }
    }
  }

  getDepth(symbol, levels = 8) {
    const meta = SYMBOLS[symbol];
    const st = this.state[symbol];
    if (!meta || !st || st.price == null) return { bids: [], asks: [] };
    const tick = meta.pipSize;
    const spread = this.getSpread(symbol);
    const mid = st.price;
    const bids = [], asks = [];
    for (let i = 0; i < levels; i++) {
      bids.push({ price: mid - spread / 2 - i * tick, size: Math.random() * 5 + 0.2 });
      asks.push({ price: mid + spread / 2 + i * tick, size: Math.random() * 5 + 0.2 });
    }
    return { bids, asks };
  }

  getSpread(symbol) {
    const meta = SYMBOLS[symbol];
    if (meta.category === "Crypto") return Math.pow(10, -meta.precision) * 2;
    return meta.pipSize * CONFIG.DEFAULT_SPREAD_PIPS;
  }

  hookVisibility() {
    if (this.visibilityHooked) return;
    this.visibilityHooked = true;
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") {
        for (const [key, ws] of this.binanceSockets) {
          if (ws.readyState > 1) {
            const [symbol, kind] = key.split(":");
            this.binanceSockets.delete(key);
            if (kind === "kline") this.connectBinanceKline(symbol);
            else if (kind === "trade") this.connectBinanceTrades(symbol);
          }
        }
        if (CONFIG.FINNHUB_KEY && this.finnhubWanted.size) this.ensureFinnhubSocket();
      }
    });
  }

  getSnapshot(symbol) { return this.state[symbol] || null; }
  getCandles(symbol) { return this.candles[symbol] || []; }
  getTrades(symbol) { return this.trades[symbol] || []; }
}