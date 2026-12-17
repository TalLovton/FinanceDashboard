# M3c owner smoke checklist

Run this yourself after M3c is committed. It uses only the synthetic demo data (`fixtures/`), the local API and the Vite dev server. No cloud, no bank, no real records.

## 1. Start (two terminals)

**Terminal 1: Owner API** (from the repo root). Choose any token, keep it only in your shell, never commit it or paste it into a file.

```bash
export OWNER_DEV_TOKEN="<choose-a-random-string>"
export OWNER_SEED_DEMO=1
uv run uvicorn services.owner.app:app --port 8000
```

**Terminal 2: portal** (from `portal/`). Use the same token: the Vite dev server adds it to `/v1` requests on the Node side, so it never reaches the browser bundle.

```bash
export OWNER_DEV_TOKEN="<the same string>"
npm install   # first time only
npm run dev
```

Open the URL Vite prints (normally http://localhost:5173). If the API is on another port: `export OWNER_API_URL=http://127.0.0.1:<port>` before `npm run dev`.

Seed data is in memory: restarting the API resets it (so T09 can be repeated).

## 2. Checklist

| # | Check | Expected | OK |
|---|---|---|---|
| 1 | Dashboard loads, demo badge shown, "נתונים עד 15.12" | KPI row, savings card, breakdown, warnings, top ten, trend all visible | ☐ |
| 2 | **T03**: compare the dashboard with `fixtures/expected.json` (expense, average daily, cash flow, income, plan) | numbers match to the agora | ☐ |
| 3 | Source filter: choose a card | expense metrics say "לפי המסנן שנבחר"; cash flow and budget still say "ברמת משק הבית" (T05) | ☐ |
| 4 | Click a category bar | transactions page opens filtered by that category | ☐ |
| 5 | Warnings: "הצג עסקאות" on duplicates / subscriptions | only those transactions are listed | ☐ |
| 6 | "איפה אפשר לצמצם?" | toast "השאלה הועתקה"; paste somewhere: month, filters, coverage, data version, category totals only. No merchant names, ids or card numbers | ☐ |
| 7 | Transactions: search, category filter, "טעינת עסקאות נוספות" | list narrows / pages | ☐ |
| 8 | Change a category inline | updates; dashboard breakdown changes after reload | ☐ |
| 9 | Duplicate review (a row tagged "חשד לכפילות") | dialog shows the pair; choosing a decision says "עדיין לא זמין" and nothing breaks | ☐ |
| 10 | Plan: change savings target above income | confirmation dialog; cancel leaves it unsaved | ☐ |
| 11 | Plan: set next month, save | "התכנון נשמר", "תקף מחודש ..."; the previous month still shows its old plan (T10) | ☐ |
| 12 | **T09**: Imports -> choose the checking source -> upload `fixtures/delta.csv` -> preview shows rows, totals, coverage -> "אישור ייבוא" (try a double click) | one import; "הייבוא הושלם"; new data version shown; dashboard numbers change | ☐ |
| 13 | Sync button (top bar refresh) | plain Hebrew "סנכרון הבנק כבוי", not an error | ☐ |
| 14 | Settings: theme, privacy, sources list (read-only), bank "קריאה בלבד · כבוי", versions | all present | ☐ |
| 15 | Privacy mode on, visit every page | every amount shows "•••• ₪" | ☐ |
| 16 | Stop the API, press retry on the dashboard | error with a trace/connection message and a retry button; restart API and retry works | ☐ |

## 3. Visual pass

Check each of 360 px, 768 px and 1280 px wide (browser dev tools), in **light**, **dark** and **privacy** mode:

- ☐ 360: bottom nav, no sidebar, transactions as cards, no horizontal scroll, KPI 1 per row
- ☐ 768: KPI 2 per row, sidebar visible
- ☐ 1280: KPI 4 per row (+ 2 below), table view for transactions
- ☐ Right-to-left everywhere; the trend chart has the earliest month on the right
- ☐ Light, dark and privacy look consistent; text readable

## 4. Keyboard-only pass (Imports)

Using only Tab / Shift+Tab / Enter / Space / arrows / Esc:

- ☐ reach the source select and open it, pick a source
- ☐ reach the file input and choose a file
- ☐ submit the upload
- ☐ reach "אישור ייבוא", activate it
- ☐ with a file that has row errors: the partial confirmation dialog traps focus, Esc closes it, focus returns to the button
- ☐ focus ring always visible

Record results (and anything odd) in `docs/evidence/M3c-summary.md` under "Owner smoke".
