// app.js — Tally: Day / Month / Year views, add/edit sheet, settings.

const $ = id => document.getElementById(id);
const DAY_MS = 86400000;

// If a cached old page is paired with this newer script, reload once to fetch
// matching files instead of failing silently.
if (!$("fCats") || !$("payRow") || !$("btnUp")) {
  try {
    if (!sessionStorage.getItem("wg_reloaded")) { sessionStorage.setItem("wg_reloaded", "1"); location.reload(); }
  } catch { location.reload(); }
  throw new Error("Page and script versions differ; reloading");
}
try { sessionStorage.removeItem("wg_reloaded"); } catch {}

// ── Formatting ──
const fmt = n => {
  const neg = n < 0; const v = Math.abs(Math.round(n * 100) / 100);
  return (neg ? "−" : "") + "₹" + v.toLocaleString("en-IN", { maximumFractionDigits: 2 });
};
// The ₹ gets its own span so it renders in the system font
const money = n => {
  const neg = n < 0; const v = Math.abs(Math.round(n * 100) / 100);
  return `<span class="m">${neg ? "−" : ""}<span class="cur">₹</span>${v.toLocaleString("en-IN", { maximumFractionDigits: 2 })}</span>`;
};
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const today = () => startOfDay(new Date());
const thisYear = () => new Date().getFullYear();
const fmtDay = d => d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", ...(d.getFullYear() !== thisYear() && { year: "numeric" }) });
const fmtShort = d => d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
const fmtTime = d => d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
const weekdayLong = d => d.toLocaleDateString("en-IN", { weekday: "long" });
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const CHEV = `<svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg>`;
const REDUCED = matchMedia("(prefers-reduced-motion: reduce)").matches;
const kindName = (kind, cfg = getConfig()) => kind === "other" ? "Other" : cfg.splits[kind].name;

// ── State ──
let mode = "day";          // day | month | year
let cursor = today();      // the day being looked at (month/year use its month/year)
let lastToday = today();

// ── Navigation ──
function clampToToday(d) { return d > today() ? today() : d; }
function isCurrentPeriod() {
  const t = today();
  if (mode === "day") return sameDay(cursor, t);
  if (mode === "month") return cursor.getFullYear() === t.getFullYear() && cursor.getMonth() === t.getMonth();
  return cursor.getFullYear() === t.getFullYear();
}
function canGoNext() {
  const t = today();
  if (mode === "day") return cursor < t;
  if (mode === "month") return cursor.getFullYear() < t.getFullYear() || (cursor.getFullYear() === t.getFullYear() && cursor.getMonth() < t.getMonth());
  return cursor.getFullYear() < t.getFullYear();
}
function step(dir) {
  if (dir > 0 && !canGoNext()) return nudge(dir);
  const d = new Date(cursor);
  if (mode === "day") d.setDate(d.getDate() + dir);
  else if (mode === "month") { d.setDate(1); d.setMonth(d.getMonth() + dir); }
  else { d.setDate(1); d.setFullYear(d.getFullYear() + dir); }
  cursor = clampToToday(startOfDay(d));
  render(dir > 0 ? "slide-l" : "slide-r");
}
function nudge(dir) {
  if (REDUCED) return;
  $("view").animate([{ transform: "none" }, { transform: `translateX(${-dir * 14}px)` }, { transform: "none" }], { duration: 260, easing: "ease-out" });
}
function setMode(m, anim = "fade") { mode = m; render(anim); }
function openDay(d) { cursor = startOfDay(d); setMode("day"); }
function openMonth(y, m) {
  const t = today();
  // Opening the current month keeps today as the cursor; other months start on the 1st
  cursor = (y === t.getFullYear() && m === t.getMonth()) ? t : clampToToday(new Date(y, m, 1));
  setMode("month");
}

