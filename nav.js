// ============================================================
// nav.js — shared chrome (topbar, sidebar, mobile nav, toast)
// ============================================================

import { CONFIG, SYMBOLS } from "./config.js";
import { store } from "./store.js";

const PAGES = [
  { id: "paper",     href: "paper.html",     icon: "fa-flask",             label: "Paper Trading" },
  { id: "live",      href: "live.html",      icon: "fa-bolt",              label: "Live Trading", badge: true },
  { id: "watchlist", href: "watchlist.html", icon: "fa-list",              label: "Watchlist" },
  { id: "markets",   href: "markets.html",   icon: "fa-globe",             label: "Markets" },
  { id: "history",   href: "history.html",   icon: "fa-clock-rotate-left", label: "History" },
  { id: "alerts",    href: "alerts.html",    icon: "fa-bell",              label: "Alerts" },
  { id: "settings",  href: "settings.html",  icon: "fa-gear",              label: "Settings" },
];

export function toast(msg, type = "info", opts = {}) {
  let root = document.getElementById("toastRoot");
  if (!root) {
    root = document.createElement("div");
    root.id = "toastRoot";
    root.className = "toast-root";
    document.body.appendChild(root);
  }
  const el = document.createElement("div");
  el.className = `toast ${type}`;
  const icon = type === "success" ? "fa-circle-check" : type === "error" ? "fa-circle-exclamation" : "fa-circle-info";
  el.innerHTML = `<i class="fa-solid ${icon}"></i><span>${msg}</span>`;
  root.appendChild(el);
  const dur = opts.duration || 3800;
  setTimeout(() => { el.style.opacity = "0"; el.style.transform = "translateY(10px)"; setTimeout(() => el.remove(), 300); }, dur);
}

export function applyTheme() {
  const saved = store.get("theme", "dark");
  document.documentElement.dataset.theme = saved;
}

export function mountChrome(activeId) {
  const body = document.body;
  body.classList.add("app-shell");

  const topbar = document.createElement("header");
  topbar.className = "topbar";
  topbar.innerHTML = `
    <div class="topbar-left">
      <a href="index.html" class="logo"><span class="logo-mark">◈</span><span class="logo-text">PaperTrade</span></a>
      <div class="sym-search">
        <i class="fa-solid fa-magnifying-glass"></i>
        <input id="symSearch" type="text" placeholder="Search symbol…" autocomplete="off" />
        <div id="symSearchResults" class="sym-results hidden"></div>
      </div>
    </div>
    <div class="topbar-center">
      <div class="acct-stat"><span class="as-label">Balance</span><span class="as-val mono" id="tBalance">—</span></div>
      <div class="acct-stat"><span class="as-label">Equity</span><span class="as-val mono" id="tEquity">—</span></div>
      <div class="acct-stat"><span class="as-label">P&L</span><span class="as-val mono" id="tPnl">—</span></div>
      <div class="acct-stat hide-sm"><span class="as-label">Free Margin</span><span class="as-val mono" id="tFreeMargin">—</span></div>
    </div>
    <div class="topbar-right">
      <div id="connStatus" class="conn-status"><span class="conn-dot"></span><span id="connText">Connecting</span></div>
      <button id="themeToggle" class="icon-btn" aria-label="Theme"><i class="fa-regular fa-moon"></i></button>
      <div class="user-menu">
        <button id="userBtn" class="icon-btn"><i class="fa-regular fa-circle-user"></i></button>
        <div id="userDropdown" class="dropdown hidden">
          <a href="settings.html"><i class="fa-solid fa-gear"></i> Account Settings</a>
          <a href="history.html"><i class="fa-solid fa-clock-rotate-left"></i> Trade History</a>
          <button data-act="reset"><i class="fa-solid fa-rotate-left"></i> Reset Account</button>
          <button data-act="deposit"><i class="fa-solid fa-plus"></i> Deposit Virtual Funds</button>
        </div>
      </div>
    </div>
  `;
  body.insertBefore(topbar, body.firstChild);

  const sidebar = document.createElement("aside");
  sidebar.className = "app-sidebar";
  sidebar.innerHTML = `<nav class="app-nav">
    ${PAGES.map(p => `<a href="${p.href}" class="app-nav-item ${p.id === activeId ? "active" : ""}">
      <i class="fa-solid ${p.icon}"></i><span>${p.label}</span>
      ${p.badge ? `<span style="margin-left:auto;width:6px;height:6px;border-radius:50%;background:#ff4d4f"></span>` : ""}
    </a>`).join("")}
  </nav>`;
  body.insertBefore(sidebar, topbar.nextSibling);

  let pageContent = document.querySelector(".page-content");
  if (!pageContent) {
    pageContent = document.createElement("div");
    pageContent.className = "page-content";
    const keep = new Set([topbar, sidebar]);
    const moved = [];
    Array.from(body.children).forEach(child => {
      if (keep.has(child)) return;
      if (child.id === "toastRoot") return;
      if (child.tagName === "SCRIPT") return;
      moved.push(child);
    });
    moved.forEach(m => pageContent.appendChild(m));
    body.appendChild(pageContent);
  }

  const mobileNav = document.createElement("nav");
  mobileNav.className = "mobile-nav";
  mobileNav.innerHTML = PAGES.slice(0, 5).map(p =>
    `<a href="${p.href}" class="${p.id === activeId ? "active" : ""}">
      <i class="fa-solid ${p.icon}"></i><span>${p.label}</span>
    </a>`
  ).join("");
  body.appendChild(mobileNav);

  if (!document.getElementById("toastRoot")) {
    const tr = document.createElement("div");
    tr.id = "toastRoot";
    tr.className = "toast-root";
    body.appendChild(tr);
  }

  document.getElementById("themeToggle").addEventListener("click", () => {
    const cur = document.documentElement.dataset.theme || "dark";
    const next = cur === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    store.set("theme", next);
  });

  const btn = document.getElementById("userBtn"), dd = document.getElementById("userDropdown");
  btn.addEventListener("click", e => { e.stopPropagation(); dd.classList.toggle("hidden"); });
  document.addEventListener("click", e => { if (!e.target.closest(".user-menu")) dd.classList.add("hidden"); });

  dd.addEventListener("click", async e => {
    const b = e.target.closest("button"); if (!b) return;
    const act = b.dataset.act;
    const { Account } = await import("./trade.js");
    if (act === "reset") {
      if (confirm("Reset account to $100,000? All positions and history will be cleared.")) {
        new Account().reset();
        toast("Account reset to $100,000", "success");
        setTimeout(() => location.reload(), 500);
      }
    } else if (act === "deposit") {
      const v = +prompt("Deposit amount (virtual $):", "10000");
      if (v > 0) {
        new Account().deposit(v);
        toast(`Deposited $${v.toLocaleString()}`, "success");
      }
    }
  });

  initSearch();
}

