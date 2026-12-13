// app.js — calendar log: Day / Month / Year views, add/edit sheet, settings.

const $ = id => document.getElementById(id);
const DAY_MS = 86400000;

const fmt = n => {
  const neg = n < 0; const v = Math.abs(Math.round(n * 100) / 100);
  return (neg ? "−" : "") + "₹" + v.toLocaleString("en-IN", { maximumFractionDigits: 2 });
};
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const today = () => startOfDay(new Date());
const fmtDay = d => d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", ...(d.getFullYear() !== new Date().getFullYear() && { year: "numeric" }) });
const fmtShort = d => d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
const fmtTime = d => d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const CHEV = `<svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg>`;

const kindName = (kind, cfg = getConfig()) => kind === "other" ? "Other" : cfg.splits[kind].name;

// ── State ──
let mode = "day";          // day | month | year
let cursor = today();      // the day being looked at (month/year use its month/year)
let lastToday = today();

// ── Navigation ──
function clampToToday(d) { return d > today() ? today() : d; }
function canGoNext() {
  const t = today();
  if (mode === "day") return cursor < t;
  if (mode === "month") return cursor.getFullYear() < t.getFullYear() || (cursor.getFullYear() === t.getFullYear() && cursor.getMonth() < t.getMonth());
  return cursor.getFullYear() < t.getFullYear();
}
function step(dir) {
  if (dir > 0 && !canGoNext()) return;
  const d = new Date(cursor);
  if (mode === "day") d.setDate(d.getDate() + dir);
  else if (mode === "month") { d.setDate(1); d.setMonth(d.getMonth() + dir); }
  else { d.setDate(1); d.setFullYear(d.getFullYear() + dir); }
  cursor = clampToToday(startOfDay(d));
  render(dir > 0 ? "slide-l" : "slide-r");
}
function setMode(m, anim = "fade") {
  mode = m;
  document.querySelectorAll("#modeSeg button").forEach(b => b.classList.toggle("on", b.dataset.mode === m));
  render(anim);
}
function openDay(d) { cursor = startOfDay(d); setMode("day"); }
function openMonth(y, m) { cursor = clampToToday(new Date(y, m, 1)); setMode("month"); }

$("btnPrev").onclick = () => step(-1);
$("btnNext").onclick = () => step(1);
$("btnTitle").onclick = () => { cursor = today(); render("fade"); };
document.querySelectorAll("#modeSeg button").forEach(b => b.onclick = () => setMode(b.dataset.mode));