$("btnPrev").onclick = () => step(-1);
$("btnNext").onclick = () => step(1);
$("btnToday").onclick = () => { cursor = today(); render("fade"); };
$("btnUp").onclick = () => setMode(mode === "day" ? "month" : "year");
document.addEventListener("keydown", e => {
  if (openSheetEl || e.target.matches("input, select, textarea")) return;
  if (e.key === "ArrowLeft") step(-1);
  if (e.key === "ArrowRight") step(1);
});

// Swipe left/right to move through days, months, years
(() => {
  let x0 = null, y0 = 0;
  const v = $("view");
  v.addEventListener("touchstart", e => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
  v.addEventListener("touchend", e => {
    if (x0 === null) return;
    const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0;
    x0 = null;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) step(dx < 0 ? 1 : -1);
  }, { passive: true });
})();

// ── Render ──
function render(anim, flashId) {
  renderHeader();
  const v = $("view");
  v.innerHTML = mode === "day" ? dayHTML() : mode === "month" ? monthHTML() : yearHTML();
  if (anim && !REDUCED) { v.classList.remove("slide-l", "slide-r", "fade"); void v.offsetWidth; v.classList.add(anim); }
  if (anim) v.scrollTop = 0;
  if (flashId) {
    const row = v.querySelector(`[data-edit="${CSS.escape(flashId)}"]`);
    if (row) { row.classList.add("flash"); row.scrollIntoView({ block: "nearest", behavior: REDUCED ? "auto" : "smooth" }); }
  }
  const showAdd = mode === "day" && cursor <= today();
  $("btnAdd").classList.toggle("hide", !showAdd);
  $("addLabel").textContent = sameDay(cursor, today()) ? "Add" : "Add to " + fmtShort(cursor);
}

function renderHeader() {
  const t = today();
  const y = cursor.getFullYear();
  let up = "", main, sub = "";
  if (mode === "day") {
    up = MONTHS[cursor.getMonth()];
    main = sameDay(cursor, t) ? "Today" : sameDay(cursor, addDays(t, -1)) ? "Yesterday" : weekdayLong(cursor);
    sub = cursor.toLocaleDateString("en-IN", { day: "numeric", month: "long", ...(y !== thisYear() && { year: "numeric" }) });
    if (main === "Today" || main === "Yesterday") sub = weekdayLong(cursor) + ", " + sub;
  } else if (mode === "month") {
    up = String(y);
    main = MONTHS[cursor.getMonth()];
    sub = y !== thisYear() ? String(y) : "";
  } else {
    main = String(y);
  }
  $("upLabel").textContent = up;
  $("btnUp").classList.toggle("gone", mode === "year");
  $("btnUp").setAttribute("aria-label", up ? "Show " + up : "");
  $("titleMain").textContent = main;
  $("titleSub").textContent = sub;
  $("btnToday").hidden = isCurrentPeriod();
  $("btnNext").disabled = !canGoNext();
}

// ── Day: what's left this week, and the day's log ──
function dayHTML() {
  const list = entriesOnDay(cursor);
  const isToday = sameDay(cursor, today());
  const rows = list.slice().reverse().map(entryRowHTML).join("");
  return budgetCardHTML(cursor) +
    `<div class="log-head"><span>${isToday ? "Spent today" : "Spent"}</span><span class="log-total">${money(sum(list))}</span></div>` +
    `<div class="list">${rows || `<div class="empty">${isToday ? "Nothing yet today.<br>Tap <b>Add</b> when you spend." : "Nothing logged this day."}</div>`}</div>`;
}

