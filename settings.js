// ============================================================
// settings.js — settings page (API key, preferences, account)
// ============================================================

import { CONFIG } from "./config.js";
import { store } from "./store.js";
import { Account } from "./trade.js";
import { mountChrome, applyTheme, toast, fmt } from "./nav.js";

applyTheme();
mountChrome("settings");

const account = new Account();
const savedKey = store.get("finnhubKey", CONFIG.FINNHUB_KEY);

const page = document.createElement("div");
page.innerHTML = `
  <div class="page-head">
    <div>
      <h1>Settings</h1>
      <p class="page-sub">Manage your account, data feeds, and preferences.</p>
    </div>
  </div>

  <!-- API KEY CARD -->
  <div class="card" style="border-color: rgba(109,94,252,0.4);">
    <div class="card-title">
      <i class="fa-solid fa-key" style="color:var(--accent-2)"></i>
      API Key — Finnhub (Forex & Metals)
    </div>
    <p class="small muted" style="margin-bottom:14px">
      Crypto works out of the box via Binance's public feed — no key needed.
      To enable <b>live</b> forex and metals prices, paste a free Finnhub API key below.
      Get one in 30 seconds at
      <a href="https://finnhub.io/register" target="_blank" style="color:var(--accent-2)">finnhub.io/register</a>.
      Without a key, forex/metals run on a realistic simulator (shown as <span class="feed-badge sim">SIM</span>).
    </p>
    <div class="field-row" style="max-width:520px">
      <label>Finnhub API Key</label>
      <div style="display:flex;gap:8px">
        <input class="input" id="fhKey" type="text" placeholder="paste your API key here…" value="${savedKey}" style="flex:1;font-family:var(--mono)" />
        <button class="btn-ghost" id="toggleKeyBtn" title="Show / hide"><i class="fa-solid fa-eye" id="toggleKeyIcon"></i></button>
      </div>
    </div>
    <div class="btn-row">
      <button class="btn-primary" id="saveKeyBtn"><i class="fa-solid fa-floppy-disk"></i> Save Key</button>
      <button class="btn-ghost" id="testKeyBtn"><i class="fa-solid fa-vial"></i> Test Key</button>
      <button class="btn-ghost danger" id="clearKeyBtn"><i class="fa-solid fa-xmark"></i> Clear Key</button>
    </div>
    <div id="keyStatus" style="margin-top:12px;font-size:13px"></div>
    <div class="kv-list" style="margin-top:16px">
      <div><span>Crypto feed</span><b>Binance WebSocket (public, live)</b></div>
      <div><span>Forex/Metals feed</span><b id="fxFeedStatus">${savedKey ? "Finnhub (live)" : "Simulated (add key for live)"}</b></div>
    </div>
  </div>

  <div class="grid-2">
    <div class="card">
      <div class="card-title">Account</div>
      <div class="kv-list">
        <div><span>Starting balance</span><b>$${fmt(account.startBalance)}</b></div>
        <div><span>Current balance</span><b>$${fmt(account.balance)}</b></div>
        <div><span>Open positions</span><b>${account.positions.length}</b></div>
        <div><span>Pending orders</span><b>${account.pending.length}</b></div>
        <div><span>Closed trades</span><b>${account.history.length}</b></div>
      </div>
      <div class="btn-row">
        <button class="btn-ghost" id="depositBtn"><i class="fa-solid fa-plus"></i> Deposit</button>
        <button class="btn-ghost danger" id="resetBtn"><i class="fa-solid fa-rotate-left"></i> Reset Account</button>
        <button class="btn-ghost danger" id="wipeBtn"><i class="fa-solid fa-trash"></i> Wipe All Data</button>
      </div>
    </div>
    <div class="card">
      <div class="card-title">Preferences</div>
      <div class="kv-list">
        <div><span>Theme</span>
          <button class="select-sm" id="themeBtn">${store.get("theme", "dark") === "dark" ? "Dark" : "Light"}</button>
        </div>
        <div><span>Alert sound</span>
          <label class="switch"><input type="checkbox" id="soundToggle" ${store.get("alertSound", CONFIG.ALERT_SOUND) ? "checked" : ""} /><span></span></label>
        </div>
        <div><span>Default leverage</span>
          <select id="levSelect" class="select-sm">
            ${[1,2,5,10,20,50,100].map(l => `<option value="${l}" ${l === store.get("defaultLeverage", CONFIG.DEFAULT_LEVERAGE) ? "selected" : ""}>${l}x</option>`).join("")}
          </select>
        </div>
      </div>
      <p class="small muted" style="margin-top:12px">All data is stored locally in your browser. Nothing is sent to any server.</p>
    </div>
  </div>

  <div class="card">
    <div class="card-title">About</div>
    <div class="kv-list">
      <div><span>Version</span><b>1.0.0</b></div>
      <div><span>Storage</span><b>localStorage (browser)</b></div>
      <div><span>Purpose</span><b>Paper trading / simulation only</b></div>
    </div>
    <p class="small muted" style="margin-top:10px">PaperTrade is a simulation platform. No real money is involved. Market data is provided for educational purposes.</p>
  </div>
`;
document.querySelector(".page-content").appendChild(page);