// Swipe left/right to move through days, months, years
(() => {
  let x0 = null, y0 = 0;
  const v = $("view");
  v.addEventListener("touchstart", e => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
  v.addEventListener("touchend", e => {
    if (x0 === null) return;
    const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0;
    x0 = null;
    if (Math.abs(dx) > 60 && Math.abs(dy) < 45) step(dx < 0 ? 1 : -1);
  }, { passive: true });
})();

// ── Render ──
function render(anim) {
  renderTitle();
  const v = $("view");
  if (mode === "day") v.innerHTML = dayHTML();
  else if (mode === "month") v.innerHTML = monthHTML();
  else v.innerHTML = yearHTML();
  if (anim) { v.classList.remove("slide-l", "slide-r", "fade"); void v.offsetWidth; v.classList.add(anim); }
  if (anim) v.scrollTop = 0;

  const showAdd = mode === "day" && cursor <= today();
  $("btnAdd").classList.toggle("hide", !showAdd);
  $("addLabel").textContent = sameDay(cursor, today()) ? "Add" : "Add to " + fmtShort(cursor);
}

function renderTitle() {
  const t = today();
  let main, sub = "", isToday = false;
  if (mode === "day") {
    main = fmtDay(cursor);
    if (sameDay(cursor, t)) { sub = "Today"; isToday = true; }
    else if (sameDay(cursor, addDays(t, -1))) sub = "Yesterday";
    else sub = "Back to today";
  } else if (mode === "month") {
    main = MONTHS[cursor.getMonth()];
    sub = String(cursor.getFullYear());
  } else {
    main = String(cursor.getFullYear());
  }
  $("titleMain").textContent = main;
  $("titleSub").textContent = sub;
  $("titleSub").className = isToday ? "today" : "";
  $("btnNext").disabled = !canGoNext();
}

// ── Day view ──
function dayHTML() {
  const cfg = getConfig();
  const list = entriesOnDay(cursor);
  const total = sum(list);
  const weekly = sum(list, isWeekly);
  const other = total - weekly;
  const isToday = sameDay(cursor, today());

  const splitLine = total > 0 ? `<div class="hero-split">
      ${weekly > 0 ? `<span>From budget <b>${fmt(weekly)}</b></span>` : ""}
      ${other > 0 ? `<span>Other <b>${fmt(other)}</b></span>` : ""}
    </div>` : `<div class="hero-split"><span>Nothing spent${isToday ? " yet" : ""}</span></div>`;

  const hero = `<div class="hero">
    <div class="hero-label">${isToday ? "Spent today" : "Spent on " + cursor.toLocaleDateString("en-IN", { weekday: "long" })}</div>
    <div class="hero-amt">${fmt(total)}</div>
    ${splitLine}
  </div>`;

  const log = list.length
    ? `<div class="list">${list.slice().reverse().map(entryRowHTML).join("")}</div>`
    : `<div class="list"><div class="empty">${isToday ? "Tap Add when you spend something." : "Nothing logged on this day."}</div></div>`;

  return hero + weekCardHTML(cursor, cfg) +
    `<div class="section-label"><span>Log</span><span>${list.length ? list.length + (list.length === 1 ? " entry" : " entries") : ""}</span></div>` + log;
}

function weekCardHTML(d, cfg) {
  const wb = weekBudget(d);
  const t = today();
  const isCurrent = t >= wb.start && t < wb.end;
  const lastDay = addDays(wb.end, -1);
  const range = `${fmtShort(wb.start)} – ${fmtShort(lastDay)}`;
  const over = wb.left < 0;

  const bud = (key) => {
    const b = wb[key];
    const pct = b.cap > 0 ? Math.min(100, (b.spent / b.cap) * 100) : (b.spent > 0 ? 100 : 0);
    const o = b.left < 0;
    return `<div class="bud ${key}${o ? " over" : ""}">
      <div class="bud-top"><span class="dot"></span><span class="name">${esc(b.name)}</span>
        <span class="left${o ? " over" : ""}">${o ? fmt(-b.left) + " over" : fmt(b.left) + " left"}</span></div>
      <div class="track"><i style="width:${pct}%"></i></div>
      <div class="bud-sub">${fmt(b.spent)} of ${fmt(b.cap)} spent</div>
    </div>`;
  };

  let pace;
  if (isCurrent) {
    const daysLeft = Math.round((wb.end - t) / DAY_MS);
    const resetDay = wb.end.toLocaleDateString("en-IN", { weekday: "long" });
    pace = wb.left > 0
      ? `<span>About <b>${fmt(Math.floor(wb.left / daysLeft))}</b> a day</span><span>${daysLeft === 1 ? "last day" : daysLeft + " days left"}</span>`
      : `<span>Budget used up</span><span>Resets ${resetDay}</span>`;
  } else {
    pace = `<span>${range}</span><span>${over ? "Went over" : "Stayed within budget"}</span>`;
  }

  return `<div class="card">
    <div class="week-head">
      <span class="lbl">${over ? (isCurrent ? "Over budget this week" : "Over budget that week") : (isCurrent ? "Left this week" : "Left that week")}</span>
      <span class="val${over ? " over" : ""}">${over ? fmt(-wb.left) : fmt(wb.left)} <span class="of">of ${fmt(wb.cap)}</span></span>
    </div>
    ${bud("food")}${bud("personal")}
    <div class="pace">${pace}</div>
  </div>`;
}

function entryRowHTML(e) {
  const d = new Date(e.ts);
  const title = e.tag || kindName(e.kind);
  const bits = [fmtTime(d)];
  if (e.to) bits.push("to " + e.to);
  if (e.tag) bits.push(kindName(e.kind));
  return `<button class="item" data-edit="${esc(e.id)}">
    <span class="dot ${e.kind}"></span>
    <span class="body"><div class="title">${esc(title)}</div><div class="sub">${esc(bits.join(" · "))}</div></span>
    <span class="amt">${fmt(e.amount)}</span>
  </button>`;
}

// ── Month view ──
function monthHTML() {
  const cfg = getConfig();
  const y = cursor.getFullYear(), m = cursor.getMonth();
  const start = new Date(y, m, 1), end = new Date(y, m + 1, 1);
  const list = entriesBetween(start, end);
  const t = today();
  const isCurrent = t >= start && t < end;

  const hero = `<div class="hero">
    <div class="hero-label">${isCurrent ? "Spent so far this month" : "Spent in " + MONTHS[m]}</div>
    <div class="hero-amt">${fmt(sum(list))}</div>
  </div>` + legendHTML(list, cfg);

  const lastDay = isCurrent ? t : addDays(end, -1);
  if (lastDay < start) return hero + `<div class="list" style="margin-top:16px"><div class="empty">This month hasn't started yet.</div></div>`;

  // per-day totals
  const days = [];
  for (let d = new Date(lastDay); d >= start; d = addDays(d, -1)) {
    const dl = list.filter(e => sameDay(new Date(e.ts), d));
    days.push({ d: new Date(d), f: sum(dl, e => e.kind === "food"), p: sum(dl, e => e.kind === "personal"), o: sum(dl, e => e.kind === "other") });
  }
  const max = Math.max(1, ...days.map(x => x.f + x.p + x.o));

  let html = "", curWeek = null, rows = "";
  const flush = () => { if (curWeek) html += weekHeaderHTML(curWeek, t) + `<div class="list">${rows}</div>`; rows = ""; };
  for (const x of days) {
    const ws = weekStart(x.d, cfg).getTime();
    if (!curWeek || curWeek.getTime() !== ws) { flush(); curWeek = new Date(ws); }
    const tot = x.f + x.p + x.o;
    const w = (tot / max) * 100;
    rows += `<button class="item day-row${sameDay(x.d, t) ? " today" : ""}${tot ? "" : " zero"}" data-day="${x.d.getTime()}">
      <span class="dnum"><b>${x.d.getDate()}</b><span>${x.d.toLocaleDateString("en-IN", { weekday: "short" })}</span></span>
      <span class="body">${tot ? `<div class="stack" style="width:${Math.max(4, w)}%">${stackSegs(x.f, x.p, x.o)}</div>` : ""}</span>
      <span class="amt${tot ? "" : " muted"}">${tot ? fmt(tot) : "—"}</span>${CHEV}
    </button>`;
  }
  flush();
  return hero + `<div style="margin-top:8px">${html}</div>`;
}

function weekHeaderHTML(ws, t) {
  const wb = weekBudget(ws);
  const ended = t >= wb.end;
  const cls = wb.left < 0 ? " over" : ended ? " ok" : "";
  return `<div class="wk"><span>${fmtShort(wb.start)} – ${fmtShort(addDays(wb.end, -1))}</span>
    <span>budget <span class="wk-amt${cls}">${fmt(wb.spent)}</span> / ${fmt(wb.cap)}</span></div>`;
}

function stackSegs(f, p, o) {
  const tot = f + p + o || 1;
  return (f ? `<i class="f" style="width:${f / tot * 100}%"></i>` : "") +
         (p ? `<i class="p" style="width:${p / tot * 100}%"></i>` : "") +
         (o ? `<i class="o" style="width:${o / tot * 100}%"></i>` : "");
}

function legendHTML(list, cfg) {
  const cell = (cls, name, v) => `<div><div class="l"><span class="dot ${cls}"></span>${esc(name)}</div><div class="v">${fmt(v)}</div></div>`;
  return `<div class="legend">
    ${cell("food", cfg.splits.food.name, sum(list, e => e.kind === "food"))}
    ${cell("personal", cfg.splits.personal.name, sum(list, e => e.kind === "personal"))}
    ${cell("", "Other", sum(list, e => e.kind === "other"))}
  </div>`;
}

// ── Year view ──
function yearHTML() {
  const cfg = getConfig();
  const y = cursor.getFullYear();
  const list = entriesBetween(new Date(y, 0, 1), new Date(y + 1, 0, 1));
  const t = today();
  const lastMonth = y === t.getFullYear() ? t.getMonth() : 11;

  const months = [];
  for (let m = lastMonth; m >= 0; m--) {
    const ml = list.filter(e => new Date(e.ts).getMonth() === m);
    months.push({ m, f: sum(ml, e => e.kind === "food"), p: sum(ml, e => e.kind === "personal"), o: sum(ml, e => e.kind === "other") });
  }
  const max = Math.max(1, ...months.map(x => x.f + x.p + x.o));
  const rows = months.map(x => {
    const tot = x.f + x.p + x.o;
    return `<button class="item" data-month="${x.m}">
      <span class="body"><div class="title">${MONTHS[x.m]}</div>
        ${tot ? `<div class="stack" style="width:${Math.max(4, tot / max * 100)}%;margin-top:6px">${stackSegs(x.f, x.p, x.o)}</div>` : ""}</span>
      <span class="amt${tot ? "" : " muted"}">${tot ? fmt(tot) : "—"}</span>${CHEV}
    </button>`;
  }).join("");

  return `<div class="hero">
      <div class="hero-label">Spent in ${y}</div>
      <div class="hero-amt">${fmt(sum(list))}</div>
    </div>` + legendHTML(list, cfg) + `<div class="list" style="margin-top:16px">${rows}</div>`;
}

// Clicks inside the view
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
  $("scrim").classList.add("show");
  el.classList.add("show");
}
function closeSheet() {
  if (!openSheetEl) return;
  openSheetEl.classList.remove("show");
  $("scrim").classList.remove("show");
  document.activeElement && document.activeElement.blur();
  openSheetEl = null;
}
$("scrim").onclick = closeSheet;
document.querySelectorAll("[data-close]").forEach(b => b.onclick = closeSheet);
document.addEventListener("keydown", e => { if (e.key === "Escape") closeSheet(); });