function budgetCardHTML(d) {
  const wb = weekBudget(d);
  const t = today();
  const isCurrent = t >= wb.start && t < wb.end;
  const over = wb.left < 0;
  const label = over ? (isCurrent ? "Over budget this week" : "Over budget that week") : (isCurrent ? "Left this week" : "Left that week");

  const split = key => {
    const b = wb[key];
    const pct = b.cap > 0 ? Math.min(100, b.spent / b.cap * 100) : (b.spent > 0 ? 100 : 0);
    const o = b.left < 0;
    return `<div class="${key}">
      <div class="sp-name"><span class="dot"></span>${esc(b.name)}</div>
      <div class="sp-val${o ? " over" : ""}">${money(Math.abs(b.left))}<small>${o ? "over" : "left"}</small></div>
      <div class="track" role="progressbar" aria-label="${esc(b.name)} spent" aria-valuemin="0" aria-valuemax="${b.cap}" aria-valuenow="${b.spent}"><i style="width:${pct}%"></i></div>
    </div>`;
  };

  let foot;
  if (isCurrent) {
    const daysLeft = Math.round((wb.end - t) / DAY_MS);
    foot = wb.left > 0
      ? `About <b>${money(Math.floor(wb.left / daysLeft))}</b> a day · ${daysLeft === 1 ? "last day" : daysLeft + " days to go"}`
      : `Resets on ${weekdayLong(wb.end)}`;
  } else {
    foot = `${fmtShort(wb.start)} – ${fmtShort(addDays(wb.end, -1))}`;
  }

  return `<section class="card" aria-label="${label}">
    <div class="b-label">${label}</div>
    <div class="b-amt${over ? " over" : ""}">${money(Math.abs(wb.left))}</div>
    <div class="splits">${split("food")}${split("personal")}</div>
    <div class="b-foot">${foot}</div>
  </section>`;
}

function entryRowHTML(e) {
  const d = new Date(e.ts);
  const sub = [fmtTime(d), e.to].filter(Boolean).join(" · ");
  return `<button class="item" data-edit="${esc(e.id)}">
    <span class="dot ${e.kind}"></span>
    <span class="body"><div class="title">${esc(e.tag || kindName(e.kind))}</div><div class="sub">${esc(sub)}</div></span>
    <span class="amt">${money(e.amount)}</span>
  </button>`;
}

// ── Month: total, where it went, each day with spending ──
function monthHTML() {
  const cfg = getConfig();
  const y = cursor.getFullYear(), m = cursor.getMonth();
  const start = new Date(y, m, 1), end = new Date(y, m + 1, 1);
  const list = entriesBetween(start, end);
  const t = today();
  const isCurrent = t >= start && t < end;
  const total = sum(list);

  const hero = `<div class="p-hero">
    <div class="p-label">${isCurrent ? "Spent so far" : "Spent in " + MONTHS[m]}</div>
    <div class="p-amt">${money(total)}</div>
    ${mixHTML(list, cfg)}
  </div>`;
  if (!list.length) return hero + `<div class="list" style="margin-top:20px"><div class="empty">${start > t ? "This month hasn't started yet." : "Nothing logged in " + MONTHS[m] + "."}</div></div>`;

  // Days with spending, newest first, grouped by week
  const byDay = new Map();
  for (const e of list) {
    const k = startOfDay(new Date(e.ts)).getTime();
    byDay.set(k, (byDay.get(k) || 0) + e.amount);
  }
  const days = [...byDay.keys()].sort((a, b) => b - a);
  let html = "", curWeek = null, rows = "";
  const flush = () => { if (curWeek !== null) html += weekHeadHTML(new Date(curWeek)) + `<div class="list">${rows}</div>`; rows = ""; };
  for (const k of days) {
    const d = new Date(k);
    const ws = weekStart(d, cfg).getTime();
    if (curWeek !== ws) { flush(); curWeek = ws; }
    const isT = sameDay(d, t);
    rows += `<button class="item dayrow${isT ? " today" : ""}" data-day="${k}">
      <span class="dn">${d.getDate()}</span>
      <span class="body"><div class="title">${isT ? "Today" : weekdayLong(d)}</div></span>
      <span class="amt">${money(byDay.get(k))}</span>${CHEV}
    </button>`;
  }
  flush();
  return hero + html;
}

