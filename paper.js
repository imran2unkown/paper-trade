// ============================================================
// paper.js — standalone paper trading terminal
// ============================================================

import { CONFIG, SYMBOLS, TIMEFRAMES } from "./config.js";
import { store } from "./store.js";
import { DataEngine } from "./data.js";
import { Account, T } from "./trade.js";
import { TerminalChart } from "./chart.js";
import { mountChrome, updateTopbar, toast, applyTheme, fmt } from "./nav.js";

console.log("Paper.js loaded.");

applyTheme();
mountChrome("paper");

const engine = new DataEngine();
engine.hookVisibility();
const account = new Account();

const params = new URLSearchParams(location.search);
let symbol = params.get("sym") || store.get("lastSymbol", "BTCUSDT");
if (!SYMBOLS[symbol]) symbol = "BTCUSDT";
store.set("lastSymbol", symbol);

let chart = null;
let lastPrices = {};
let chartType = store.get("chartType", CONFIG.DEFAULT_CHART_TYPE);
let timeframe = store.get("timeframe", CONFIG.DEFAULT_TIMEFRAME);
let ticketSide = "long";
let ticketTab = "market";

// ---------- Chart ----------
function initChart() {
  chart = new TerminalChart({
    el: document.getElementById("mainChart"),
    rsiEl: document.getElementById("rsiPane"),
    macdEl: document.getElementById("macdPane"),
    onCrosshair: (d) => {
      const tt = document.getElementById("ohlcTooltip");
      if (!d) { tt.classList.add("hidden"); return; }
      tt.classList.remove("hidden");
      const p = SYMBOLS[symbol].precision;
      tt.innerHTML = d.open != null
        ? `<span>O <b>${d.open.toFixed(p)}</b></span><span>H <b>${d.high.toFixed(p)}</b></span><span>L <b>${d.low.toFixed(p)}</b></span><span>C <b>${d.close.toFixed(p)}</b></span>`
        : `<span>C <b>${d.value.toFixed(p)}</b></span>`;
    },
  });
  chart.setType(chartType);
  document.querySelectorAll("[data-ind]").forEach(b => {
    if (chart.indicators[b.dataset.ind]) b.classList.add("active");
  });
  document.querySelectorAll("[data-type]").forEach(b => {
    if (b.dataset.type === chartType) b.classList.add("active");
  });
}

function buildTfButtons() {
  const group = document.getElementById("tfGroup");
  group.innerHTML = TIMEFRAMES.map(tf =>
    `<button class="tool-btn ${tf.id === timeframe ? "active" : ""}" data-tf="${tf.id}">${tf.label}</button>`
  ).join("");
  group.addEventListener("click", async e => {
    const b = e.target.closest("[data-tf]");
    if (!b) return;
    timeframe = b.dataset.tf;
    store.set("timeframe", timeframe);
    group.querySelectorAll(".tool-btn").forEach(x => x.classList.toggle("active", x.dataset.tf === timeframe));
    await engine.setTimeframe(timeframe);
    const candles = engine.getCandles(symbol);
    if (candles.length) chart.setData(candles);
    paintHeader();
  });
}

document.querySelectorAll("[data-type]").forEach(b => {
  b.addEventListener("click", () => {
    chartType = b.dataset.type;
    store.set("chartType", chartType);
    chart.setType(chartType);
    document.querySelectorAll("[data-type]").forEach(x => x.classList.toggle("active", x === b));
  });
});

document.querySelectorAll("[data-ind]").forEach(b => {
  b.addEventListener("click", () => {
    const name = b.dataset.ind;
    const on = chart._toggleIndicator(name);
    b.classList.toggle("active", on);
    if (name === "rsi") document.getElementById("rsiPane").classList.toggle("hidden", !on);
    if (name === "macd") document.getElementById("macdPane").classList.toggle("hidden", !on);
    setTimeout(() => chart._resize(), 30);
  });
});

document.getElementById("fsBtn").addEventListener("click", () => chart.toggleFullscreen());
document.getElementById("jumpBtn").addEventListener("click", () => chart.scrollToRealtime());

// ---------- Ticket ----------
const ticketBody = document.getElementById("ticketBody");

