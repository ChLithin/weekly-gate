// app.js — calendar log: Day / Month / Year views, add/edit sheet, settings.

const $ = id => document.getElementById(id);
const DAY_MS = 86400000;

// If a cached old page is paired with this newer script, reload once to fetch
// matching files instead of failing silently.
if (!$("entrySub") || !$("payRow") || !document.querySelector(".sheet-top")) {
  try {
    if (!sessionStorage.getItem("wg_reloaded")) { sessionStorage.setItem("wg_reloaded", "1"); location.reload(); }
  } catch { location.reload(); }
  throw new Error("Page and script versions differ; reloading");
}
try { sessionStorage.removeItem("wg_reloaded"); } catch {}

// Plain text money (for toasts, aria, inputs)
const fmt = n => {
  const neg = n < 0; const v = Math.abs(Math.round(n * 100) / 100);
  return (neg ? "−" : "") + "₹" + v.toLocaleString("en-IN", { maximumFractionDigits: 2 });
};
// Money as HTML: the ₹ gets its own span so it renders in the system font
// (the rounded number font on iPhone has no ₹ glyph and falls back badly)
const money = n => {
  const neg = n < 0; const v = Math.abs(Math.round(n * 100) / 100);
  return `<span class="m">${neg ? "−" : ""}<span class="cur">₹</span>${v.toLocaleString("en-IN", { maximumFractionDigits: 2 })}</span>`;
};
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const today = () => startOfDay(new Date());
const fmtDay = d => d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", ...(d.getFullYear() !== new Date().getFullYear() && { year: "numeric" }) });
const fmtShort = d => d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
const fmtTime = d => d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const CHEV = `<svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg>`;
const REDUCED = matchMedia("(prefers-reduced-motion: reduce)").matches;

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
  if (dir > 0 && !canGoNext()) return nudge(dir);
  const d = new Date(cursor);
  if (mode === "day") d.setDate(d.getDate() + dir);
  else if (mode === "month") { d.setDate(1); d.setMonth(d.getMonth() + dir); }
  else { d.setDate(1); d.setFullYear(d.getFullYear() + dir); }
  cursor = clampToToday(startOfDay(d));
  render(dir > 0 ? "slide-l" : "slide-r");
}
// Small rubber-band when you try to go past today
function nudge(dir) {
  if (REDUCED) return;
  $("view").animate([{ transform: "none" }, { transform: `translateX(${-dir * 14}px)` }, { transform: "none" }], { duration: 260, easing: "ease-out" });
}
function setMode(m, anim = "fade") {
  mode = m;
  document.querySelectorAll("#modeSeg button").forEach(b => {
    b.classList.toggle("on", b.dataset.mode === m);
    b.setAttribute("aria-selected", b.dataset.mode === m);
  });
  render(anim);
}
function openDay(d) { cursor = startOfDay(d); setMode("day"); }
function openMonth(y, m) { cursor = clampToToday(new Date(y, m, 1)); setMode("month"); }

$("btnPrev").onclick = () => step(-1);
$("btnNext").onclick = () => step(1);
$("btnTitle").onclick = () => { cursor = today(); render("fade"); };
document.querySelectorAll("#modeSeg button").forEach(b => b.onclick = () => { if (b.dataset.mode !== mode) setMode(b.dataset.mode); });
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
  renderTitle();
  const v = $("view");
  if (mode === "day") v.innerHTML = dayHTML();
  else if (mode === "month") v.innerHTML = monthHTML();
  else v.innerHTML = yearHTML();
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

