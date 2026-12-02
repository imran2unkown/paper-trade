// ============================================================
// store.js — tiny namespaced localStorage wrapper
// ============================================================

const NS = "pt:";

export const store = {
  get(key, def) {
    try {
      const raw = localStorage.getItem(NS + key);
      return raw ? JSON.parse(raw) : def;
    } catch { return def; }
  },
  set(key, val) {
    try { localStorage.setItem(NS + key, JSON.stringify(val)); } catch {}
  },
  remove(key) { localStorage.removeItem(NS + key); },
  clear() {
    Object.keys(localStorage).forEach(k => { if (k.startsWith(NS)) localStorage.removeItem(k); });
  },
};