// We bind clicks on the parent container so it works even after innerHTML resets
ticketBody.addEventListener("click", (e) => {
  // 1. Side toggle
  const sideBtn = e.target.closest("[data-side]");
  if (sideBtn) {
    console.log("Side clicked:", sideBtn.dataset.side);
    ticketSide = sideBtn.dataset.side;
    renderTicket();
    return;
  }

  // 2. Percentage buttons
  const pctBtn = e.target.closest("[data-pct]");
  if (pctBtn) {
    console.log("Percent clicked:", pctBtn.dataset.pct);
    const meta = SYMBOLS[symbol];
    const pct = parseFloat(pctBtn.dataset.pct);
    const levInput = document.getElementById("tLev");
    const priceInput = document.getElementById("tPrice");
    const sizeInput = document.getElementById("tSize");
    const lev = parseFloat(levInput.value) || 10;
    
    let px = priceInput ? parseFloat(priceInput.value) : null;
    if (!px) {
      const candles = engine.getCandles(symbol);
      px = (candles.length > 0) ? candles[candles.length - 1].close : engine.state[symbol]?.price;
    }
    if (!px) { toast("Price not ready", "error"); return; }

    const free = account.getFreeMargin(lastPrices);
    const margin = free * pct;
    const notional = margin * lev;
    const units = notional / px;
    const lots = units / (meta.contractSize || 1);
    sizeInput.value = Math.max(0.01, +lots.toFixed(2));
    sizeInput.dispatchEvent(new Event('input'));
    return;
  }

  // 3. Place order button
  if (e.target.closest("#placeBtn")) {
    console.log("Place button clicked");
    placeOrder();
    return;
  }
});

function renderTicket() {
  if (ticketTab === "depth") { renderDepth(); return; }
  const meta = SYMBOLS[symbol];
  const st = engine.state[symbol];
  const candles = engine.getCandles(symbol);
  
  const price = st?.price ?? (candles.length ? candles[candles.length - 1].close : 0);
  const equity = account.getEquity(lastPrices);
  const isFx = meta.category === "Forex" || meta.category === "Metals";

  ticketBody.innerHTML = `
    <div class="side-btns">
      <button class="side-btn buy ${ticketSide === "long" ? "active" : ""}" data-side="long">Buy / Long</button>
      <button class="side-btn sell ${ticketSide === "short" ? "active" : ""}" data-side="short">Sell / Short</button>
    </div>
    ${ticketTab !== "market" ? `
      <div class="field-row">
        <label>${ticketTab === "limit" ? "Limit Price" : "Stop Price"}</label>
        <input id="tPrice" type="number" step="${Math.pow(10, -meta.precision)}" value="${price.toFixed(meta.precision)}" />
      </div>` : ""}
    <div class="field-row">
      <label>Size (${isFx ? "lots" : "units"})</label>
      <div class="size-input">
        <input id="tSize" type="number" min="0" step="0.01" value="0.01" />
        <span class="size-units">${isFx ? "lots" : ""}</span>
      </div>
    </div>
    <div class="size-pcts">
      <button data-pct="0.1">10%</button>
      <button data-pct="0.25">25%</button>
      <button data-pct="0.5">50%</button>
      <button data-pct="1">100%</button>
    </div>
    <div class="field-row">
      <label>Leverage</label>
      <select id="tLev">
        ${[1,2,5,10,20,50,100].map(l => `<option value="${l}" ${l === CONFIG.DEFAULT_LEVERAGE ? "selected" : ""}>${l}x</option>`).join("")}
      </select>
    </div>
    <div class="field-row"><label>Stop Loss (price)</label><input id="tSL" type="number" step="${Math.pow(10, -meta.precision)}" placeholder="optional" /></div>
    <div class="field-row"><label>Take Profit (price)</label><input id="tTP" type="number" step="${Math.pow(10, -meta.precision)}" placeholder="optional" /></div>
    <div class="ticket-meta">
      <div><span>Entry (est.)</span><b id="tEntry">—</b></div>
      <div><span>Margin required</span><b id="tMargin">—</b></div>
      <div><span>Free margin</span><b>$${fmt(account.getFreeMargin(lastPrices))}</b></div>
      <div><span>Equity</span><b>$${fmt(equity)}</b></div>
    </div>
    <button class="place-btn ${ticketSide === "short" ? "sell" : ""}" id="placeBtn" type="button">
      ${ticketSide === "long" ? "Buy" : "Sell"} ${meta.name}
    </button>
  `;

  const sizeInput = document.getElementById("tSize");
  const levInput = document.getElementById("tLev");
  const priceInput = document.getElementById("tPrice");

  function updateMeta() {
    const size = parseFloat(sizeInput.value) || 0;
    const lev = parseFloat(levInput.value) || 10;
    let px = priceInput ? parseFloat(priceInput.value) : 0;
    if (!px) px = price || 1; 
    const margin = T.marginRequired(symbol, size, lev, px);
    const fill = T.fillPrice(symbol, ticketSide, px, CONFIG.DEFAULT_SPREAD_PIPS);
    const entryEl = document.getElementById("tEntry");
    const marginEl = document.getElementById("tMargin");
    if (entryEl) entryEl.textContent = fill.toFixed(meta.precision);
    if (marginEl) marginEl.textContent = "$" + fmt(margin);
  }

  sizeInput.addEventListener("input", updateMeta);
  levInput.addEventListener("change", updateMeta);
  if (priceInput) priceInput.addEventListener("input", updateMeta);
  
  updateMeta();
}

