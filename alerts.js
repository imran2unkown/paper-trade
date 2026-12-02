// ============================================================
// alerts.js — price alerts page
// ============================================================

import { CONFIG, SYMBOLS } from "./config.js";
import { store } from "./store.js";
import { DataEngine } from "./data.js";
import { Account } from "./trade.js";
import { mountChrome, updateTopbar, applyTheme, toast } from "./nav.js";

applyTheme();
mountChrome("alerts");

const engine = new DataEngine();
engine.hookVisibility();
const account = new Account();
const lastPrices = {};

let alerts = store.get("alerts", []);

const page = document.createElement("div");
page.innerHTML = `
  <div class="page-head">
    <div>
      <h1>Price Alerts</h1>
      <p class="page-sub">Get notified the moment a symbol crosses your level.</p>
    </div>
  </div>
  <div class="grid-2">
    <div class="card">
      <div class="card-title">Create Alert</div>
      <div class="form-stack">
        <label>Symbol
          <select id="aSymbol" class="select-sm" style="width:100%">
            ${Object.values(SYMBOLS).map(s => `<option value="${s.id}">${s.name} — ${s.category}</option>`).join("")}
          </select>
        </label>
        <label>Condition
          <select id="aCond" class="select-sm" style="width:100%">
            <option value="above">Price rises above</option>
            <option value="below">Price falls below</option>
          </select>
        </label>
        <label>Target price
          <input id="aPrice" class="input" type="number" step="any" placeholder="0.00" />
        </label>
        <button class="btn-primary" id="addAlertBtn"><i class="fa-solid fa-plus"></i> Create Alert</button>
      </div>
    </div>
    <div class="card">
      <div class="card-title">Current Prices</div>
      <div class="alert-prices" id="curPrices"></div>
    </div>
  </div>
  <div class="card">
    <div class="card-title">Active Alerts <span class="muted" id="alertCount"></span></div>
    <div class="alerts-list" id="alertsList"></div>
  </div>
`;
document.querySelector(".page-content").appendChild(page);

const curPrices = document.getElementById("curPrices");
const alertsList = document.getElementById("alertsList");
const alertCount = document.getElementById("alertCount");

function renderPrices() {
  curPrices.innerHTML = Object.values(SYMBOLS).slice(0, 8).map(s => {
    const st = engine.state[s.id];
    const price = st?.price != null ? st.price.toFixed(s.precision) : "—";
    return `<div class="price-row"><span>${s.name}</span><span class="mono">${price}</span></div>`;
  }).join("");
}

function saveAlerts() { store.set("alerts", alerts); }

function renderAlerts() {
  const active = alerts.filter(a => !a.triggered).length;
  alertCount.textContent = alerts.length ? `(${active} active)` : "";
  if (!alerts.length) {
    alertsList.innerHTML = `<div class="empty-row">No alerts yet. Create one above.</div>`;
    return;
  }
  alertsList.innerHTML = alerts.map(a => {
    const meta = SYMBOLS[a.symbol];
    const st = engine.state[a.symbol];
    const price = st?.price;
    const dist = price != null ? Math.abs(price - a.price) / a.price * 100 : null;
    return `<div class="alert-item full ${a.triggered ? "triggered" : ""}">
      <div class="al-sym"><a href="app.html?sym=${encodeURIComponent(a.symbol)}">${meta?.name || a.symbol}</a></div>
      <div class="mono">${a.cond === "above" ? "▲" : "▼"} ${a.price}</div>
      <div class="muted">${a.triggered ? "Triggered " + new Date(a.triggeredAt).toLocaleTimeString() : "Active"}</div>
      <div class="al-dist muted">${dist != null && !a.triggered ? dist.toFixed(2) + "% away" : ""}</div>
      <button class="pos-action" data-del="${a.id}"><i class="fa-solid fa-trash"></i></button>
    </div>`;
  }).join("");

  alertsList.querySelectorAll("[data-del]").forEach(b => {
    b.addEventListener("click", () => {
      alerts = alerts.filter(a => a.id !== b.dataset.del);
      saveAlerts();
      renderAlerts();
    });
  });
}

document.getElementById("addAlertBtn").addEventListener("click", () => {
  const symbol = document.getElementById("aSymbol").value;
  const cond = document.getElementById("aCond").value;
  const price = parseFloat(document.getElementById("aPrice").value);
  if (!price || price <= 0) { toast("Enter a valid price", "error"); return; }
  alerts.push({ id: "a_" + Date.now(), symbol, cond, price, created: Date.now(), triggered: false });
  saveAlerts();
  renderAlerts();
  document.getElementById("aPrice").value = "";
  toast("Alert created", "success");
});

let audioCtx = null;
function playBeep() {
  const enabled = store.get("alertSound", CONFIG.ALERT_SOUND);
  if (!enabled) return;
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const o = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    o.connect(g); g.connect(audioCtx.destination);
    o.frequency.value = 880;
    g.gain.setValueAtTime(0.12, audioCtx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.4);
    o.start(); o.stop(audioCtx.currentTime + 0.4);
  } catch {}
}

Object.keys(SYMBOLS).forEach(s => engine.subscribe(s));
renderAlerts();

engine.on("price", p => {
  lastPrices[p.symbol] = p.price;
  updateTopbar(account, lastPrices, engine);

  for (const a of alerts) {
    if (a.triggered || a.symbol !== p.symbol) continue;
    const hit = (a.cond === "above" && p.price >= a.price) || (a.cond === "below" && p.price <= a.price);
    if (hit) {
      a.triggered = true;
      a.triggeredAt = Date.now();
      saveAlerts();
      const meta = SYMBOLS[a.symbol];
      toast(`🔔 ${meta.name} ${a.cond} ${a.price}!`, "success", { duration: 6000 });
      playBeep();
      renderAlerts();
    }
  }
});

setInterval(renderPrices, 1000);
setTimeout(renderPrices, 600);
setInterval(renderAlerts, 3000);
updateTopbar(account, lastPrices, engine);