function renderTitle() {
  const t = today();
  let main, sub = "", subCls = "";
  if (mode === "day") {
    main = fmtDay(cursor);
    if (sameDay(cursor, t)) { sub = "Today"; subCls = "today"; }
    else if (sameDay(cursor, addDays(t, -1))) { sub = "Yesterday · back to today"; subCls = "link"; }
    else { sub = "Back to today"; subCls = "link"; }
  } else if (mode === "month") {
    main = MONTHS[cursor.getMonth()] + (cursor.getFullYear() !== t.getFullYear() ? " " + cursor.getFullYear() : "");
    const isCur = cursor.getMonth() === t.getMonth() && cursor.getFullYear() === t.getFullYear();
    if (!isCur) { sub = "Back to this month"; subCls = "link"; }
  } else {
    main = String(cursor.getFullYear());
    if (cursor.getFullYear() !== t.getFullYear()) { sub = "Back to this year"; subCls = "link"; }
  }
  $("titleMain").textContent = main;
  $("titleSub").textContent = sub;
  $("titleSub").className = subCls;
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
      ${weekly > 0 ? `<span>From budget <b>${money(weekly)}</b></span>` : ""}
      ${other > 0 ? `<span>Other <b>${money(other)}</b></span>` : ""}
    </div>` : `<div class="hero-split"><span>Nothing spent${isToday ? " yet" : ""}</span></div>`;

  const hero = `<div class="hero">
    <div class="hero-label">${isToday ? "Spent today" : "Spent on " + cursor.toLocaleDateString("en-IN", { weekday: "long" })}</div>
    <div class="hero-amt${total ? "" : " zero"}">${money(total)}</div>
    ${splitLine}
  </div>`;

  const log = list.length
    ? `<div class="list">${list.slice().reverse().map(entryRowHTML).join("")}</div>`
    : `<div class="list"><div class="empty">${isToday ? "Nothing logged yet.<br>Tap <b>Add</b> when you spend." : "Nothing logged on this day."}</div></div>`;

  return hero + weekCardHTML(cursor, cfg) +
    `<div class="section-label"><span>Log</span><span>${list.length ? list.length + (list.length === 1 ? " entry" : " entries") : ""}</span></div>` + log;
}

function weekCardHTML(d, cfg) {
  const wb = weekBudget(d);
  const t = today();
  const isCurrent = t >= wb.start && t < wb.end;
  const over = wb.left < 0;

  const bud = key => {
    const b = wb[key];
    const pct = b.cap > 0 ? Math.min(100, (b.spent / b.cap) * 100) : (b.spent > 0 ? 100 : 0);
    const o = b.left < 0;
    return `<div class="bud ${key}${o ? " over" : ""}">
      <div class="bud-top"><span class="dot"></span><span class="name">${esc(b.name)}</span>
        <span class="left${o ? " over" : ""}">${o ? money(-b.left) + " over" : money(b.left) + " left"}</span></div>
      <div class="track" role="progressbar" aria-label="${esc(b.name)}" aria-valuemin="0" aria-valuemax="${b.cap}" aria-valuenow="${b.spent}"><i style="width:${pct}%"></i></div>
      <div class="bud-sub">${money(b.spent)} of ${money(b.cap)} spent</div>
    </div>`;
  };

  let pace;
  if (isCurrent) {
    const daysLeft = Math.round((wb.end - t) / DAY_MS);
    const resetDay = wb.end.toLocaleDateString("en-IN", { weekday: "long" });
    pace = wb.left > 0
      ? `<span>About <b>${money(Math.floor(wb.left / daysLeft))}</b> a day to stay on track</span><span>${daysLeft === 1 ? "Last day" : daysLeft + " days left"}</span>`
      : `<span>Budget used up</span><span>Resets ${resetDay}</span>`;
  } else {
    pace = `<span>${fmtShort(wb.start)} – ${fmtShort(addDays(wb.end, -1))}</span><span>${over ? "Went over" : "Stayed within budget"}</span>`;
  }

  return `<div class="card">
    <div class="week-head">
      <span class="lbl">${over ? (isCurrent ? "Over budget this week" : "Over budget that week") : (isCurrent ? "Left this week" : "Left that week")}</span>
      <span class="val${over ? " over" : ""}">${over ? money(-wb.left) : money(wb.left)}<span class="of">of ${money(wb.cap)}</span></span>
    </div>
    ${bud("food")}${bud("personal")}
    ${weekStripHTML(wb, d, t)}
    <div class="pace">${pace}</div>
  </div>`;
}

// Seven small columns: budget spending per day of the week, tap to open a day
function weekStripHTML(wb, sel, t) {
  const days = [];
  for (let i = 0; i < 7; i++) {
    const day = addDays(wb.start, i);
    const dl = entriesOnDay(day);
    days.push({ day, f: sum(dl, e => e.kind === "food"), p: sum(dl, e => e.kind === "personal") });
  }
  const share = wb.cap / 7;
  const max = Math.max(share * 1.6, ...days.map(x => x.f + x.p), 1);
  const line = Math.min(100, share / max * 100);
  const cols = days.map(x => {
    const tot = x.f + x.p;
    const fut = x.day > t;
    const cls = ["wd", sameDay(x.day, sel) && "sel", sameDay(x.day, t) && "now", fut && "fut", tot > share && "hi"].filter(Boolean).join(" ");
    const lbl = x.day.toLocaleDateString("en-IN", { weekday: "narrow" });
    return `<button class="${cls}" data-day="${x.day.getTime()}" ${fut ? "disabled" : ""} aria-label="${esc(fmtDay(x.day))}: ${esc(fmt(tot))} from budget">
      <span class="wd-amt">${tot ? Math.round(tot) : ""}</span>
      <span class="wd-bar">${tot ? `<span class="wd-fill" style="height:${Math.max(6, tot / max * 100)}%">${x.p ? `<i class="p" style="flex:${x.p}"></i>` : ""}${x.f ? `<i class="f" style="flex:${x.f}"></i>` : ""}</span>` : ""}</span>
      <span class="wd-l">${lbl}</span>
    </button>`;
  }).join("");
  return `<div class="wstrip" style="--line:${line}%">${cols}<span class="wline" aria-hidden="true"></span></div>
    <div class="wstrip-note"><span class="wline-key"></span>${money(Math.round(share))} a day keeps you on budget</div>`;
}

function entryRowHTML(e) {
  const d = new Date(e.ts);
  const title = e.tag || kindName(e.kind);
  const bits = [fmtTime(d)];
  if (e.to) bits.push(e.to);
  if (e.tag) bits.push(kindName(e.kind));
  return `<button class="item" data-edit="${esc(e.id)}">
    <span class="dot ${e.kind}"></span>
    <span class="body"><div class="title">${esc(title)}</div><div class="sub">${esc(bits.join(" · "))}</div></span>
    <span class="amt">${money(e.amount)}</span>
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
  const total = sum(list);

  const lastDay = isCurrent ? t : addDays(end, -1);
  const nDays = lastDay < start ? 0 : Math.round((lastDay - start) / DAY_MS) + 1;

  const hero = `<div class="hero">
    <div class="hero-label">${isCurrent ? "Spent so far this month" : "Spent in " + MONTHS[m]}</div>
    <div class="hero-amt${total ? "" : " zero"}">${money(total)}</div>
    ${nDays && total ? `<div class="hero-split"><span>About <b>${money(Math.round(total / nDays))}</b> a day</span></div>` : ""}
  </div>` + legendHTML(list, cfg);

  if (!nDays) return hero + `<div class="list" style="margin-top:16px"><div class="empty">This month hasn't started yet.</div></div>`;

  const days = [];
  for (let d = new Date(lastDay); d >= start; d = addDays(d, -1)) {
    const dl = list.filter(e => sameDay(new Date(e.ts), d));
    days.push({ d: new Date(d), f: sum(dl, e => e.kind === "food"), p: sum(dl, e => e.kind === "personal"), o: sum(dl, e => e.kind === "other"), n: dl.length });
  }
  const max = Math.max(1, ...days.map(x => x.f + x.p + x.o));

  let html = "", curWeek = null, rows = "";
  const flush = () => { if (curWeek) html += weekHeaderHTML(curWeek, t) + `<div class="list">${rows}</div>`; rows = ""; };
  for (const x of days) {
    const ws = weekStart(x.d, cfg).getTime();
    if (!curWeek || curWeek.getTime() !== ws) { flush(); curWeek = new Date(ws); }
    const tot = x.f + x.p + x.o;
    rows += `<button class="item day-row${sameDay(x.d, t) ? " today" : ""}${tot ? "" : " zero"}" data-day="${x.d.getTime()}">
      <span class="dnum"><b>${x.d.getDate()}</b><span>${x.d.toLocaleDateString("en-IN", { weekday: "short" })}</span></span>
      <span class="body">${tot ? `<div class="stack" style="width:${Math.max(4, tot / max * 100)}%">${stackSegs(x.f, x.p, x.o)}</div><div class="sub">${x.n} ${x.n === 1 ? "entry" : "entries"}</div>` : ""}</span>
      <span class="amt${tot ? "" : " muted"}">${tot ? money(tot) : "—"}</span>${CHEV}
    </button>`;
  }
  flush();
  return hero + `<div style="margin-top:8px">${html}</div>`;
}

