// ============================================================
// markets.js — markets page controller
// ============================================================

import { SYMBOLS } from "./config.js";
import { DataEngine } from "./data.js";
import { Account } from "./trade.js";
import { mountChrome, updateTopbar, applyTheme } from "./nav.js";

applyTheme();
mountChrome("markets");

const engine = new DataEngine();
engine.hookVisibility();
const account = new Account();
const lastPrices = {};

// ------------------------------------------------------------
// Page markup
// ------------------------------------------------------------
const page = document.createElement("div");
page.innerHTML = `
  <div class="page-head">
    <div>
      <h1>Markets</h1>
      <p class="page-sub">Browse every available instrument and market overview.</p>
    </div>
  </div>

  <div class="grid-2">
    <div class="card">
      <div class="card-title">Currency Strength <span class="muted">majors</span></div>
      <div class="strength-grid" id="strengthGrid"></div>
    </div>
    <div class="card">
      <div class="card-title">Trading Sessions</div>
      <div class="sessions-grid" id="sessionsGrid"></div>
    </div>
  </div>

  <div class="card">
    <div class="card-title">All Instruments <span class="muted" id="instCount"></span></div>
    <div class="filters-row" id="filterRow">
      <button class="chip active" data-f="all">All</button>
      <button class="chip" data-f="Crypto">Crypto</button>
      <button class="chip" data-f="Forex">Forex</button>
      <button class="chip" data-f="Metals">Metals</button>
    </div>
    <div style="overflow-x:auto">
      <table class="data-table">
        <thead>
          <tr>
            <th>Symbol</th>
            <th>Name</th>
            <th>Category</th>
            <th>Price</th>
            <th>Change</th>
            <th>Feed</th>
            <th></th>
          </tr>
        </thead>
        <tbody id="instBody"></tbody>
      </table>
    </div>
  </div>

  <div class="card">
    <div class="card-title">Demo Leaderboard <span class="muted">simulated traders</span></div>
    <div class="leaderboard" id="leaderboard"></div>
  </div>
`;
document.querySelector(".page-content").appendChild(page);

// ------------------------------------------------------------
// Currency strength
// ------------------------------------------------------------
const CURRENCIES = ["USD", "EUR", "GBP", "JPY", "AUD", "CAD", "CHF", "NZD"];
const strengthGrid = document.getElementById("strengthGrid");
strengthGrid.innerHTML = CURRENCIES.map(c =>
  `<div class="strength-cell" data-cur="${c}">
    <div class="sc-cur">${c}</div>
    <div class="sc-val" data-val>—</div>
  </div>`
).join("");

function computeStrength() {
  const scores = Object.fromEntries(CURRENCIES.map(c => [c, 0]));
  const fxPairs = Object.values(SYMBOLS).filter(
    s => s.category === "Forex" && s.name.includes("/")
  );
  let count = 0;
  for (const p of fxPairs) {
    const st = engine.state[p.id];
    if (!st || st.changePct == null) continue;
    const [base, quote] = p.name.split("/");
    if (!(base in scores) || !(quote in scores)) continue;
    scores[base] += st.changePct;
    scores[quote] -= st.changePct;
    count++;
  }
  if (count) for (const c of CURRENCIES) scores[c] /= count;

  const vals = Object.values(scores);
  const max = Math.max(...vals.map(Math.abs)) || 1;

  for (const c of CURRENCIES) {
    const cell = strengthGrid.querySelector(`[data-cur="${c}"]`);
    const val = cell.querySelector("[data-val]");
    const s = scores[c];
    const intensity = Math.min(1, Math.abs(s) / max);
    cell.style.background = s >= 0
      ? `rgba(0,230,118,${(0.08 + intensity * 0.35).toFixed(2)})`
      : `rgba(255,77,79,${(0.08 + intensity * 0.35).toFixed(2)})`;
    val.textContent = (s >= 0 ? "+" : "") + s.toFixed(2) + "%";
    val.className = "sc-val " + (s >= 0 ? "up" : "down");
  }
}

// ------------------------------------------------------------
// Trading sessions
// ------------------------------------------------------------
const SESSIONS = [
  { name: "Sydney",   open: 21, close: 6  },
  { name: "Tokyo",    open: 0,  close: 9  },
  { name: "London",   open: 7,  close: 16 },
  { name: "New York", open: 12, close: 21 },
];
const sessionsGrid = document.getElementById("sessionsGrid");