// ── Add / edit entry ──
const form = { editing: null, day: null, kind: "weekly", split: "food" };
let lastSplit = "food";

function openEntrySheet(rec) {
  const cfg = getConfig();
  form.editing = rec || null;
  form.day = rec ? startOfDay(new Date(rec.ts)) : new Date(cursor);
  form.kind = rec ? (rec.kind === "other" ? "other" : "weekly") : "weekly";
  form.split = rec && rec.kind !== "other" ? rec.kind : lastSplit;

  $("entryTitle").textContent = rec ? "Edit" : sameDay(form.day, today()) ? "Add" : "Add · " + fmtShort(form.day);
  $("fAmount").value = rec ? String(rec.amount) : "";
  $("fTag").value = rec ? rec.tag : "";
  $("fTo").value = rec ? rec.to : "";
  const tm = rec ? new Date(rec.ts) : new Date();
  $("fTime").value = String(tm.getHours()).padStart(2, "0") + ":" + String(tm.getMinutes()).padStart(2, "0");
  $("fSplitFoodName").textContent = cfg.splits.food.name;
  $("fSplitPersonalName").textContent = cfg.splits.personal.name;
  $("btnDelete").hidden = !rec;

  syncForm();
  showSheet($("entrySheet"));
  if (!rec) $("fAmount").focus(); // must be in the tap handler for iOS to raise the keyboard
}

