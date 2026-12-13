// pay.js — Scan & pay: scan a UPI QR, open a UPI app with payee and amount
// filled in, then ask on return whether it went through and log it if yes.

const PENDING_KEY = "wg2_pending_pay";
const LAST_APP_KEY = "wg2_last_pay_app";
const PENDING_TTL = 6 * 60 * 60 * 1000; // forget an unanswered payment after 6 hours
const JSQR_URL = "https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js";

// iPhone opens UPI apps by their own link scheme. (On iPhone, upi:// goes to
// whichever app claimed it last, which is why "Other UPI app" is a fallback.)
const PAY_APPS = [
  { id: "bhim", name: "BHIM", scheme: "bhim://pay?" },
  { id: "phonepe", name: "PhonePe", scheme: "phonepe://pay?" },
  { id: "gpay", name: "Google Pay", scheme: "gpay://upi/pay?" },
  { id: "any", name: "Other UPI app", scheme: "upi://pay?" },
];

let payDraft = null;   // entry fields from the Add sheet, waiting for a QR
let payQR = null;      // parsed QR
let scanStream = null, scanTimer = null, scanBusy = false;

// ── QR parsing and link building ──
function parseUpi(text) {
  const t = String(text || "").trim();
  if (!/^upi:\/\/pay\?/i.test(t)) return null;
  const query = t.slice(t.indexOf("?") + 1);
  const params = new URLSearchParams(query);
  const pa = (params.get("pa") || "").trim();
  if (!pa) return null;
  let pn = params.get("pn") || "";
  try { pn = decodeURIComponent(pn); } catch {}
  return { query, params, pa, pn: pn.replace(/\s+/g, " ").trim(), am: parseFloat(params.get("am")) || 0, signed: params.has("sign") };
}

function buildPayLink(appId, qr, amount) {
  const app = PAY_APPS.find(a => a.id === appId) || PAY_APPS[PAY_APPS.length - 1];
  // A signed QR must be passed on exactly as scanned, or the app rejects it
  if (qr.signed) return app.scheme + qr.query;
  const p = new URLSearchParams(qr.params);
  if (!qr.am) p.set("am", amount.toFixed(2));
  if (!p.has("cu")) p.set("cu", "INR");
  return app.scheme + p.toString().replace(/\+/g, "%20").replace(/%40/g, "@");
}

// ── Pending payment (survives iOS reloading the app while you're in BHIM) ──
function getPending() {
  try {
    const p = JSON.parse(localStorage.getItem(PENDING_KEY));
    if (!p) return null;
    if (Date.now() - p.at > PENDING_TTL) { localStorage.removeItem(PENDING_KEY); return null; }
    return p;
  } catch { return null; }
}
function setPending(p) { localStorage.setItem(PENDING_KEY, JSON.stringify(p)); }
function clearPending() { localStorage.removeItem(PENDING_KEY); }

// ── Start: called from the Add sheet ──
function startScanPay(data) {
  payDraft = data;
  closeSheet();
  openScanner();
}

// ── Scanner ──
function loadJsQR() {
  if (window.jsQR) return Promise.resolve();
  return new Promise((ok, fail) => {
    const s = document.createElement("script");
    s.src = JSQR_URL; s.onload = ok; s.onerror = fail;
    document.head.appendChild(s);
  });
}

async function openScanner() {
  const sc = $("scanner");
  sc.hidden = false;
  requestAnimationFrame(() => sc.classList.add("show"));
  $("scanAmt").innerHTML = `Paying ${money(payDraft.amount)}`;
  scanStatus("Starting camera…");
  try { await loadJsQR(); }
  catch { scanStatus("Couldn't load the scanner. Check your internet.", true); return; }
  try {
    scanStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: { ideal: 1280 } }, audio: false });
  } catch {
    scanStatus("Camera not available. Allow camera access, or choose the QR from Photos.", true);
    return;
  }
  if (sc.hidden) { stopCamera(); return; } // closed while starting
  const v = $("scanVideo");
  v.srcObject = scanStream;
  try { await v.play(); } catch {}
  scanStatus("Point at a UPI QR code");
  scanLoop();
}