function weekHeadHTML(ws) {
  const wb = weekBudget(ws);
  return `<div class="wk"><span>${fmtShort(wb.start)} – ${fmtShort(addDays(wb.end, -1))}</span>
    <span><span class="wk-amt${wb.left < 0 ? " over" : ""}">${money(wb.spent)}</span> of ${money(wb.cap)}</span></div>`;
}

// One bar showing where the money went, with a short legend
function mixHTML(list, cfg) {
  const parts = [
    ["f", "food", cfg.splits.food.name, sum(list, e => e.kind === "food")],
    ["p", "personal", cfg.splits.personal.name, sum(list, e => e.kind === "personal")],
    ["o", "", "Other", sum(list, e => e.kind === "other")],
  ].filter(p => p[3] > 0);
  const total = parts.reduce((s, p) => s + p[3], 0);
  if (!total) return "";
  return `<div class="mix">
    <div class="mix-bar">${parts.map(p => `<i class="${p[0]}" style="flex:${p[3] / total}"></i>`).join("")}</div>
    <div class="mix-legend">${parts.map(p => `<span><span class="dot ${p[1]}"></span>${esc(p[2])} <b>${money(p[3])}</b></span>`).join("")}</div>
  </div>`;
}

// ── Year: total, where it went, each month with spending ──
function yearHTML() {
  const cfg = getConfig();
  const y = cursor.getFullYear();
  const list = entriesBetween(new Date(y, 0, 1), new Date(y + 1, 0, 1));
  const byMonth = Array(12).fill(0);
  for (const e of list) byMonth[new Date(e.ts).getMonth()] += e.amount;
  const t = today();
  const rows = byMonth.map((v, m) => ({ v, m })).filter(x => x.v > 0).reverse().map(x => {
    const isT = y === t.getFullYear() && x.m === t.getMonth();
    return `<button class="item" data-month="${x.m}">
      <span class="body"><div class="title">${MONTHS[x.m]}</div>${isT ? `<div class="sub">So far</div>` : ""}</span>
      <span class="amt">${money(x.v)}</span>${CHEV}
    </button>`;
  }).join("");
  return `<div class="p-hero">
      <div class="p-label">Spent in ${y}</div>
      <div class="p-amt">${money(sum(list))}</div>
      ${mixHTML(list, cfg)}
    </div>
    <div class="list" style="margin-top:20px">${rows || `<div class="empty">Nothing logged in ${y}.</div>`}</div>`;
}

// Taps inside the view
$("view").addEventListener("click", e => {
  const ed = e.target.closest("[data-edit]");
  if (ed) { const rec = getEntries().find(x => x.id === ed.dataset.edit); if (rec) openEntrySheet(rec); return; }
  const day = e.target.closest("[data-day]");
  if (day) { openDay(new Date(Number(day.dataset.day))); return; }
  const mo = e.target.closest("[data-month]");
  if (mo) openMonth(cursor.getFullYear(), Number(mo.dataset.month));
});

// ── Sheets ──
let openSheetEl = null;
function showSheet(el) {
  openSheetEl = el;
  el.style.transform = "";
  $("scrim").classList.add("show");
  el.classList.add("show");
  el.scrollTop = 0;
}
function closeSheet() {
  if (!openSheetEl) return;
  openSheetEl.classList.remove("show");
  openSheetEl.style.transform = "";
  $("scrim").classList.remove("show");
  if (document.activeElement) document.activeElement.blur();
  openSheetEl = null;
}
$("scrim").onclick = closeSheet;
document.querySelectorAll("[data-close]").forEach(b => b.onclick = closeSheet);
document.addEventListener("keydown", e => { if (e.key === "Escape") closeSheet(); });