function formKey() { return form.kind === "other" ? "other" : form.split; }
function formAmount() { const n = parseFloat($("fAmount").value); return n > 0 ? Math.round(n * 100) / 100 : 0; }

function syncForm() {
  document.querySelectorAll("#fKindSeg button").forEach(b => b.classList.toggle("on", b.dataset.kind === form.kind));
  $("fSplit").hidden = form.kind !== "weekly";
  document.querySelectorAll("#fSplit .split").forEach(b => b.classList.toggle("on", b.dataset.split === form.split));

  // what's left in each split for the entry's week (not counting the entry being edited)
  const wb = weekBudget(form.day);
  const back = k => (form.editing && form.editing.kind === k && wb.start <= new Date(form.editing.ts) && new Date(form.editing.ts) < wb.end) ? form.editing.amount : 0;
  const leftOf = k => wb[k].left + back(k);
  const leftTxt = n => n < 0 ? fmt(-n) + " over" : fmt(n) + " left";
  $("fSplitFoodLeft").textContent = leftTxt(leftOf("food"));
  $("fSplitPersonalLeft").textContent = leftTxt(leftOf("personal"));

  chipsInto("fTagChips", recentValues("tag", formKey()), $("fTag"));
  chipsInto("fToChips", recentValues("to", null, 6), $("fTo"));
  $("fTo").placeholder = recentValues("to", null, 1)[0] || "Rahul";
  $("fTag").placeholder = recentValues("tag", formKey(), 1)[0] || ({ other: "Protein", food: "Canteen", personal: "What was it for?" })[formKey()];

  const p = $("fPreview");
  const amt = formAmount();
  if (form.kind === "other") { p.className = "preview"; p.textContent = "Not counted in the weekly budget"; }
  else {
    const after = leftOf(form.split) - amt;
    p.className = "preview" + (after < 0 ? " over" : "");
    p.innerHTML = after < 0 ? `<b>${fmt(-after)} over</b> after this` : `<b>${fmt(after)}</b> left after this`;
  }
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
  let v = $("fAmount").value.replace(/[^\d.]/g, "");
  const i = v.indexOf(".");
  if (i !== -1) v = v.slice(0, i + 1) + v.slice(i + 1).replace(/\./g, "").slice(0, 2);
  $("fAmount").value = v.slice(0, 9);
  syncForm();
});
$("fTag").addEventListener("input", syncForm);
$("fTo").addEventListener("input", syncForm);
document.querySelectorAll("#fKindSeg button").forEach(b => b.onclick = () => { form.kind = b.dataset.kind; syncForm(); });
document.querySelectorAll("#fSplit .split").forEach(b => b.onclick = () => { form.split = b.dataset.split; syncForm(); });