function scanLoop() {
  const v = $("scanVideo");
  const c = scanLoop.canvas || (scanLoop.canvas = document.createElement("canvas"));
  const ctx = c.getContext("2d", { willReadFrequently: true });
  const tick = () => {
    if (!scanStream) return;
    if (!scanBusy && v.readyState >= 2 && v.videoWidth) {
      const scale = Math.min(1, 720 / v.videoWidth);
      c.width = Math.round(v.videoWidth * scale); c.height = Math.round(v.videoHeight * scale);
      ctx.drawImage(v, 0, 0, c.width, c.height);
      const img = ctx.getImageData(0, 0, c.width, c.height);
      const hit = window.jsQR(img.data, img.width, img.height, { inversionAttempts: "dontInvert" });
      if (hit && hit.data) onScanned(hit.data);
    }
    scanTimer = setTimeout(tick, 120);
  };
  tick();
}

function stopCamera() {
  clearTimeout(scanTimer); scanTimer = null;
  if (scanStream) { scanStream.getTracks().forEach(t => t.stop()); scanStream = null; }
  $("scanVideo").srcObject = null;
}
function closeScanner() {
  stopCamera();
  const sc = $("scanner");
  sc.classList.remove("show");
  setTimeout(() => { sc.hidden = true; }, 250);
}
function scanStatus(msg, isError) {
  const el = $("scanStatus");
  el.textContent = msg;
  el.classList.toggle("err", !!isError);
}

function onScanned(text) {
  const qr = parseUpi(text);
  if (!qr) {
    scanBusy = true;
    scanStatus("That isn't a UPI payment QR. Try another.", true);
    setTimeout(() => { scanBusy = false; if (scanStream) scanStatus("Point at a UPI QR code"); }, 1500);
    return;
  }
  if (navigator.vibrate) navigator.vibrate(30);
  closeScanner();
  showPayConfirm(qr);
}

// Back to the Add sheet with everything still filled in
$("btnScanClose").onclick = () => { closeScanner(); showSheet($("entrySheet")); };

// Decode a QR from a photo or screenshot
$("btnScanPhoto").onclick = () => $("scanFile").click();
$("scanFile").onchange = async e => {
  const f = e.target.files[0]; e.target.value = "";
  if (!f) return;
  scanStatus("Reading picture…");
  try { await loadJsQR(); } catch { scanStatus("Couldn't load the scanner. Check your internet.", true); return; }
  const url = URL.createObjectURL(f);
  const img = new Image();
  img.onload = () => {
    const scale = Math.min(1, 1400 / Math.max(img.width, img.height));
    const c = document.createElement("canvas");
    c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
    const ctx = c.getContext("2d");
    ctx.drawImage(img, 0, 0, c.width, c.height);
    URL.revokeObjectURL(url);
    const d = ctx.getImageData(0, 0, c.width, c.height);
    const hit = window.jsQR(d.data, d.width, d.height);
    if (hit && hit.data) onScanned(hit.data);
    else scanStatus("No QR code found in that picture.", true);
  };
  img.onerror = () => { URL.revokeObjectURL(url); scanStatus("Couldn't open that picture.", true); };
  img.src = url;
};

// ── Confirm: who, how much, which app ──
function showPayConfirm(qr) {
  payQR = qr;
  const note = $("payNote");
  note.hidden = true;
  if (qr.am && Math.abs(qr.am - payDraft.amount) > 0.001) {
    note.hidden = false;
    note.innerHTML = `This QR asks for <b>${money(qr.am)}</b>, so that's what will be paid and logged.`;
    payDraft.amount = Math.round(qr.am * 100) / 100;
  } else if (qr.signed && !qr.am) {
    note.hidden = false;
    note.innerHTML = `This shop's QR is locked, so the amount can't be filled in. Type <b>${money(payDraft.amount)}</b> in the UPI app.`;
  }
  if (!payDraft.to) payDraft.to = qr.pn || qr.pa;

  $("payAmt").innerHTML = money(payDraft.amount);
  $("payTo").textContent = qr.pn || qr.pa;
  $("payVpa").textContent = qr.pn ? qr.pa : "";
  renderPayApps();
  setPayState("confirm");
  showSheet($("paySheet"));
}