// Drag a sheet down by its top bar to close it
document.querySelectorAll(".sheet").forEach(sheet => {
  const handle = sheet.querySelector(".sheet-top");
  if (!handle) return;
  let y0 = null, dy = 0;
  handle.addEventListener("touchstart", e => {
    if (e.target.closest("button")) return;
    y0 = e.touches[0].clientY; dy = 0; sheet.style.transition = "none";
  }, { passive: true });
  handle.addEventListener("touchmove", e => {
    if (y0 === null) return;
    dy = Math.max(0, e.touches[0].clientY - y0);
    sheet.style.transform = `translateY(${dy}px)`;
  }, { passive: true });
  handle.addEventListener("touchend", () => {
    if (y0 === null) return;
    y0 = null; sheet.style.transition = "";
    if (dy > 110) closeSheet(); else sheet.style.transform = "";
  });
});

// ── Add / edit ──
const form = { editing: null, day: null, cat: "food" };
let lastCat = "food";
const measure = document.createElement("canvas").getContext("2d");

function openEntrySheet(rec) {
  const cfg = getConfig();
  form.editing = rec || null;
  form.day = rec ? startOfDay(new Date(rec.ts)) : new Date(cursor);
  form.cat = rec ? rec.kind : lastCat;

  $("entryTitle").textContent = rec ? "Edit" : "Add";
  $("entrySub").textContent = sameDay(form.day, today()) ? "Today" : fmtDay(form.day);
  $("fAmount").value = rec ? String(rec.amount) : "";
  $("fTag").value = rec ? rec.tag : "";
  $("fTo").value = rec ? rec.to : "";
  const tm = rec ? new Date(rec.ts) : new Date();
  $("fTime").value = String(tm.getHours()).padStart(2, "0") + ":" + String(tm.getMinutes()).padStart(2, "0");
  $("cFoodName").textContent = cfg.splits.food.name;
  $("cPersonalName").textContent = cfg.splits.personal.name;

  $("payRow").hidden = !!rec;
  $("editRow").hidden = !rec;
  $("btnDelete").hidden = !rec;
  const showMore = !!(rec && rec.to);
  $("moreBox").hidden = !showMore;
  $("btnMore").hidden = showMore;

  syncForm();
  showSheet($("entrySheet"));
  if (!rec) $("fAmount").focus(); // must be in the tap handler for iOS to raise the keyboard
}

function formAmount() { const n = parseFloat($("fAmount").value); return n > 0 ? Math.round(n * 100) / 100 : 0; }

// Size the amount input to its text so "₹ 120" sits centred as one unit
function sizeAmount() {
  const inp = $("fAmount");
  const text = inp.value || inp.placeholder;
  const size = text.length > 7 ? 42 : text.length > 5 ? 52 : 64;
  inp.style.fontSize = size + "px";
  $("fCur").style.fontSize = Math.round(size * 0.5) + "px";
  const cs = getComputedStyle(inp);
  measure.font = `${cs.fontWeight} ${size}px ${cs.fontFamily}`;
  inp.style.width = Math.ceil(measure.measureText(text).width + 6) + "px";
}

function syncForm() {
  document.querySelectorAll("#fCats .cat").forEach(b => {
    const on = b.dataset.cat === form.cat;
    b.classList.toggle("on", on);
    b.setAttribute("aria-checked", on);
  });
  // What would be left in each budget after this amount (an edited entry is put back first)
  const wb = weekBudget(form.day);
  const inWeek = form.editing && wb.start <= new Date(form.editing.ts) && new Date(form.editing.ts) < wb.end;
  const amt = formAmount();
  ["food", "personal"].forEach(k => {
    const left = wb[k].left + (inWeek && form.editing.kind === k ? form.editing.amount : 0) - (form.cat === k ? amt : 0);
    $(k === "food" ? "cFoodLeft" : "cPersonalLeft").innerHTML = left < 0 ? `<span class="over">${money(-left)} over</span>` : `${money(left)} left`;
  });
  chipsInto("fTagChips", recentValues("tag", form.cat, 6), $("fTag"));
  chipsInto("fToChips", recentValues("to", null, 6), $("fTo"));
  sizeAmount();
}

