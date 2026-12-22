// pay.js — Pay in a UPI app: open the app on its own (no payee or amount,
// so the bank never rejects a prefilled request), you pay there as usual,
// and on return Tally asks whether it went through and logs it if yes.

const PENDING_KEY = "wg2_pending_pay";
const PENDING_TTL = 6 * 60 * 60 * 1000; // forget an unanswered payment after 6 hours

// Each app's own link, which just opens it
const PAY_APPS = {
  bhim: { name: "BHIM", link: "bhim://" },
  phonepe: { name: "PhonePe", link: "phonepe://" },
  gpay: { name: "Google Pay", link: "gpay://" },
  paytm: { name: "Paytm", link: "paytmmp://" },
};
const appName = id => (PAY_APPS[id] || {}).name || "UPI app";

// ── Pending payment (survives iOS reloading the app while you're away) ──
function getPending() {
  try {
    const p = JSON.parse(localStorage.getItem(PENDING_KEY));
    if (!p || !PAY_APPS[p.app]) return null;
    if (Date.now() - p.at > PENDING_TTL) { localStorage.removeItem(PENDING_KEY); return null; }
    return p;
  } catch { return null; }
}
function setPending(p) { localStorage.setItem(PENDING_KEY, JSON.stringify(p)); }
function clearPending() { localStorage.removeItem(PENDING_KEY); }

// ── Start: called from the Add sheet ──
function payWith(appId, data) {
  if (!PAY_APPS[appId]) return;
  setPending({ data, app: appId, at: Date.now() });
  closeSheet();
  showWaiting();
  window.location.href = PAY_APPS[appId].link;
  // Still here after a moment? The app probably isn't installed
  setTimeout(() => {
    if (!document.hidden && getPending()) $("payWaitHint").textContent = `If ${appName(appId)} didn't open, check it's installed.`;
  }, 2500);
}

// ── Waiting: did it go through? ──
function showWaiting() {
  const p = getPending(); if (!p) return;
  const cfg = getConfig();
  const cat = p.data.kind === "other" ? "Other" : cfg.splits[p.data.kind].name;
  $("payAmt").innerHTML = money(p.data.amount);
  $("payTo").textContent = [p.data.tag, p.data.to && "to " + p.data.to].filter(Boolean).join(" ") || cat;
  $("payVia").textContent = `${cat} · in ${appName(p.app)}`;
  $("btnPayAgain").textContent = `Open ${appName(p.app)} again`;
  $("payWaitHint").textContent = "";
  if (openSheetEl !== $("paySheet")) showSheet($("paySheet"));
}

$("btnPayAgain").onclick = () => { const p = getPending(); if (p) window.location.href = PAY_APPS[p.app].link; };

$("btnPaidYes").onclick = () => {
  const p = getPending(); if (!p) { closeSheet(); return; }
  clearPending();
  const rec = addEntry(p.data);
  closeSheet();
  cursor = startOfDay(new Date(p.data.ts));
  if (mode !== "day") setMode("day", null);
  render(null, rec.id);
  loggedToast("Paid and logged", p.data);
};
$("btnPaidNo").onclick = () => {
  clearPending();
  closeSheet();
  toast("Not logged");
};

// Ask again whenever you come back to the app with an unanswered payment
function checkPending() {
  if (!getPending()) return;
  if (openSheetEl && openSheetEl !== $("paySheet")) return;
  showWaiting();
}
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") checkPending(); });
window.addEventListener("pageshow", checkPending);
checkPending();