function renderSessions() {
  const h = new Date().getUTCHours();
  sessionsGrid.innerHTML = SESSIONS.map(s => {
    const isOpen = s.open < s.close
      ? (h >= s.open && h < s.close)
      : (h >= s.open || h < s.close);
    return `<div class="session-cell ${isOpen ? "open" : "closed"}">
      <div class="ses-name">${s.name}</div>
      <div class="st">${isOpen ? "● OPEN" : "○ CLOSED"}</div>
      <div class="ses-hours">${String(s.open).padStart(2, "0")}:00–${String(s.close).padStart(2, "0")}:00 UTC</div>
    </div>`;
  }).join("");
}
renderSessions();
setInterval(renderSessions, 60000);

// ------------------------------------------------------------
// Instruments table
// ------------------------------------------------------------
const instBody = document.getElementById("instBody");
const instCount = document.getElementById("instCount");
let filter = "all";

function renderInst() {
  const all = Object.values(SYMBOLS);
  const rows = all.filter(s => filter === "all" || s.category === filter);
  instCount.textContent = `${rows.length} instruments`;
  instBody.innerHTML = rows.map(s => `
    <tr data-sym="${s.id}">
      <td class="mono">${s.id}</td>
      <td class="name">${s.name}</td>
      <td>${s.category}</td>
      <td class="mono" data-price>—</td>
      <td class="mono" data-chg>—</td>
      <td><span class="feed-badge" data-feed>—</span></td>
      <td><a href="app.html?sym=${encodeURIComponent(s.id)}" class="mini-link">Trade →</a></td>
    </tr>
  `).join("");
  rows.forEach(s => paint(s.id));
}

function paint(id) {
  const st = engine.state[id];
  const row = instBody.querySelector(`[data-sym="${id}"]`);
  if (!st || !row) return;
  const meta = SYMBOLS[id];

  if (st.price != null) {
    row.querySelector("[data-price]").textContent = st.price.toFixed(meta.precision);
  }
  const c = row.querySelector("[data-chg]");
  c.textContent = (st.changePct >= 0 ? "+" : "") + st.changePct.toFixed(2) + "%";
  c.className = "mono " + (st.changePct >= 0 ? "up" : "down");

  const f = row.querySelector("[data-feed]");
  f.textContent = st.status === "live" ? "LIVE"
    : st.status === "simulated" ? "SIM"
    : st.status.toUpperCase();
  f.className = "feed-badge " + (st.status === "live" ? "live" : "sim");
}

document.getElementById("filterRow").addEventListener("click", e => {
  const b = e.target.closest("[data-f]");
  if (!b) return;
  filter = b.dataset.f;
  document.querySelectorAll("#filterRow .chip").forEach(x =>
    x.classList.toggle("active", x === b)
  );
  renderInst();
});

// ------------------------------------------------------------
// Demo leaderboard
// ------------------------------------------------------------
const lb = document.getElementById("leaderboard");
const demoNames = [
  "AlphaWolf", "pipHunter", "CryptoQueen",
  "TrendRider", "ScalpKing", "TheBear", "You",
];

function renderLeaderboard() {
  const eq = account.getEquity(lastPrices);
  const myReturn = ((eq - account.startBalance) / account.startBalance) * 100;
  const entries = demoNames.map((n, i) => {
    if (n === "You") {
      return { name: n, ret: myReturn, trades: account.history.length, me: true };
    }
    // deterministic pseudo-random so numbers don't jump every tick
    const seed = (i * 9301 + 49297) % 233280;
    const rnd = seed / 233280;
    return { name: n, ret: (rnd - 0.4) * 60, trades: 20 + Math.floor(rnd * 80), me: false };
  });
  entries.sort((a, b) => b.ret - a.ret);
  lb.innerHTML = entries.map((e, i) => `
    <div class="lb-row ${e.me ? "me" : ""}">
      <span class="rank">#${i + 1}</span>
      <span class="lb-name">${e.name}${e.me ? " (you)" : ""}</span>
      <span class="mono ${e.ret >= 0 ? "up" : "down"}">${e.ret >= 0 ? "+" : ""}${e.ret.toFixed(2)}%</span>
      <span class="muted mono">${e.trades} trades</span>
    </div>
  `).join("");
}

// ------------------------------------------------------------
// Boot — subscribe to every symbol & wire live updates
// ------------------------------------------------------------
Object.keys(SYMBOLS).forEach(s => engine.subscribe(s));
renderInst();
renderLeaderboard();
updateTopbar(account, lastPrices, engine);

engine.on("price", p => {
  lastPrices[p.symbol] = p.price;
  paint(p.symbol);
  updateTopbar(account, lastPrices, engine);
});
engine.on("feedStatus", () => renderInst());

// refresh derived views periodically
setInterval(() => {
  computeStrength();
  renderLeaderboard();
}, 3000);
setTimeout(computeStrength, 1500);