function weekHeaderHTML(ws, t) {
  const wb = weekBudget(ws);
  const ended = t >= wb.end;
  const cls = wb.left < 0 ? " over" : ended ? " ok" : "";
  const pct = wb.cap ? Math.min(100, wb.spent / wb.cap * 100) : 0;
  return `<div class="wk"><span>${fmtShort(wb.start)} – ${fmtShort(addDays(wb.end, -1))}</span>
    <span class="wk-right"><span class="wk-amt${cls}">${money(wb.spent)}</span>&nbsp;/&nbsp;${money(wb.cap)}
    <span class="wk-meter${cls}"><i style="width:${pct}%"></i></span></span></div>`;
}

function stackSegs(f, p, o) {
  const tot = f + p + o || 1;
  return (f ? `<i class="f" style="width:${f / tot * 100}%"></i>` : "") +
         (p ? `<i class="p" style="width:${p / tot * 100}%"></i>` : "") +
         (o ? `<i class="o" style="width:${o / tot * 100}%"></i>` : "");
}

function legendHTML(list, cfg) {
  const cell = (cls, name, v) => `<div><div class="l"><span class="dot ${cls}"></span>${esc(name)}</div><div class="v">${money(v)}</div></div>`;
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
  const total = sum(list);

  const months = [];
  for (let m = lastMonth; m >= 0; m--) {
    const ml = list.filter(e => new Date(e.ts).getMonth() === m);
    months.push({ m, f: sum(ml, e => e.kind === "food"), p: sum(ml, e => e.kind === "personal"), o: sum(ml, e => e.kind === "other") });
  }
  const active = months.filter(x => x.f + x.p + x.o > 0).length;
  const max = Math.max(1, ...months.map(x => x.f + x.p + x.o));
  const rows = months.map(x => {
    const tot = x.f + x.p + x.o;
    return `<button class="item${tot ? "" : " zero"}" data-month="${x.m}">
      <span class="body"><div class="title">${MONTHS[x.m]}</div>${tot ? `<div class="stack" style="width:${Math.max(4, tot / max * 100)}%;margin-top:6px">${stackSegs(x.f, x.p, x.o)}</div>` : ""}</span>
      <span class="amt${tot ? "" : " muted"}">${tot ? money(tot) : "—"}</span>${CHEV}
    </button>`;
  }).join("");

  return `<div class="hero">
      <div class="hero-label">Spent in ${y}</div>
      <div class="hero-amt${total ? "" : " zero"}">${money(total)}</div>
      ${active ? `<div class="hero-split"><span>About <b>${money(Math.round(total / active))}</b> a month</span></div>` : ""}
    </div>` + legendHTML(list, cfg) + `<div class="list" style="margin-top:16px">${rows}</div>`;
}