function initSearch() {
  const input = document.getElementById("symSearch");
  const results = document.getElementById("symSearchResults");
  if (!input || !results) return;
  input.addEventListener("input", () => {
    const q = input.value.trim().toLowerCase();
    if (!q) { results.classList.add("hidden"); return; }
    const matches = Object.values(SYMBOLS).filter(s =>
      s.name.toLowerCase().includes(q) || s.id.toLowerCase().includes(q)
    ).slice(0, 8);
    if (!matches.length) { results.classList.add("hidden"); return; }
    results.innerHTML = matches.map(s =>
      `<a href="paper.html?sym=${encodeURIComponent(s.id)}"><span>${s.name}</span><span class="muted">${s.category}</span></a>`
    ).join("");
    results.classList.remove("hidden");
  });
  document.addEventListener("click", e => {
    if (!e.target.closest(".sym-search")) results.classList.add("hidden");
  });
}

export function updateTopbar(account, prices, engine) {
  const set = (id, txt, cls) => { const el = document.getElementById(id); if (el) { el.textContent = txt; if (cls) el.className = cls; } };
  set("tBalance", "$" + fmt(account.balance, 2));
  const eq = account.getEquity(prices);
  set("tEquity", "$" + fmt(eq, 2));
  const pnl = account.getPnl(prices);
  set("tPnl", (pnl >= 0 ? "+" : "") + "$" + fmt(pnl, 2), "as-val mono " + (pnl >= 0 ? "up" : "down"));
  set("tFreeMargin", "$" + fmt(account.getFreeMargin(prices), 2));

  const anyLive = Object.values(engine.state).some(s => s.status === "live");
  const anyReconn = Object.values(engine.state).some(s => s.status === "reconnecting");
  const anySim = Object.values(engine.state).some(s => s.status === "simulated");
  const cs = document.getElementById("connStatus"), ct = document.getElementById("connText");
  if (cs && ct) {
    cs.className = "conn-status " + (anyReconn ? "reconnecting" : anyLive ? "live" : anySim ? "sim" : "");
    ct.textContent = anyReconn ? "Reconnecting" : anyLive ? "LIVE" : anySim ? "SIMULATED" : "Connecting";
  }
}

export const fmt = (n, d = 2) => {
  if (n == null || isNaN(n)) return "—";
  return Number(n).toLocaleString(undefined, { minimumFractionDigits: d, maximumFractionDigits: d });
};
export const fmtMoney = n => "$" + fmt(n, 2);
export const fmtPct = n => (n >= 0 ? "+" : "") + fmt(n, 2) + "%";