function chipsInto(id, values, input) {
  const cur = input.value.trim().toLowerCase();
  $(id).innerHTML = values.map(v => `<button type="button" class="chip${v.toLowerCase() === cur ? " on" : ""}" data-v="${esc(v)}">${esc(v)}</button>`).join("");
  $(id).onclick = e => {
    const c = e.target.closest(".chip"); if (!c) return;
    input.value = c.classList.contains("on") ? "" : c.dataset.v;
    syncForm();
  };
}

$("fAmount").addEventListener("input", () => {
  let v = $("fAmount").value.replace(",", ".").replace(/[^\d.]/g, "").replace(/^0+(?=\d)/, "");
  const i = v.indexOf(".");
  if (i !== -1) v = v.slice(0, i + 1) + v.slice(i + 1).replace(/\./g, "").slice(0, 2);
  $("fAmount").value = v.slice(0, 9);
  syncForm();
});
$("fAmount").addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); $("fTag").focus(); } });
$("fTag").addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); e.target.blur(); } });
$("fTo").addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); e.target.blur(); } });
$("fTag").addEventListener("input", syncForm);
$("fTo").addEventListener("input", syncForm);
document.querySelectorAll("#fCats .cat").forEach(b => b.onclick = () => {
  if (form.cat === b.dataset.cat) return;
  const wasOther = form.cat === "other", isOther = b.dataset.cat === "other";
  form.cat = b.dataset.cat;
  if (!form.editing && wasOther !== isOther) $("fTag").value = ""; // tags differ between budget and other
  syncForm();
});
$("btnMore").onclick = () => { $("btnMore").hidden = true; $("moreBox").hidden = false; $("fTo").focus(); };

// Read the sheet into entry fields; shakes the amount and returns null if it's empty
function collectForm() {
  const amount = formAmount();
  if (!amount) {
    $("fAmount").focus();
    if (!REDUCED) $("fAmountWrap").animate([{ transform: "translateX(-8px)" }, { transform: "translateX(8px)" }, { transform: "translateX(-4px)" }, { transform: "none" }], { duration: 300 });
    return null;
  }
  const [hh, mm] = ($("fTime").value || "12:00").split(":").map(Number);
  const when = new Date(form.day); when.setHours(hh || 0, mm || 0, 0, 0);
  lastCat = form.cat;
  return { ts: when.toISOString(), amount, kind: form.cat, tag: $("fTag").value.trim(), to: $("fTo").value.trim() };
}

// Short confirmation of what's left after logging
function loggedToast(prefix, data) {
  if (data.kind === "other") { toast(`${prefix} ${fmt(data.amount)}`); return; }
  const left = weekBudget(new Date(data.ts))[data.kind].left;
  const name = getConfig().splits[data.kind].name;
  toast(left < 0 ? `${prefix} · ${name} ${fmt(-left)} over` : `${prefix} · ${fmt(left)} left in ${name}`);
}

function save() {
  const data = collectForm();
  if (!data) return;
  const wasEdit = !!form.editing;
  const rec = wasEdit ? updateEntry(form.editing.id, data) : addEntry(data);
  closeSheet();
  const when = new Date(data.ts);
  if (mode !== "day" || !sameDay(cursor, when)) { cursor = startOfDay(when); mode = "day"; }
  render(null, rec && rec.id);
  if (wasEdit) toast("Saved"); else loggedToast("Logged", data);
}
$("btnLogOnly").onclick = save;
$("btnSaveEdit").onclick = save;
$("btnScanPay").onclick = () => { const data = collectForm(); if (data) startScanPay(data); };

$("btnDelete").onclick = () => {
  if (!form.editing) return;
  const gone = deleteEntry(form.editing.id);
  closeSheet(); render();
  if (gone) toast(`Deleted ${fmt(gone.amount)}`, "Undo", () => { restoreEntry(gone); render(null, gone.id); });
};
$("btnAdd").onclick = () => openEntrySheet(null);