$("btnSave").onclick = () => {
  const amount = formAmount();
  if (!amount) { const a = $("fAmount"); a.focus(); a.animate([{ transform: "translateX(-6px)" }, { transform: "translateX(6px)" }, { transform: "none" }], { duration: 240 }); return; }
  const [hh, mm] = ($("fTime").value || "12:00").split(":").map(Number);
  const when = new Date(form.day); when.setHours(hh || 0, mm || 0, 0, 0);
  const data = { ts: when.toISOString(), amount, kind: formKey(), tag: $("fTag").value.trim(), to: $("fTo").value.trim() };
  if (form.kind === "weekly") lastSplit = form.split;
  if (form.editing) updateEntry(form.editing.id, data); else addEntry(data);
  closeSheet();
  render();
};

$("btnDelete").onclick = () => {
  if (!form.editing) return;
  const gone = deleteEntry(form.editing.id);
  closeSheet(); render();
  if (gone) toast(`Deleted ${fmt(gone.amount)}`, "Undo", () => { restoreEntry(gone); render(); });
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
  showSheet($("settingsSheet"));
}
function settingsTotal() {
  $("sTotal").textContent = fmt((Number($("sFoodCap").value) || 0) + (Number($("sPersonalCap").value) || 0));
}
["sFoodCap", "sPersonalCap"].forEach(id => $(id).addEventListener("input", settingsTotal));
$("btnSettings").onclick = openSettings;
$("btnSaveSettings").onclick = () => {
  const cfg = getConfig();
  cfg.splits.food = { name: $("sFoodName").value.trim() || "Food and friends", cap: Math.max(0, Math.round(Number($("sFoodCap").value) || 0)) };
  cfg.splits.personal = { name: $("sPersonalName").value.trim() || "Personal", cap: Math.max(0, Math.round(Number($("sPersonalCap").value) || 0)) };
  cfg.weekStartDay = Number($("sWeekStart").value);
  setConfig(cfg);
  closeSheet(); render(); toast("Settings saved");
};
$("btnExport").onclick = () => {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([exportData()], { type: "application/json" }));
  const t = today();
  a.download = `weekly-gate-${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
};
$("btnImport").onclick = () => $("fileImport").click();
$("fileImport").onchange = e => {
  const f = e.target.files[0]; if (!f) return;
  const r = new FileReader();
  r.onload = () => {
    try { importData(r.result); closeSheet(); render(); toast("Backup restored"); }
    catch { toast("That file isn't a Weekly Gate backup"); }
  };
  r.readAsText(f); e.target.value = "";
};
$("btnErase").onclick = () => {
  if (!confirm("Erase all entries and settings? This can't be undone.")) return;
  resetAllData(); closeSheet(); render(); toast("All data erased");
};

// ── Toast ──
let toastTimer = null;
function toast(msg, actionLabel, action) {
  $("toastMsg").textContent = msg;
  const b = $("toastAction");
  b.hidden = !actionLabel;
  if (actionLabel) { b.textContent = actionLabel; b.onclick = () => { action(); hideToast(); }; }
  $("toast").classList.add("show");
  clearTimeout(toastTimer); toastTimer = setTimeout(hideToast, actionLabel ? 5000 : 2200);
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