// ---- API key: show / hide ----
const fhKeyInput = document.getElementById("fhKey");
const toggleKeyIcon = document.getElementById("toggleKeyIcon");
document.getElementById("toggleKeyBtn").addEventListener("click", () => {
  if (fhKeyInput.type === "password") {
    fhKeyInput.type = "text";
    toggleKeyIcon.className = "fa-solid fa-eye-slash";
  } else {
    fhKeyInput.type = "password";
    toggleKeyIcon.className = "fa-solid fa-eye";
  }
});

// ---- Save key ----
document.getElementById("saveKeyBtn").addEventListener("click", () => {
  const key = fhKeyInput.value.trim();
  store.set("finnhubKey", key);
  document.getElementById("fxFeedStatus").textContent = key ? "Finnhub (live)" : "Simulated (add key for live)";
  const status = document.getElementById("keyStatus");
  status.innerHTML = `<span class="up"><i class="fa-solid fa-circle-check"></i> Key saved. Reloading to apply…</span>`;
  toast("API key saved", "success");
  setTimeout(() => location.reload(), 900);
});

// ---- Test key ----
document.getElementById("testKeyBtn").addEventListener("click", async () => {
  const key = fhKeyInput.value.trim();
  const status = document.getElementById("keyStatus");
  if (!key) { status.innerHTML = `<span class="down"><i class="fa-solid fa-circle-xmark"></i> Enter a key first.</span>`; return; }
  status.innerHTML = `<span class="muted"><i class="fa-solid fa-spinner fa-spin"></i> Testing…</span>`;
  try {
    const res = await fetch(`https://finnhub.io/api/v1/quote?symbol=OANDA:EUR_USD&token=${encodeURIComponent(key)}`);
    if (!res.ok) throw new Error("HTTP " + res.status);
    const q = await res.json();
    if (q && (q.c || q.d)) {
      status.innerHTML = `<span class="up"><i class="fa-solid fa-circle-check"></i> Key valid. EUR/USD ≈ ${q.c}</span>`;
    } else if (q && q.error) {
      status.innerHTML = `<span class="down"><i class="fa-solid fa-circle-xmark"></i> ${q.error}</span>`;
    } else {
      status.innerHTML = `<span class="down"><i class="fa-solid fa-circle-xmark"></i> Key rejected or no data returned.</span>`;
    }
  } catch (e) {
    status.innerHTML = `<span class="down"><i class="fa-solid fa-circle-xmark"></i> ${e.message}</span>`;
  }
});

// ---- Clear key ----
document.getElementById("clearKeyBtn").addEventListener("click", () => {
  if (!confirm("Clear the saved API key?")) return;
  store.set("finnhubKey", "");
  fhKeyInput.value = "";
  document.getElementById("fxFeedStatus").textContent = "Simulated (add key for live)";
  document.getElementById("keyStatus").innerHTML = `<span class="muted"><i class="fa-solid fa-circle-info"></i> Key cleared. Reload to apply.</span>`;
  toast("Key cleared", "info");
});

// ---- Theme ----
document.getElementById("themeBtn").addEventListener("click", () => {
  const cur = document.documentElement.dataset.theme || "dark";
  const next = cur === "dark" ? "light" : "dark";
  document.documentElement.dataset.theme = next;
  store.set("theme", next);
  document.getElementById("themeBtn").textContent = next === "dark" ? "Dark" : "Light";
});

// ---- Sound ----
document.getElementById("soundToggle").addEventListener("change", e => {
  store.set("alertSound", e.target.checked);
  toast("Alert sound " + (e.target.checked ? "enabled" : "disabled"), "info");
});

// ---- Leverage default ----
document.getElementById("levSelect").addEventListener("change", e => {
  store.set("defaultLeverage", +e.target.value);
  toast("Default leverage set to " + e.target.value + "x", "success");
});

// ---- Deposit ----
document.getElementById("depositBtn").addEventListener("click", () => {
  const v = +prompt("Deposit amount (virtual $):", "10000");
  if (v > 0) {
    account.deposit(v);
    toast(`Deposited $${v.toLocaleString()}`, "success");
    setTimeout(() => location.reload(), 600);
  }
});

// ---- Reset ----
document.getElementById("resetBtn").addEventListener("click", () => {
  if (confirm("Reset account to $100,000? All positions and history will be cleared.")) {
    account.reset();
    toast("Account reset", "success");
    setTimeout(() => location.reload(), 600);
  }
});

// ---- Wipe all ----
document.getElementById("wipeBtn").addEventListener("click", () => {
  if (confirm("Wipe ALL data including settings, watchlist, and alerts? This cannot be undone.")) {
    store.clear();
    toast("All data wiped", "success");
    setTimeout(() => { location.href = "index.html"; }, 700);
  }
});