// ── Settings ──
function openSettings() {
  const cfg = getConfig();
  $("sFoodName").value = cfg.splits.food.name;
  $("sFoodCap").value = cfg.splits.food.cap;
  $("sPersonalName").value = cfg.splits.personal.name;
  $("sPersonalCap").value = cfg.splits.personal.cap;
  $("sWeekStart").value = String(cfg.weekStartDay);
  settingsTotal();
  backupNote();
  showSheet($("settingsSheet"));
}
function backupNote() {
  const last = getLastBackup();
  $("sBackupNote").textContent = (last ? `Last backup ${relDays(last)}. ` : "Not backed up yet. ") + "Your data lives only on this phone.";
}
function relDays(d) {
  const n = Math.round((today() - startOfDay(d)) / DAY_MS);
  return n <= 0 ? "today" : n === 1 ? "yesterday" : n + " days ago";
}
function settingsTotal() {
  $("sTotal").innerHTML = money((Number($("sFoodCap").value) || 0) + (Number($("sPersonalCap").value) || 0));
}
["sFoodCap", "sPersonalCap"].forEach(id => $(id).addEventListener("input", settingsTotal));
$("btnSettings").onclick = openSettings;
$("btnSaveSettings").onclick = () => {
  const cfg = getConfig();
  cfg.splits.food = { name: $("sFoodName").value.trim() || "Food and friends", cap: Math.max(0, Math.round(Number($("sFoodCap").value) || 0)) };
  cfg.splits.personal = { name: $("sPersonalName").value.trim() || "Personal", cap: Math.max(0, Math.round(Number($("sPersonalCap").value) || 0)) };
  cfg.weekStartDay = Number($("sWeekStart").value);
  setConfig(cfg);
  closeSheet(); render(); toast("Saved");
};
$("btnExport").onclick = () => {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([exportData()], { type: "application/json" }));
  const t = today();
  a.download = `tally-backup-${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  setLastBackup(new Date());
  backupNote();
};
$("btnImport").onclick = () => $("fileImport").click();
$("fileImport").onchange = e => {
  const f = e.target.files[0]; if (!f) return;
  const r = new FileReader();
  r.onload = () => {
    try { importData(r.result); closeSheet(); render("fade"); toast("Backup restored"); }
    catch { toast("That file isn't a Tally backup"); }
  };
  r.readAsText(f); e.target.value = "";
};
$("btnErase").onclick = () => {
  if (!confirm("Erase all entries and settings? This can't be undone.")) return;
  resetAllData(); closeSheet(); render("fade"); toast("All data erased");
};

// ── Toast ──
let toastTimer = null;
function toast(msg, actionLabel, action) {
  $("toastMsg").textContent = msg;
  const b = $("toastAction");
  b.hidden = !actionLabel;
  if (actionLabel) { b.textContent = actionLabel; b.onclick = () => { action(); hideToast(); }; }
  $("toast").classList.add("show");
  clearTimeout(toastTimer); toastTimer = setTimeout(hideToast, actionLabel ? 5000 : 2400);
}
function hideToast() { $("toast").classList.remove("show"); }

// ── Coming back to the app (maybe on a new day) ──
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "visible") return;
  const t = today();
  if (!sameDay(t, lastToday)) { if (sameDay(cursor, lastToday)) cursor = t; lastToday = t; }
  if (!openSheetEl) render();
});

// ── Init ──
if ("serviceWorker" in navigator) window.addEventListener("load", () => navigator.serviceWorker.register("service-worker.js").catch(() => {}));
const moved = migrateOldData();
render("fade");
if (moved) toast(`Moved ${moved} old payment${moved === 1 ? "" : "s"} into ${getConfig().splits.personal.name}`);