function renderDepth() {
  const depth = engine.getDepth(symbol, 8);
  const meta = SYMBOLS[symbol];
  const trades = engine.getTrades(symbol);
  ticketBody.innerHTML = `
    <div class="depth-head"><span>Bid</span><span>Price</span><span>Ask</span></div>
    ${depth.bids.map((b, i) => {
      const a = depth.asks[i];
      return `<div class="depth-row">
        <span class="b">${b.size.toFixed(3)}</span>
        <span class="p">${b.price.toFixed(meta.precision)}</span>
        <span class="a">${a.size.toFixed(3)}</span>
        <div class="bar bid" style="width:${Math.min(100, b.size * 20)}%"></div>
        <div class="bar ask" style="width:${Math.min(100, a.size * 20)}%"></div>
      </div>`;
    }).join("")}
    <div style="margin-top:16px;padding-top:12px;border-top:1px solid var(--border)">
      <div class="trades-head"><span>Price</span><span>Size</span><span>Time</span></div>
      ${trades.slice(0, 12).map(t => `
        <div class="trades-row">
          <span class="${t.side === "buy" ? "up" : "down"}">${t.price.toFixed(meta.precision)}</span>
          <span>${t.size.toFixed(3)}</span>
          <span class="t">${new Date(t.time).toLocaleTimeString()}</span>
        </div>`).join("")}
    </div>
  `;
}

document.querySelectorAll(".tt-tab").forEach(b => {
  b.addEventListener("click", () => {
    ticketTab = b.dataset.tab;
    document.querySelectorAll(".tt-tab").forEach(x => x.classList.toggle("active", x === b));
    renderTicket();
  });
});

function placeOrder() {
  console.log("Executing placeOrder()...");
  const meta = SYMBOLS[symbol];
  const st = engine.state[symbol];
  const candles = engine.getCandles(symbol);
  
  const currentPrice = st?.price ?? (candles.length ? candles[candles.length - 1].close : null);
  if (!currentPrice) { 
    toast("Price not available yet. Wait a moment.", "error"); 
    return; 
  }

  const size = parseFloat(document.getElementById("tSize").value);
  const lev = parseFloat(document.getElementById("tLev").value);
  const slRaw = parseFloat(document.getElementById("tSL")?.value);
  const tpRaw = parseFloat(document.getElementById("tTP")?.value);
  const sl = isNaN(slRaw) ? null : slRaw;
  const tp = isNaN(tpRaw) ? null : tpRaw;
  
  console.log(`Attempting ${ticketSide} ${size} ${meta.name} @ ${currentPrice}`);

  if (!size || size <= 0) { 
    toast("Enter a valid size (greater than 0)", "error"); 
    return; 
  }

  if (ticketTab === "market") {
    const fill = T.fillPrice(symbol, ticketSide, currentPrice, CONFIG.DEFAULT_SPREAD_PIPS);
    try {
      // Bypass the strict margin check failure by just trying it
      account.openPosition({ symbol, side: ticketSide, size, leverage: lev, sl, tp, price: fill });
      toast(`[PAPER] ${ticketSide === "long" ? "Bought" : "Sold"} ${size} ${meta.name} @ ${fill.toFixed(meta.precision)}`, "success");
      renderBottomPanel();
      renderTicket();
    } catch (e) { 
      console.error("Order error:", e);
      toast(e.message, "error"); 
    }
  } else {
    const limitPrice = parseFloat(document.getElementById("tPrice").value);
    if (!limitPrice) { toast("Enter a trigger price", "error"); return; }
    account.addPending({
      symbol, side: ticketSide, size, leverage: lev, sl, tp,
      type: ticketTab, price: limitPrice,
    });
    toast(`[PAPER] ${ticketTab} order placed @ ${limitPrice.toFixed(meta.precision)}`, "success");
    renderBottomPanel();
    renderTicket();
  }
}