// Clicks inside the view
$("view").addEventListener("click", e => {
  const ed = e.target.closest("[data-edit]");
  if (ed) { const rec = getEntries().find(x => x.id === ed.dataset.edit); if (rec) openEntrySheet(rec); return; }
  const day = e.target.closest("[data-day]");
  if (day) {
    const d = new Date(Number(day.dataset.day));
    if (mode === "day") { if (!sameDay(d, cursor)) { const dir = d > cursor ? "slide-l" : "slide-r"; cursor = startOfDay(d); render(dir); } }
    else openDay(d);
    return;
  }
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

// ── Add / edit entry ──
const form = { editing: null, day: null, kind: "weekly", split: "food" };
let lastSplit = "food";
const measure = document.createElement("canvas").getContext("2d");

function openEntrySheet(rec) {
  const cfg = getConfig();
  form.editing = rec || null;
  form.day = rec ? startOfDay(new Date(rec.ts)) : new Date(cursor);
  form.kind = rec ? (rec.kind === "other" ? "other" : "weekly") : "weekly";
  form.split = rec && rec.kind !== "other" ? rec.kind : lastSplit;

  $("entryTitle").textContent = rec ? "Edit" : "Add";
  $("entrySub").textContent = sameDay(form.day, today()) ? "Today" : fmtDay(form.day);
  $("fAmount").value = rec ? String(rec.amount) : "";
  $("fTag").value = rec ? rec.tag : "";
  $("fTo").value = rec ? rec.to : "";
  const tm = rec ? new Date(rec.ts) : new Date();
  $("fTime").value = String(tm.getHours()).padStart(2, "0") + ":" + String(tm.getMinutes()).padStart(2, "0");
  $("fSplitFoodName").textContent = cfg.splits.food.name;
  $("fSplitPersonalName").textContent = cfg.splits.personal.name;
  $("btnDelete").hidden = !rec;
  $("payRow").hidden = !!rec;
  $("payHint").hidden = !!rec;
  $("btnSave").textContent = rec ? "Done" : "Save";

  syncForm();
  showSheet($("entrySheet"));
  if (!rec) $("fAmount").focus(); // must be in the tap handler for iOS to raise the keyboard
}

function formKey() { return form.kind === "other" ? "other" : form.split; }
function formAmount() { const n = parseFloat($("fAmount").value); return n > 0 ? Math.round(n * 100) / 100 : 0; }

// Size the amount input to its text so "₹ 120" sits centred as one unit
function sizeAmount() {
  const inp = $("fAmount");
  const text = inp.value || inp.placeholder;
  const size = text.length > 7 ? 40 : text.length > 5 ? 48 : 60;
  inp.style.fontSize = size + "px";
  $("fCur").style.fontSize = Math.round(size * 0.55) + "px";
  const cs = getComputedStyle(inp);
  measure.font = `${cs.fontWeight} ${size}px ${cs.fontFamily}`;
  inp.style.width = Math.ceil(measure.measureText(text).width + 6) + "px";
}

function syncForm() {
  document.querySelectorAll("#fKindSeg button").forEach(b => b.classList.toggle("on", b.dataset.kind === form.kind));
  $("fSplit").hidden = form.kind !== "weekly";
  $("fOtherNote").hidden = form.kind !== "other";
  document.querySelectorAll("#fSplit .split").forEach(b => {
    b.classList.toggle("on", b.dataset.split === form.split);
    b.setAttribute("aria-pressed", b.dataset.split === form.split);
  });

  // What's left in each split for the entry's week, after this amount
  // (the entry being edited is put back first)
  const wb = weekBudget(form.day);
  const inWeek = form.editing && wb.start <= new Date(form.editing.ts) && new Date(form.editing.ts) < wb.end;
  const leftOf = k => wb[k].left + (inWeek && form.editing.kind === k ? form.editing.amount : 0);
  const amt = formAmount();
  ["food", "personal"].forEach(k => {
    const el = $(k === "food" ? "fSplitFoodLeft" : "fSplitPersonalLeft");
    const after = leftOf(k) - (form.kind === "weekly" && form.split === k ? amt : 0);
    el.innerHTML = after < 0 ? `<span class="over">${money(-after)} over</span>` : `${money(after)} left`;
  });

  chipsInto("fTagChips", recentValues("tag", formKey()), $("fTag"));
  chipsInto("fToChips", recentValues("to", null, 6), $("fTo"));
  sizeAmount();
}

function chipsInto(id, values, input) {
  const cur = input.value.trim().toLowerCase();
  $(id).innerHTML = values.map(v => `<button type="button" class="chip${v.toLowerCase() === cur ? " on" : ""}" data-v="${esc(v)}">${esc(v)}</button>`).join("");
  $(id).hidden = !values.length;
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
// Return moves to the next field; on the last one it saves
$("fAmount").addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); $("fTag").focus(); } });
$("fTag").addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); $("fTo").focus(); } });
$("fTo").addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); save(); } });
$("fTag").addEventListener("input", syncForm);
$("fTo").addEventListener("input", syncForm);
document.querySelectorAll("#fKindSeg button").forEach(b => b.onclick = () => {
  if (form.kind === b.dataset.kind) return;
  form.kind = b.dataset.kind;
  if (!form.editing) $("fTag").value = ""; // tags differ between budget and other
  syncForm();
});
document.querySelectorAll("#fSplit .split").forEach(b => b.onclick = () => { form.split = b.dataset.split; syncForm(); });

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
  if (form.kind === "weekly") lastSplit = form.split;
  return { ts: when.toISOString(), amount, kind: formKey(), tag: $("fTag").value.trim(), to: $("fTo").value.trim() };
}