function renderPayApps() {
  const stored = localStorage.getItem(LAST_APP_KEY);
  const last = stored || "bhim";
  const apps = [...PAY_APPS].sort((a, b) => (b.id === last) - (a.id === last));
  $("payApps").innerHTML = apps.map((a, i) => `<button class="srow app-row${i === 0 ? " first" : ""}" data-app="${a.id}">
      <span class="app-ico ${a.id}">${a.name[0]}</span><span class="app-name">${a.name}</span>
      ${i === 0 && stored ? `<span class="app-tag">Last used</span>` : ""}${CHEV}
    </button>`).join("");
}
$("payApps").onclick = e => {
  const b = e.target.closest("[data-app]"); if (b) payWith(b.dataset.app);
};

function payWith(appId) {
  const link = buildPayLink(appId, payQR, payDraft.amount);
  localStorage.setItem(LAST_APP_KEY, appId);
  setPending({ data: payDraft, app: appId, link, payee: { pa: payQR.pa, pn: payQR.pn }, at: Date.now() });
  showWaiting();
  window.location.href = link;
  // Still here after a moment? The app probably isn't installed
  setTimeout(() => {
    if (!document.hidden) $("payWaitHint").textContent = `If ${appName(appId)} didn't open, check it's installed, or pick another app.`;
  }, 2500);
}
const appName = id => (PAY_APPS.find(a => a.id === id) || {}).name || "UPI app";

// ── Waiting: did it go through? ──
function showWaiting() {
  const p = getPending(); if (!p) return;
  $("payAmt").innerHTML = money(p.data.amount);
  $("payTo").textContent = p.payee.pn || p.payee.pa;
  $("payVpa").textContent = p.payee.pn ? p.payee.pa : "";
  $("payNote").hidden = true;
  $("btnPayAgain").textContent = `Open ${appName(p.app)} again`;
  $("payWaitHint").textContent = "";
  setPayState("wait");
  if (openSheetEl !== $("paySheet")) showSheet($("paySheet"));
}

function setPayState(s) {
  $("payConfirm").hidden = s !== "confirm";
  $("payWait").hidden = s !== "wait";
  $("btnPayBack").style.visibility = s === "confirm" ? "visible" : "hidden";
  $("payTitle").textContent = s === "confirm" ? "Pay" : "Payment";
}

$("btnPayBack").onclick = () => { closeSheet(); openScanner(); };
$("btnPayAgain").onclick = () => { const p = getPending(); if (p) window.location.href = p.link; };

$("btnPaidYes").onclick = () => {
  const p = getPending(); if (!p) { closeSheet(); return; }
  clearPending();
  const rec = addEntry(p.data);
  closeSheet();
  const when = new Date(p.data.ts);
  cursor = startOfDay(when);
  if (mode !== "day") setMode("day", null);
  render(null, rec.id);
  if (p.data.kind === "other") toast(`Paid and logged ${fmt(p.data.amount)}`);
  else {
    const left = weekBudget(when)[p.data.kind].left;
    const name = getConfig().splits[p.data.kind].name;
    toast(left < 0 ? `Paid and logged · ${name} is ${fmt(-left)} over` : `Paid and logged · ${fmt(left)} left in ${name}`);
  }
};
$("btnPaidNo").onclick = () => {
  clearPending();
  closeSheet();
  toast("Not logged");
};

// Ask again whenever you come back to the app with an unanswered payment
function checkPending() {
  if (!getPending() || !$("scanner").hidden) return;
  if (openSheetEl && openSheetEl !== $("paySheet")) return;
  showWaiting();
}
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") {
    if (!$("scanner").hidden && !scanStream) openScanner(); // camera was paused while away
    else checkPending();
  } else stopCamera();
});
window.addEventListener("pageshow", checkPending);
checkPending();