// ---------- Bottom panel ----------
let bpTab = "positions";
document.querySelectorAll(".bp-tab").forEach(b => {
  b.addEventListener("click", () => {
    bpTab = b.dataset.bp;
    document.querySelectorAll(".bp-tab").forEach(x => x.classList.toggle("active", x === b));
    renderBottomPanel();
  });
});

function renderBottomPanel() {
  const body = document.getElementById("bpBody");
  document.getElementById("posCount").textContent = account.positions.length;
  document.getElementById("ordCount").textContent = account.pending.length;

  if (bpTab === "positions") {
    if (!account.positions.length) { body.innerHTML = `<div class="empty-row">No open positions.</div>`; return; }
    body.innerHTML = `<table class="pos-table"><thead><tr>
      <th>Symbol</th><th>Side</th><th>Size</th><th>Entry</th><th>Current</th><th>P&L</th><th>SL</th><th>TP</th><th></th>
    </tr></thead><tbody>
      ${account.positions.map(p => {
        const meta = SYMBOLS[p.symbol];
        const px = lastPrices[p.symbol] ?? p.entry;
        const pnl = T.positionPnl(p, px);
        return `<tr>
          <td class="name">${meta.name}</td>
          <td><span class="side-tag ${p.side}">${p.side.toUpperCase()}</span></td>
          <td>${p.size}</td>
          <td>${p.entry.toFixed(meta.precision)}</td>
          <td>${px.toFixed(meta.precision)}</td>
          <td class="${pnl >= 0 ? "up" : "down"}">${pnl >= 0 ? "+" : ""}$${fmt(pnl)}</td>
          <td>${p.sl != null ? p.sl.toFixed(meta.precision) : "—"}</td>
          <td>${p.tp != null ? p.tp.toFixed(meta.precision) : "—"}</td>
          <td><button class="pos-action" data-close="${p.id}">Close</button></td>
        </tr>`;
      }).join("")}
    </tbody></table>`;
    body.querySelectorAll("[data-close]").forEach(b => {
      b.addEventListener("click", () => {
        const pos = account.positions.find(p => p.id === b.dataset.close);
        if (!pos) return;
        const px = lastPrices[pos.symbol] ?? pos.entry;
        const rec = account.closePosition(pos.id, px, "manual");
        if (rec) {
          toast(`[PAPER] Closed ${SYMBOLS[pos.symbol].name} ${rec.pnl >= 0 ? "+" : ""}$${fmt(rec.pnl)}`, rec.pnl >= 0 ? "success" : "error");
          renderBottomPanel();
        }
      });
    });
  } else if (bpTab === "orders") {
    if (!account.pending.length) { body.innerHTML = `<div class="empty-row">No pending orders.</div>`; return; }
    body.innerHTML = `<table class="pos-table"><thead><tr>
      <th>Symbol</th><th>Type</th><th>Side</th><th>Size</th><th>Trigger</th><th></th>
    </tr></thead><tbody>
      ${account.pending.map(o => {
        const meta = SYMBOLS[o.symbol];
        return `<tr>
          <td class="name">${meta.name}</td>
          <td>${o.type}</td>
          <td><span class="side-tag ${o.side}">${o.side.toUpperCase()}</span></td>
          <td>${o.size}</td>
          <td>${o.price.toFixed(meta.precision)}</td>
          <td><button class="pos-action" data-cancel="${o.id}">Cancel</button></td>
        </tr>`;
      }).join("")}
    </tbody></table>`;
    body.querySelectorAll("[data-cancel]").forEach(b => {
      b.addEventListener("click", () => { account.cancelPending(b.dataset.cancel); renderBottomPanel(); });
    });
  } else {
    if (!account.history.length) { body.innerHTML = `<div class="empty-row">No closed trades yet.</div>`; return; }
    body.innerHTML = `<table class="pos-table"><thead><tr>
      <th>Symbol</th><th>Side</th><th>Size</th><th>Entry</th><th>Exit</th><th>P&L</th><th>Reason</th><th>Closed</th>
    </tr></thead><tbody>
      ${account.history.slice(0, 50).map(h => {
        const meta = SYMBOLS[h.symbol];
        return `<tr>
          <td class="name">${meta.name}</td>
          <td><span class="side-tag ${h.side}">${h.side.toUpperCase()}</span></td>
          <td>${h.size}</td>
          <td>${h.entry.toFixed(meta.precision)}</td>
          <td>${h.exit.toFixed(meta.precision)}</td>
          <td class="${h.pnl >= 0 ? "up" : "down"}">${h.pnl >= 0 ? "+" : ""}$${fmt(h.pnl)}</td>
          <td><span class="reason-chip ${h.reason}">${h.reason}</span></td>
          <td>${new Date(h.closed).toLocaleString()}</td>
        </tr>`;
      }).join("")}
    </tbody></table>`;
  }
}

