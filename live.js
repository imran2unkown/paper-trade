// ============================================================
// live.js — standalone real-money terminal
// Connects to an exchange via a signing proxy (see proxy-worker.js)
// Without a proxy it stays in READ-ONLY mode and refuses to submit orders.
// ============================================================

import { CONFIG, SYMBOLS, TIMEFRAMES } from "./config.js";
import { store } from "./store.js";
import { DataEngine } from "./data.js";
import { TerminalChart } from "./chart.js";
import { mountChrome, updateTopbar, toast, applyTheme } from "./nav.js";

applyTheme();
 mountChrome("live"); // reuse the "app" sidebar slot

// Rename sidebar first link -> "Paper Trading", insert "Live Trading" as 2nd
(() => {
  const first = document.querySelector('.app-nav-item');
  if (first) {
    const label = first.querySelector('span');
    if (label) label.textContent = "Paper Trading";
    const icon = first.querySelector('i');
    if (icon) icon.className = "fa-solid fa-flask";
    first.setAttribute("href", "paper.html");
    first.classList.remove("active");
  }
  if (!document.querySelector('a[href="live.html"]')) {
    const live = document.createElement("a");
    live.href = "live.html";
    live.className = "app-nav-item active";
    live.innerHTML = `<i class="fa-solid fa-bolt"></i><span>Live Trading</span>
      <span style="margin-left:auto;width:6px;height:6px;border-radius:50%;background:#ff4d4f"></span>`;
    first.parentElement.insertBefore(live, first.nextSibling);
  }
})();

const engine = new DataEngine();
engine.hookVisibility();

// ---- Live account state ----
const live = {
  connected: false,
  readOnly: true,
  exchange: store.get("liveExchange", "binance"),
  proxyUrl: store.get("liveProxyUrl", ""),
  apiKey: store.get("liveApiKey", ""),
  secret: store.get("liveSecret", ""),
  balances: {},
};

function isConfigured() {
  return !!(live.apiKey && live.proxyUrl);
}

// ---- Chart state ----
let chart = null;
let lastPrices = {};
let symbol = store.get("lastLiveSymbol", "BTCUSDT");
if (!SYMBOLS[symbol]) symbol = "BTCUSDT";
let timeframe = store.get("timeframe", CONFIG.DEFAULT_TIMEFRAME);
let chartType = store.get("chartType", CONFIG.DEFAULT_CHART_TYPE);