function save() {
  const data = collectForm();
  if (!data) return;
  const amount = data.amount, when = new Date(data.ts);
  const wasEdit = !!form.editing;
  const rec = wasEdit ? updateEntry(form.editing.id, data) : addEntry(data);
  closeSheet();
  if (mode !== "day" || !sameDay(cursor, when)) { cursor = startOfDay(when); mode = "day"; setMode("day", null); }
  render(null, rec && rec.id);

  if (wasEdit) { toast("Changes saved"); return; }
  if (data.kind === "other") toast(`Added ${fmt(amount)} · not from budget`);
  else {
    const left = weekBudget(when)[data.kind].left;
    const name = getConfig().splits[data.kind].name;
    toast(left < 0 ? `Added · ${name} is ${fmt(-left)} over` : `Added · ${fmt(left)} left in ${name}`);
  }
}
$("btnSave").onclick = save;
$("btnLogOnly").onclick = save;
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
  const n = getEntries().length;
  $("sBackupNote").textContent = `${n} ${n === 1 ? "entry" : "entries"} on this phone. ` + (last ? `Last backup ${relDays(last)}.` : "Not backed up yet.");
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
  closeSheet(); render(); toast("Settings saved");
};
$("btnExport").onclick = () => {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([exportData()], { type: "application/json" }));
  const t = today();
  a.download = `weekly-gate-${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}.json`;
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
    catch { toast("That file isn't a Weekly Gate backup"); }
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
