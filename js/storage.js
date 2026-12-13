// storage.js — entries, config, date math. Everything lives in localStorage.

const KEY = { CONFIG: "wg2_config", ENTRIES: "wg2_entries", MIGRATED: "wg2_migrated", BACKUP: "wg2_last_backup" };

// kind: "food" | "personal" come out of the weekly budget; "other" never does.
const DEFAULT_CONFIG = {
  weekStartDay: 1, // 0 = Sunday … 6 = Saturday
  splits: {
    food: { name: "Food and friends", cap: 600 },
    personal: { name: "Personal", cap: 400 },
  },
};
const DEFAULT_TAGS = {
  food: ["Canteen", "Eat out", "Delivery", "Friend"],
  personal: [],
  other: ["Protein", "Cosmetics"],
};

function readJSON(k, fallback) {
  try { const v = JSON.parse(localStorage.getItem(k)); return v ?? fallback; }
  catch { return fallback; }
}
function writeJSON(k, v) { localStorage.setItem(k, JSON.stringify(v)); }

// ── Config ──
function getConfig() {
  const c = readJSON(KEY.CONFIG, {});
  return {
    weekStartDay: Number.isInteger(c.weekStartDay) ? c.weekStartDay : DEFAULT_CONFIG.weekStartDay,
    splits: {
      food: { ...DEFAULT_CONFIG.splits.food, ...(c.splits?.food || {}) },
      personal: { ...DEFAULT_CONFIG.splits.personal, ...(c.splits?.personal || {}) },
    },
  };
}
function setConfig(cfg) { writeJSON(KEY.CONFIG, cfg); }
function weeklyCap(cfg = getConfig()) { return cfg.splits.food.cap + cfg.splits.personal.cap; }

// ── Entries ──
// { id, ts (ISO), amount, kind, tag, to }
function getEntries() { return readJSON(KEY.ENTRIES, []); }
function setEntries(list) { writeJSON(KEY.ENTRIES, list); }
function newId() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

function addEntry(e) {
  const list = getEntries();
  const rec = { id: newId(), ts: e.ts, amount: round2(e.amount), kind: e.kind, tag: e.tag || "", to: e.to || "" };
  list.push(rec); setEntries(list); return rec;
}
function updateEntry(id, patch) {
  const list = getEntries(); const i = list.findIndex(x => x.id === id);
  if (i === -1) return null;
  list[i] = { ...list[i], ...patch, amount: round2(patch.amount ?? list[i].amount) };
  setEntries(list); return list[i];
}
function deleteEntry(id) {
  const list = getEntries(); const i = list.findIndex(x => x.id === id);
  if (i === -1) return null;
  const [gone] = list.splice(i, 1); setEntries(list); return gone;
}
function restoreEntry(rec) { const list = getEntries(); list.push(rec); setEntries(list); }
function round2(n) { return Math.round(Number(n) * 100) / 100 || 0; }

// ── Date math (always local time) ──
function startOfDay(d) { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; }
function addDays(d, n) { const x = new Date(d); x.setDate(x.getDate() + n); return x; }
function sameDay(a, b) { return startOfDay(a).getTime() === startOfDay(b).getTime(); }
function weekStart(d, cfg = getConfig()) {
  const x = startOfDay(d);
  x.setDate(x.getDate() - ((x.getDay() - cfg.weekStartDay + 7) % 7));
  return x;
}
function entriesBetween(from, to) { // [from, to)
  const a = from.getTime(), b = to.getTime();
  return getEntries().filter(e => { const t = new Date(e.ts).getTime(); return t >= a && t < b; });
}
function entriesOnDay(d) {
  const s = startOfDay(d);
  return entriesBetween(s, addDays(s, 1)).sort((x, y) => new Date(x.ts) - new Date(y.ts));
}
function sum(list, pred = () => true) { return list.filter(pred).reduce((s, e) => s + e.amount, 0); }
const isWeekly = e => e.kind === "food" || e.kind === "personal";

// Budget for the week containing `d`
function weekBudget(d) {
  const cfg = getConfig();
  const ws = weekStart(d, cfg), we = addDays(ws, 7);
  const list = entriesBetween(ws, we);
  const food = sum(list, e => e.kind === "food");
  const personal = sum(list, e => e.kind === "personal");
  return {
    start: ws, end: we,
    food: { spent: food, cap: cfg.splits.food.cap, left: cfg.splits.food.cap - food, name: cfg.splits.food.name },
    personal: { spent: personal, cap: cfg.splits.personal.cap, left: cfg.splits.personal.cap - personal, name: cfg.splits.personal.name },
    spent: food + personal, cap: weeklyCap(cfg), left: weeklyCap(cfg) - food - personal,
  };
}

// Suggestions: most recently used first, defaults after
function recentValues(field, kind, limit = 8) {
  const seen = new Set(), out = [];
  const list = getEntries().slice().sort((a, b) => new Date(b.ts) - new Date(a.ts));
  for (const e of list) {
    if (kind && e.kind !== kind) continue;
    const v = (e[field] || "").trim();
    if (v && !seen.has(v.toLowerCase())) { seen.add(v.toLowerCase()); out.push(v); }
  }
  if (field === "tag") for (const t of DEFAULT_TAGS[kind] || []) {
    if (!seen.has(t.toLowerCase())) { seen.add(t.toLowerCase()); out.push(t); }
  }
  return out.slice(0, limit);
}

// ── One-time move from the first version of the app (wg_* keys) ──
function migrateOldData() {
  if (localStorage.getItem(KEY.MIGRATED)) return 0;
  let moved = 0;
  const oldCfg = readJSON("wg_config", null);
  if (oldCfg && Number.isInteger(oldCfg.weekStartDay) && !localStorage.getItem(KEY.CONFIG)) {
    setConfig({ ...DEFAULT_CONFIG, weekStartDay: oldCfg.weekStartDay });
  }
  const oldTxns = readJSON("wg_txns", []);
  if (Array.isArray(oldTxns) && oldTxns.length) {
    const list = getEntries();
    for (const t of oldTxns) {
      if (t.status !== "paid" || !(t.amount > 0)) continue;
      list.push({ id: "m" + (t.id || newId()), ts: t.date, amount: round2(t.amount), kind: "personal", tag: "", to: t.contactName && t.contactName !== "Unknown" ? t.contactName : "" });
      moved++;
    }
    setEntries(list);
  }
  localStorage.setItem(KEY.MIGRATED, "1");
  return moved;
}

// ── Backup ──
function getLastBackup() { const v = localStorage.getItem(KEY.BACKUP); return v ? new Date(v) : null; }
function setLastBackup(d) { localStorage.setItem(KEY.BACKUP, d.toISOString()); }
function exportData() {
  return JSON.stringify({ app: "tally", version: 2, config: getConfig(), entries: getEntries(), exportedAt: new Date().toISOString() }, null, 2);
}
function importData(json) {
  const d = JSON.parse(json);
  if (!Array.isArray(d.entries)) throw new Error("Not a Tally backup");
  if (d.config) setConfig({ ...getConfig(), ...d.config });
  setEntries(d.entries.filter(e => e && e.ts && e.amount > 0 && ["food", "personal", "other"].includes(e.kind)));
}
function resetAllData() { [KEY.CONFIG, KEY.ENTRIES].forEach(k => localStorage.removeItem(k)); }
