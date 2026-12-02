// ============================================================
// history.js — trade history page
// ============================================================

import { SYMBOLS } from "./config.js";
import { DataEngine } from "./data.js";
import { Account } from "./trade.js";
import { mountChrome, updateTopbar, applyTheme, toast, fmt } from "./nav.js";

applyTheme();
mountChrome("history");

const engine = new DataEngine();
engine.hookVisibility();
const account = new Account();
const lastPrices = {};

const stats = account.stats();

const page = document.createElement("div");
page.innerHTML = `
  <div class="page-head">
    <div>
      <h1>Trade History</h1>
      <p class="page-sub">Every closed trade, performance stats, and your journal.</p>
    </div>
    <div class="head-actions">
      <button class="btn-ghost" id="exportBtn"><i class="fa-solid fa-download"></i> Export CSV</button>
    </div>
  </div>
  <div class="stat-strip">
    <div class="stat-cell"><span>Total Trades</span><b>${account.history.length}</b></div>
    <div class="stat-cell"><span>Win Rate</span><b class="${stats.winRate >= 50 ? "up" : "down"}">${stats.winRate.toFixed(1)}%</b></div>
    <div class="stat-cell"><span>Avg Win</span><b class="up">$${fmt(stats.avgWin)}</b></div>
    <div class="stat-cell"><span>Avg Loss</span><b class="down">$${fmt(stats.avgLoss)}</b></div>
    <div class="stat-cell"><span>Profit Factor</span><b>${isFinite(stats.profitFactor) ? stats.profitFactor.toFixed(2) : "∞"}</b></div>
    <div class="stat-cell"><span>Max Drawdown</span><b class="down">${stats.maxDD.toFixed(1)}%</b></div>
    <div class="stat-cell"><span>Best Trade</span><b class="up">$${fmt(stats.best)}</b></div>
    <div class="stat-cell"><span>Worst Trade</span><b class="down">$${fmt(stats.worst)}</b></div>
  </div>
  <div class="card">
    <div class="filters-row">
      <button class="chip active" data-reason="all">All</button>
      <button class="chip" data-reason="manual">Manual</button>
      <button class="chip" data-reason="tp">Take Profit</button>
      <button class="chip" data-reason="sl">Stop Loss</button>
      <button class="chip" data-reason="liquidation">Liquidation</button>
    </div>
    <div class="history-table">
      <table class="data-table">
        <thead><tr>
          <th>Closed</th><th>Symbol</th><th>Side</th><th>Size</th><th>Entry</th><th>Exit</th><th>P&L</th><th>Reason</th>
        </tr></thead>
        <tbody id="histBody"></tbody>
      </table>
    </div>
  </div>
`;
document.querySelector(".page-content").appendChild(page);

const histBody = document.getElementById("histBody");
let reasonFilter = "all";

function renderTable() {
  const rows = account.history.filter(h => reasonFilter === "all" || h.reason === reasonFilter);
  if (!rows.length) {
    histBody.innerHTML = `<tr><td colspan="8"><div class="empty-row">No trades yet. Head to the terminal to place your first trade.</div></td></tr>`;
    return;
  }
  histBody.innerHTML = rows.map(h => {
    const meta = SYMBOLS[h.symbol] || { precision: 2, name: h.symbol };
    return `<tr>
      <td>${new Date(h.closed).toLocaleString()}</td>
      <td class="name">${meta.name}</td>
      <td><span class="side-tag ${h.side}">${h.side.toUpperCase()}</span></td>
      <td>${h.size}</td>
      <td>${h.entry.toFixed(meta.precision)}</td>
      <td>${h.exit.toFixed(meta.precision)}</td>
      <td class="${h.pnl >= 0 ? "up" : "down"}">${h.pnl >= 0 ? "+" : ""}$${fmt(h.pnl)}</td>
      <td><span class="reason-chip ${h.reason}">${h.reason}</span></td>
    </tr>`;
  }).join("");
}

document.querySelector(".filters-row").addEventListener("click", e => {
  const b = e.target.closest("[data-reason]");
  if (!b) return;
  reasonFilter = b.dataset.reason;
  document.querySelectorAll(".filters-row .chip").forEach(x => x.classList.toggle("active", x === b));
  renderTable();
});

document.getElementById("exportBtn").addEventListener("click", () => {
  if (!account.history.length) { toast("No trades to export", "info"); return; }
  const header = ["closed", "symbol", "side", "size", "entry", "exit", "pnl", "reason"];
  const lines = [header.join(",")];
  for (const h of account.history) {
    lines.push([new Date(h.closed).toISOString(), h.symbol, h.side, h.size, h.entry, h.exit, h.pnl.toFixed(2), h.reason].join(","));
  }
  const blob = new Blob([lines.join("\n")], { type: "text/csv" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `papertrade-history-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
  toast("CSV exported", "success");
});

renderTable();

const need = new Set(account.positions.map(p => p.symbol));
need.forEach(s => engine.subscribe(s));
engine.on("price", p => {
  lastPrices[p.symbol] = p.price;
  updateTopbar(account, lastPrices, engine);
});
updateTopbar(account, lastPrices, engine);