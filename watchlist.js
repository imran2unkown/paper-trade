// ============================================================
// watchlist.js — watchlist page controller
// ============================================================

import { SYMBOLS, DEFAULT_WATCHLIST } from "./config.js";
import { store } from "./store.js";
import { DataEngine } from "./data.js";
import { Account } from "./trade.js";
import { mountChrome, updateTopbar, toast, applyTheme } from "./nav.js";

applyTheme();
mountChrome("watchlist");

const engine = new DataEngine();
engine.hookVisibility();
const account = new Account();
const lastPrices = {};

// ------------------------------------------------------------
// Load or initialise watchlist
// ------------------------------------------------------------
let list = store.get("watchlist", DEFAULT_WATCHLIST);
list = (list || []).filter(s => SYMBOLS[s]);
if (!list.length) list = [...DEFAULT_WATCHLIST];

// ------------------------------------------------------------
// Page markup
// ------------------------------------------------------------
const page = document.createElement("div");
page.innerHTML = `
  <div class="page-head">
    <div>
      <h1>Watchlist</h1>
      <p class="page-sub">Your tracked instruments with live streaming prices.</p>
    </div>
    <div class="head-actions">
      <button class="btn-ghost" id="addBtn">
        <i class="fa-solid fa-plus"></i> Add Symbol
      </button>
      <button class="btn-ghost" id="resetBtn">
        <i class="fa-solid fa-rotate-left"></i> Reset to Default
      </button>
    </div>
  </div>
  <div class="filters-row" id="filterRow">
    <button class="chip active" data-filter="all">All</button>
    <button class="chip" data-filter="Crypto">Crypto</button>
    <button class="chip" data-filter="Forex">Forex</button>
    <button class="chip" data-filter="Metals">Metals</button>
  </div>
  <div class="watch-table">
    <div class="wt-head">
      <span>Symbol</span>
      <span>Category</span>
      <span>Price</span>
      <span>Change</span>
      <span>Trend</span>
      <span></span>
    </div>
    <div id="wtBody"></div>
  </div>
`;
document.querySelector(".page-content").appendChild(page);

const wtBody = document.getElementById("wtBody");
let filter = "all";

// ------------------------------------------------------------
// Render rows
// ------------------------------------------------------------
function render() {
  const rows = list.filter(id => filter === "all" || SYMBOLS[id].category === filter);
  if (!rows.length) {
    wtBody.innerHTML = `<div class="empty-row">No symbols in this category. Add one above.</div>`;
    return;
  }
  wtBody.innerHTML = rows.map(id => {
    const m = SYMBOLS[id];
    return `<div class="wt-row" data-sym="${id}">
      <div class="wt-sym">
        <a href="app.html?sym=${encodeURIComponent(id)}">${m.name}</a>
        <span class="wt-id">${id}</span>
      </div>
      <div class="wt-cat">${m.category}</div>
      <div class="wt-price mono" data-price>—</div>
      <div class="wt-chg mono" data-chg>—</div>
      <canvas class="wt-spark" data-spark></canvas>
      <button class="pos-action" data-remove="${id}" title="Remove">
        <i class="fa-solid fa-xmark"></i>
      </button>
    </div>`;
  }).join("");

  wtBody.querySelectorAll("[data-remove]").forEach(b => {
    b.addEventListener("click", () => {
      list = list.filter(s => s !== b.dataset.remove);
      store.set("watchlist", list);
      render();
      toast("Removed from watchlist", "info");
    });
  });

  // Paint immediately from current cache
  rows.forEach(id => paint(id, engine.state[id]));
}

// ------------------------------------------------------------
// Paint a single row
// ------------------------------------------------------------
function paint(id, st) {
  if (!st) return;
  const row = wtBody.querySelector(`[data-sym="${id}"]`);
  if (!row) return;
  const meta = SYMBOLS[id];

  const p = row.querySelector("[data-price]");
  const c = row.querySelector("[data-chg]");

  if (st.price != null) p.textContent = st.price.toFixed(meta.precision);
  c.textContent = (st.changePct >= 0 ? "+" : "") + st.changePct.toFixed(2) + "%";
  c.className = "wt-chg mono " + (st.changePct >= 0 ? "up" : "down");

  drawSpark(row.querySelector("[data-spark]"), engine.getCandles(id));
}

// ------------------------------------------------------------
// Sparkline
// ------------------------------------------------------------
function drawSpark(canvas, candles) {
  if (!canvas || !candles || !candles.length) return;
  const w = canvas.clientWidth || 160;
  const h = 28;
  canvas.width = w * 2;
  canvas.height = h * 2;
  const ctx = canvas.getContext("2d");
  ctx.scale(2, 2);
  ctx.clearRect(0, 0, w, h);

  const recent = candles.slice(-40).map(c => c.close);
  if (recent.length < 2) return;
  const min = Math.min(...recent);
  const max = Math.max(...recent);
  const range = max - min || 1;
  const up = recent[recent.length - 1] >= recent[0];

  ctx.strokeStyle = up ? "#00e676" : "#ff4d4f";
  ctx.lineWidth = 1.5;
  ctx.lineJoin = "round";
  ctx.beginPath();
  recent.forEach((v, i) => {
    const x = (i / (recent.length - 1)) * w;
    const y = h - ((v - min) / range) * (h - 4) - 2;
    i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
  });
  ctx.stroke();
}

// ------------------------------------------------------------
// Filter chips
// ------------------------------------------------------------
document.getElementById("filterRow").addEventListener("click", e => {
  const b = e.target.closest("[data-filter]");
  if (!b) return;
  filter = b.dataset.filter;
  document.querySelectorAll("#filterRow .chip").forEach(x =>
    x.classList.toggle("active", x === b)
  );
  render();
});

// ------------------------------------------------------------
// Add symbol
// ------------------------------------------------------------
document.getElementById("addBtn").addEventListener("click", () => {
  const available = Object.keys(SYMBOLS).filter(s => !list.includes(s));
  if (!available.length) { toast("All symbols already in watchlist", "info"); return; }
  const choice = prompt(
    "Add symbol:\n\nAvailable: " + available.join(", "),
    available[0]
  );
  if (!choice) return;
  const key = choice.trim();
  if (!SYMBOLS[key]) { toast("Unknown symbol: " + key, "error"); return; }
  if (list.includes(key)) { toast("Already in watchlist", "info"); return; }
  list.push(key);
  store.set("watchlist", list);
  engine.subscribe(key);
  render();
  toast("Added " + SYMBOLS[key].name, "success");
});

// ------------------------------------------------------------
// Reset to default
// ------------------------------------------------------------
document.getElementById("resetBtn").addEventListener("click", () => {
  if (!confirm("Reset watchlist to the default symbols?")) return;
  list = [...DEFAULT_WATCHLIST];
  store.set("watchlist", list);
  list.forEach(s => engine.subscribe(s));
  render();
  toast("Watchlist reset", "success");
});

// ------------------------------------------------------------
// Boot: subscribe & render
// ------------------------------------------------------------
list.forEach(s => engine.subscribe(s));
render();
updateTopbar(account, lastPrices, engine);

engine.on("price", p => {
  lastPrices[p.symbol] = p.price;
  if (list.includes(p.symbol)) paint(p.symbol, engine.state[p.symbol]);
  updateTopbar(account, lastPrices, engine);
});

engine.on("candleUpdate", ({ symbol }) => {
  if (list.includes(symbol)) paint(symbol, engine.state[symbol]);
});

// Sparkline resize — repaint on window resize
let resizeTimer = null;
window.addEventListener("resize", () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    list.forEach(id => paint(id, engine.state[id]));
  }, 200);
});