function paintHeader() {
  const meta = SYMBOLS[symbol];
  const st = engine.state[symbol];
  if (!st) return;
  document.getElementById("csName").textContent = meta.name;
  document.getElementById("csPrice").textContent = st.price != null ? st.price.toFixed(meta.precision) : "—";
  const cEl = document.getElementById("csChange");
  cEl.textContent = (st.changePct >= 0 ? "+" : "") + st.changePct.toFixed(2) + "%";
  cEl.className = "cs-change mono " + (st.changePct >= 0 ? "up" : "down");
  document.getElementById("chartStatus").textContent = `${meta.name} · ${timeframe.toUpperCase()} · ${meta.category}`;
  const fb = document.getElementById("feedBadge");
  fb.textContent = st.status === "live" ? "LIVE DATA" : st.status === "simulated" ? "SIMULATED DATA" : st.status.toUpperCase();
  fb.className = "feed-badge " + (st.status === "live" ? "live" : "sim");
}

// ---------- Boot ----------
function boot() {
  initChart();
  buildTfButtons();
  engine.subscribe(symbol);

  const wl = store.get("watchlist", ["BTCUSDT","ETHUSDT","OANDA:EUR_USD","OANDA:XAU_USD"]);
  wl.forEach(s => { if (SYMBOLS[s]) engine.subscribe(s); });

  engine.on("price", p => {
    lastPrices[p.symbol] = p.price;
    if (p.symbol === symbol) {
      paintHeader();
      const c = engine.state[symbol].candle;
      if (c && chart) chart.updateLast(c);
      
      if (ticketTab === "market") {
        const entryEl = document.getElementById("tEntry");
        if (entryEl) {
          const meta = SYMBOLS[symbol];
          const fill = T.fillPrice(symbol, ticketSide, p.price, CONFIG.DEFAULT_SPREAD_PIPS);
          entryEl.textContent = fill.toFixed(meta.precision);
        }
      }
    }
    const triggered = account.checkPending(p.symbol, p.price);
    triggered.forEach(t => toast(`[PAPER] ${t.order.type} order filled @ ${t.fill.toFixed(SYMBOLS[p.symbol].precision)}`, "success"));
    const stopped = account.checkStops(p.symbol, p.price);
    stopped.forEach(rec => toast(`[PAPER] ${SYMBOLS[rec.symbol].name} closed (${rec.reason}) ${rec.pnl >= 0 ? "+" : ""}$${fmt(rec.pnl)}`, rec.pnl >= 0 ? "success" : "error"));
    if (triggered.length || stopped.length) renderBottomPanel();
    updateTopbar(account, lastPrices, engine);
  });

  engine.on("candleUpdate", ({ symbol: s, candle }) => {
    if (s === symbol && chart) chart.updateLast(candle);
  });
  engine.on("candles", ({ symbol: s, candles }) => {
    if (s === symbol && chart) chart.setData(candles);
  });

  const c = engine.getCandles(symbol);
  if (c.length) chart.setData(c);

  paintHeader();
  renderTicket();
  renderBottomPanel();
  updateTopbar(account, lastPrices, engine);

  setInterval(() => {
    account.recordEquity(lastPrices);
    const liq = account.checkLiquidation(lastPrices);
    if (liq.liquidated.length) {
      toast(`[PAPER] Liquidation! ${liq.liquidated.length} position(s) closed.`, "error");
      renderBottomPanel();
    }
    updateTopbar(account, lastPrices, engine);
  }, 5000);
}

boot();