// ------------------------------------------------------------
// Render: Connect view
// ------------------------------------------------------------
function buildConnectUI() {
  const root = document.getElementById("app");
  root.innerHTML = `
    <div class="connect-wrap">
      <div class="connect-card">
        <h2><i class="fa-solid fa-plug" style="color:var(--accent-2)"></i> Connect Your Exchange</h2>
        <p>Paste your exchange API key, secret, and the URL of your signing proxy. The proxy runs server-side and signs requests before forwarding them to the exchange.</p>

        <div class="warn">
          <b>Never paste a real-money key into a browser-only page without a proxy.</b> Your browser cannot HMAC-sign exchange requests properly, and a plaintext secret in localStorage is trivially readable by any XSS or extension. Deploy the included <code>proxy-worker.js</code> to Cloudflare Workers (free), then paste its URL below.
          <br><br>
          <b>Start with a read-only key.</b> Every major exchange lets you create a key with <em>trading disabled</em>. Test that first.
        </div>

        <div class="field-row">
          <label>Exchange</label>
          <select id="exSel" class="select-sm" style="width:100%">
            <option value="binance"${live.exchange === "binance" ? " selected" : ""}>Binance</option>
            <option value="bybit"${live.exchange === "bybit" ? " selected" : ""}>Bybit</option>
          </select>
        </div>

        <div class="field-row">
          <label>API Key</label>
          <input id="apiKey" class="input" type="text" placeholder="paste your API key" value="${live.apiKey}" autocomplete="off" style="font-family:var(--mono)" />
        </div>

        <div class="field-row">
          <label>API Secret <span class="muted">(only sent to your proxy)</span></label>
          <input id="secret" class="input" type="password" placeholder="paste your API secret" value="${live.secret}" autocomplete="off" style="font-family:var(--mono)" />
        </div>

        <div class="field-row">
          <label>Proxy URL <span class="muted">(e.g. https://your-worker.example.workers.dev)</span></label>
          <input id="proxyUrl" class="input" type="url" placeholder="https://..." value="${live.proxyUrl}" autocomplete="off" style="font-family:var(--mono)" />
        </div>

        <div style="display:flex;gap:10px;margin-top:16px;flex-wrap:wrap">
          <button class="btn-primary" id="connectBtn"><i class="fa-solid fa-link"></i> Connect</button>
          <button class="btn-ghost" id="testBtn"><i class="fa-solid fa-vial"></i> Test Proxy</button>
          <button class="btn-ghost danger" id="clearBtn"><i class="fa-solid fa-xmark"></i> Clear Credentials</button>
        </div>

        <div class="connect-status offline" id="connStatus" style="margin-top:16px">
          <i class="fa-solid fa-circle"></i> Not connected
        </div>
      </div>
    </div>
  `;

  const $ = id => document.getElementById(id);

  $("testBtn").addEventListener("click", async () => {
    const url = $("proxyUrl").value.trim().replace(/\/$/, "");
    if (!url) { toast("Enter a proxy URL first", "error"); return; }
    try {
      const res = await fetch(url + "/health");
      const data = await res.json().catch(() => ({}));
      toast("Proxy reachable: " + JSON.stringify(data).slice(0, 80), "success");
    } catch (e) {
      toast("Proxy unreachable: " + e.message, "error");
    }
  });

  $("clearBtn").addEventListener("click", () => {
    if (!confirm("Clear saved exchange credentials from this browser?")) return;
    store.set("liveApiKey", "");
    store.set("liveSecret", "");
    store.set("liveProxyUrl", "");
    live.apiKey = ""; live.secret = ""; live.proxyUrl = "";
    toast("Credentials cleared", "info");
    buildConnectUI();
  });

  $("connectBtn").addEventListener("click", async () => {
    live.exchange = $("exSel").value;
    live.apiKey = $("apiKey").value.trim();
    live.secret = $("secret").value;
    live.proxyUrl = $("proxyUrl").value.trim().replace(/\/$/, "");

    store.set("liveExchange", live.exchange);
    store.set("liveApiKey", live.apiKey);
    store.set("liveSecret", live.secret);
    store.set("liveProxyUrl", live.proxyUrl);

    const statusEl = $("connStatus");
    statusEl.className = "connect-status";
    statusEl.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> Connecting…`;

    if (!isConfigured()) {
      statusEl.className = "connect-status offline";
      statusEl.innerHTML = `<i class="fa-solid fa-circle"></i> Missing API key or proxy URL`;
      return;
    }

    try {
      const res = await fetch(live.proxyUrl + "/account", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ exchange: live.exchange, apiKey: live.apiKey, secret: live.secret }),
      });
      if (!res.ok) throw new Error("HTTP " + res.status);
      const data = await res.json();
      live.balances = data.balances || {};
      live.connected = true;
      live.readOnly = false;
      toast("Connected to " + live.exchange.toUpperCase(), "success");
      buildTradingUI();
    } catch (e) {
      live.connected = true;
      live.readOnly = true;
      toast("Proxy failed — entering READ-ONLY mode: " + e.message, "error");
      buildTradingUI();
    }
  });
}

// ------------------------------------------------------------
// Render: Trading view
// ------------------------------------------------------------
function buildTradingUI() {
  const root = document.getElementById("app");
  const liveSymbols = Object.values(SYMBOLS).filter(s => s.category === "Crypto");

  root.innerHTML = `
    <div class="terminal-grid">
      <div class="chart-panel">
        <div class="chart-toolbar">
          <div class="chart-sym-info">
            <span class="cs-name" id="csName">—</span>
            <span class="cs-price mono" id="csPrice">—</span>
            <span class="cs-change mono" id="csChange">—</span>
            <span class="mode-pill live" style="margin-left:8px"><i class="fa-solid fa-bolt"></i> Live</span>
            <span class="connect-status ${live.readOnly ? "readonly" : "live"}" id="modeBadge" style="margin-left:8px">
              ${live.readOnly ? "READ-ONLY" : "TRADING"}
            </span>
          </div>
          <div class="toolbar-group">
            <select id="liveSymSel" class="select-sm">
              ${liveSymbols.map(s => `<option value="${s.id}"${s.id === symbol ? " selected" : ""}>${s.name}</option>`).join("")}
            </select>
          </div>
          <div class="toolbar-group" id="tfGroup"></div>
          <div class="toolbar-group">
            <button class="tool-btn" data-type="candles"><i class="fa-solid fa-chart-simple"></i></button>
            <button class="tool-btn" data-type="line"><i class="fa-solid fa-chart-line"></i></button>
            <button class="tool-btn" data-type="area"><i class="fa-solid fa-chart-area"></i></button>
          </div>
          <div class="toolbar-group" style="margin-left:auto">
            <button class="tool-btn" id="disconnectBtn" title="Disconnect"><i class="fa-solid fa-right-from-bracket"></i></button>
          </div>
        </div>
        <div class="chart-wrap">
          <div class="ohlc-tooltip hidden" id="ohlcTooltip"></div>
          <div class="main-chart" id="mainChart"></div>
        </div>
        <div class="chart-statusbar">
          <span id="chartStatus">—</span>
          <span><span class="feed-badge" id="feedBadge">—</span></span>
        </div>
      </div>

      <aside class="trade-panel">
        <div class="ticket-tabs">
          <button class="tt-tab active" data-tab="market">Market</button>
          <button class="tt-tab" data-tab="limit">Limit</button>
          <button class="tt-tab" data-tab="balances">Balances</button>
        </div>
        <div class="ticket-body" id="ticketBody"></div>
      </aside>
    </div>

    <div class="bottom-panel">
      <div class="bp-tabs">
        <button class="bp-tab active" data-bp="orders">Open Orders</button>
        <button class="bp-tab" data-bp="fills">Fills</button>
      </div>
      <div class="bp-body" id="bpBody"><div class="empty-row">Proxy needed to fetch live orders.</div></div>
    </div>
  `;

  wireTradingEvents();
  initChart();
  buildTfButtons();
  renderTicket();

  engine.subscribe(symbol);
  engine.on("price", p => {
    lastPrices[p.symbol] = p.price;
    if (p.symbol === symbol) {
      paintHeader();
      const c = engine.state[symbol].candle;
      if (c && chart) chart.updateLast(c);
    }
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
}

function initChart() {
  chart = new TerminalChart({
    el: document.getElementById("mainChart"),
    onCrosshair: (d) => {
      const tt = document.getElementById("ohlcTooltip");
      if (!d) { tt.classList.add("hidden"); return; }
      tt.classList.remove("hidden");
      const p = SYMBOLS[symbol].precision;
      tt.innerHTML = `<span>C <b>${(d.close ?? d.value).toFixed(p)}</b></span>`;
    },
  });
  chart.setType(chartType);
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
    group.querySelectorAll(".tool-btn").forEach(x => x.classList.toggle("active", x.dataset.tf === timeframe));
    await engine.setTimeframe(timeframe);
    const candles = engine.getCandles(symbol);
    if (candles.length) chart.setData(candles);
  });
}

function wireTradingEvents() {
  document.querySelectorAll("[data-type]").forEach(b => {
    b.addEventListener("click", () => {
      chartType = b.dataset.type;
      chart.setType(chartType);
      document.querySelectorAll("[data-type]").forEach(x => x.classList.toggle("active", x === b));
    });
  });

  document.getElementById("liveSymSel").addEventListener("change", e => {
    symbol = e.target.value;
    store.set("lastLiveSymbol", symbol);
    engine.subscribe(symbol);
    const candles = engine.getCandles(symbol);
    if (candles.length) chart.setData(candles);
    paintHeader();
    renderTicket();
  });

  document.getElementById("disconnectBtn").addEventListener("click", () => {
    if (!confirm("Disconnect from the exchange?")) return;
    live.connected = false;
    buildConnectUI();
  });

  document.querySelectorAll(".tt-tab").forEach(b => {
    b.addEventListener("click", () => {
      document.querySelectorAll(".tt-tab").forEach(x => x.classList.toggle("active", x === b));
      renderTicket(b.dataset.tab);
    });
  });

  document.querySelectorAll(".bp-tab").forEach(b => {
    b.addEventListener("click", () => {
      document.querySelectorAll(".bp-tab").forEach(x => x.classList.toggle("active", x === b));
      document.getElementById("bpBody").innerHTML = `<div class="empty-row">Proxy needed to fetch live data.</div>`;
    });
  });
}

// ------------------------------------------------------------
// Ticket
// ------------------------------------------------------------
let currentTab = "market";

function renderTicket(tab = currentTab) {
  currentTab = tab;
  const body = document.getElementById("ticketBody");
  if (!body) return;

  if (tab === "balances") {
    const entries = Object.entries(live.balances);
    body.innerHTML = entries.length
      ? entries.map(([k, v]) => `<div class="price-row"><span>${k}</span><span class="mono">${v}</span></div>`).join("")
      : `<div class="empty-row">No balances loaded. Proxy needed to fetch account data.</div>`;
    return;
  }

  const meta = SYMBOLS[symbol];
  const st = engine.state[symbol];
  const price = st?.price ?? 0;

  body.innerHTML = `
    <div class="side-btns">
      <button class="side-btn buy" data-side="long">Buy / Long</button>
      <button class="side-btn sell" data-side="short">Sell / Short</button>
    </div>
    ${tab !== "market" ? `
      <div class="field-row">
        <label>Limit Price</label>
        <input id="tPrice" type="number" step="${Math.pow(10, -meta.precision)}" value="${price.toFixed(meta.precision)}" />
      </div>` : ""}
    <div class="field-row">
      <label>Quantity (${meta.name.split("/")[0]})</label>
      <input id="tSize" type="number" min="0" step="0.0001" value="0.001" />
    </div>
    <div class="ticket-meta">
      <div><span>Reference price</span><b>${price.toFixed(meta.precision)}</b></div>
      <div><span>Estimated value</span><b id="tValue">—</b></div>
      <div><span>Mode</span><b class="${live.readOnly ? "down" : "up"}">${live.readOnly ? "READ-ONLY" : "LIVE"}</b></div>
    </div>
    ${live.readOnly ? `<div class="ticket-warn"><b>Read-only mode.</b> Add a working proxy URL in Connect to enable order submission.</div>` : ""}
    <button class="place-btn" id="liveOrderBtn" ${live.readOnly ? "disabled style='opacity:.45;cursor:not-allowed'" : ""}>
      Submit ${tab} order
    </button>
  `;

  const sizeInput = document.getElementById("tSize");
  function updateValue() {
    const q = parseFloat(sizeInput.value) || 0;
    const el = document.getElementById("tValue");
    if (el) el.textContent = "$" + (q * price).toLocaleString(undefined, { maximumFractionDigits: 2 });
  }
  sizeInput.addEventListener("input", updateValue);
  updateValue();

  document.querySelectorAll("[data-side]").forEach(b => {
    b.addEventListener("click", () => {
      document.querySelectorAll(".side-btn").forEach(x => x.classList.remove("active"));
      b.classList.add("active");
    });
  });

  document.getElementById("liveOrderBtn")?.addEventListener("click", submitOrder);
}

async function submitOrder() {
  if (live.readOnly) { toast("Read-only mode — cannot submit live orders", "error"); return; }
  const side = document.querySelector(".side-btn.active")?.dataset.side === "short" ? "SELL" : "BUY";
  const tab = currentTab;
  const qty = parseFloat(document.getElementById("tSize").value);
  if (!qty || qty <= 0) { toast("Enter a valid quantity", "error"); return; }

  const payload = {
    exchange: live.exchange,
    apiKey: live.apiKey,
    secret: live.secret,
    symbol, side,
    type: tab === "limit" ? "LIMIT" : "MARKET",
    quantity: qty,
  };
  if (tab === "limit") {
    payload.price = parseFloat(document.getElementById("tPrice").value);
    if (!payload.price) { toast("Enter a limit price", "error"); return; }
  }

  if (!confirm(`Submit ${side} ${tab.toUpperCase()} for ${qty} ${SYMBOLS[symbol].name}?\n\nThis uses REAL money.`)) return;

  try {
    const res = await fetch(live.proxyUrl + "/order", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "HTTP " + res.status);
    toast("Order sent: " + (data.orderId || "ok"), "success");
  } catch (e) {
    toast("Order failed: " + e.message, "error");
  }
}

// ------------------------------------------------------------
// Header
// ------------------------------------------------------------
function paintHeader() {
  const meta = SYMBOLS[symbol];
  const st = engine.state[symbol];
  if (!st) return;
  const nameEl = document.getElementById("csName");
  if (!nameEl) return;
  nameEl.textContent = meta.name;
  document.getElementById("csPrice").textContent = st.price != null ? st.price.toFixed(meta.precision) : "—";
  const cEl = document.getElementById("csChange");
  cEl.textContent = (st.changePct >= 0 ? "+" : "") + st.changePct.toFixed(2) + "%";
  cEl.className = "cs-change mono " + (st.changePct >= 0 ? "up" : "down");
  document.getElementById("chartStatus").textContent = `${meta.name} · ${timeframe.toUpperCase()} · ${meta.category}`;
  const fb = document.getElementById("feedBadge");
  fb.textContent = st.status === "live" ? "LIVE DATA" : "SIMULATED";
  fb.className = "feed-badge " + (st.status === "live" ? "live" : "sim");
}

// ------------------------------------------------------------
// Boot
// ------------------------------------------------------------
document.getElementById("dismissBanner")?.addEventListener("click", () => {
  const b = document.getElementById("liveBanner");
  if (b) b.style.display = "none";
});

if (isConfigured()) {
  // Try silent reconnect with saved credentials
  (async () => {
    try {
      const res = await fetch(live.proxyUrl + "/account", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ exchange: live.exchange, apiKey: live.apiKey, secret: live.secret }),
      });
      if (!res.ok) throw new Error("HTTP " + res.status);
      const data = await res.json();
      live.balances = data.balances || {};
      live.connected = true;
      live.readOnly = false;
    } catch {
      live.connected = false;
      live.readOnly = true;
    }
    if (live.connected) buildTradingUI();
    else buildConnectUI();
  })();
} else {
  buildConnectUI();
}