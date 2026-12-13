# Weekly Gate

A daily spending log with a weekly budget, laid out like a calendar.
Runs as a home-screen app on iPhone (a PWA): no App Store, no account.

## How it works

- **Day / Month / Year.** Opens on today. Swipe or use ‹ › to move; tap the
  date to jump back to today. Tap a day in Month, or a month in Year, to open it.
- **Day view** shows what you spent that day, what's left in this week's
  budget, and the log (time, what, to whom, amount). Tap an entry to edit or
  delete it.
- **Weekly budget** is split in two, by default *Food and friends* ₹600 and
  *Personal* ₹400. Names and amounts are in Settings.
- **Other** entries (protein, cosmetics…) count in day, month and year totals
  but never touch the weekly budget.
- **Month view** lists every day with its total, grouped by week, and shows
  each week's budget use (red when over).
- You can log for past days (open the day, tap Add). Future days are blocked.

## Paying from the app

In the Add sheet, after the amount:

- **Just log it**: for things you paid elsewhere (Amazon, Swiggy, a friend).
- **Scan & pay**: opens the camera. Scan a UPI QR (or pick a screenshot from
  Photos), choose BHIM, PhonePe, Google Pay or another UPI app, and it opens
  with the payee and amount filled in. You approve with your PIN there.
  When you come back, the app asks whether it went through; *Yes* logs it.

Notes:
- If the QR has its own amount, that amount is used.
- Some shop QRs are signed; those are passed on unchanged, so you type the
  amount in the UPI app yourself.
- BHIM on iPhone may refuse payment links to personal UPI IDs, and PhonePe
  may decline them "for security reasons". Shop (merchant) QRs are more
  likely to work. If one app refuses, try another from the list.
- The app never sees whether the payment succeeded; it only logs what you
  confirm.

## Your data

Everything stays on your phone in the browser's storage. No server, no
analytics. Export a backup from Settings now and then. Data from the older
version of the app is moved over automatically (as *Personal*).

## Deploy it (5 minutes, pick one)

You need real `https://` hosting so it installs and works offline as an app.

### Option A — GitHub Pages (free, what I'd use)
1. Create a new **public** GitHub repo (e.g. `weekly-gate`).
2. Upload everything in this folder to the repo root
   (drag-and-drop on github.com works fine, or `git push`).
3. Repo **Settings → Pages → Source: Deploy from a branch → main → / (root) → Save**.
4. After ~1 minute your app is live at `https://<your-username>.github.io/weekly-gate/`.

### Option B — Netlify Drop (no account needed, fastest)
1. Go to **app.netlify.com/drop** on your laptop.
2. Drag this whole folder onto the page.
3. You get an `https://...netlify.app` URL instantly.

## Install it on your iPhone

1. Open your deployed URL in **Safari**.
2. Tap **Share → Add to Home Screen → Add**.
3. Open it from the home-screen icon from now on.

## Project structure

```
weekly-gate/
├── index.html         — the whole UI (calendar views, add sheet, settings)
├── manifest.json      — makes it installable as a home-screen app
├── service-worker.js  — basic offline shell caching
├── css/style.css       — styling
├── js/
│   ├── storage.js     — entries, settings, week math, backup
│   ├── app.js          — views, add/edit sheet, settings
│   └── pay.js          — Scan & pay: QR scanner, UPI app links, confirm
└── icons/             — home-screen icon
```

Everything is plain HTML/CSS/JS — no build step, no npm install. Edit and
re-deploy any time.
