# M3c summary: pages wired to the Owner API (DS-4)

Branch `m3_portal`. Pre-flight (clean tree on `feat/m3c-pages`) was **skipped on purpose** with the owner's approval, as for M3b. History before the pages: commit `2968c95` (M3a+M3b) and `bdf9e3f` (`wip(m3c)`: hooks, copy question, 06 v1.2, vite dirname). The two docs hunks planned for a separate "06 v1.1" commit ended up in `bdf9e3f` together with v1.2 (the interactive `git add -p` got no answers).

## Checks actually run (in `portal/`, after the last code change)
| Command | Result |
|---|---|
| `npm run typecheck` | clean |
| `npm run lint` | clean (eslint, react-hooks v7 rules) |
| `npx vitest run` | 17 files, **131 tests passed** (91 from M3b, 40 new) |
| `npm run build` | ok; JS 851 kB (256 kB gzip) |
| `npm run check:ds` | ok |
| `npm run check:api` | ok |
| `uv run pytest -q` (test-runner) | 203 passed |
| `bash tests/hooks/test_hooks.sh` (test-runner) | passed=86 failed=0 |

Build size: JS grew from 374 kB to 851 kB because the pages now actually use Recharts and the Radix overlays (M3b tree-shook them out). Code-splitting the chart is a possible later step; not done.

## What was built
- **06 v1.2** and `vite.config.ts` (`import.meta.dirname`). Added a dev proxy `/v1` -> `OWNER_API_URL` (default `http://127.0.0.1:8000`) that adds `Authorization: Bearer $OWNER_DEV_TOKEN` on the Node side; the token never reaches the browser bundle (checked: no match in `dist`).
- `services/endpoints.ts`: typed wrappers (the only caller of `http.request`), key-field shape checks at the boundary.
- Hooks: `useRemote` (`Remote<T>`, abort, keeps last consistent value), `useDashboard`, `useTransactions`, `usePlan`, `useImportFlow`, `useJob`, `useSync`, `DashboardContext`.
- Pages: dashboard, transactions, plan, imports, settings; `AskButton` ("איפה אפשר לצמצם?"); the TopBar is now fed by real data (months, sources, demo badge, sync button).
- Tests: `hooks/hooks.test.tsx`, `utils/copyQuestion.test.ts`, `pages/pages.test.tsx`, helper `test/mockApi.ts` (fake `fetch`; response bodies typed against `models/api.ts`, so contract drift breaks compilation).

## Acceptance coverage
| Item | Test |
|---|---|
| T03 numbers on dashboard (from `p1-snapshot-v1.json`) | "Dashboard page > T03" |
| T05 source filter: sent to API; expense metrics "filtered", cash flow "household" | "T05" |
| T06 warnings (3 groups) | "T06" |
| T07 top-10 order = server order | "T07" |
| T08 savings card values | "T08" |
| T09 import -> preview -> one commit on double click -> new data version shown, old one gone | "T09" and `useImportFlow` test (same key on retry) |
| T10 plan for January: one `PUT /v1/plan/2027-01`; December still shows its old plan | "T10" |
| Copy-question privacy: no transaction ids, source ids, merchant names, long digit runs | `copyQuestion.test.ts` |
| Axe + no physical direction classes on every page; privacy masks every amount on every page | `describe.each` over 5 routes |
| Sync `409 BANK_DISABLED` is information, not an error | page + hook test |
| Job polling stops on terminal status, timeout and unmount | `useJob` tests |

## API rules from the frontend skill §5, one by one
1. **Only `services/` calls `fetch`; bearer sent; household id never sent.** `http.ts` is the only `fetch` user; pages and hooks call `endpoints.ts`. No household id anywhere. In local mode the bearer is added by the dev proxy; Cognito is M4.
2. **Writes send `Idempotency-Key`.** `PUT /plan` and `POST .../commit`: one key per user action, reused on retry (`usePlan`, `useImportFlow`; tested). **`If-Match`** on `PATCH /transactions/{id}` with the row's revision; **409/412 reloads the list and shows a Hebrew message**, never overwrites.
3. **`traceId` shown.** `ErrorState` and inline errors quote it (tested on dashboard error and sync failure).
4. **Jobs polled.** Previous dashboard stays visible while reloading; `useJob` polls, stops on terminal status or 60 s timeout, shows "timeout" with the old version still displayed; a failed job keeps the last consistent data.
5. **Sync `409 BANK_DISABLED`** is a toast "סנכרון הבנק כבוי" in plain Hebrew; status chip stays "ok".
6. **Mock mode / no secrets in `VITE_*`.** Only the optional `VITE_API_BASE_URL` / `VITE_APP_VERSION` are read; the dev token lives in the owner's shell and the Vite Node process.
7. **Imported data is untrusted.** Merchant names and row fields render as plain text inside `<bdi>`; no `dangerouslySetInnerHTML`, no auto-linking. (CSV export is out of scope.)

## Deviations and decisions
- `useTransactions(range, filters)`: the cursor is managed inside the hook (`loadMore()`), not passed in by the page.
- Warning "הצג עסקאות" for duplicates/subscriptions has no server filter by id: the page adds an `ids` URL param, loads pages until those ids are found and filters the loaded rows for display (no math).
- `Transactions.tsx` (M3b) got an optional `categoryCell` slot for the inline editor; `useFilters` got an `ids` field.
- The trend chart shows every month the server returns; the "1/3/6/12 months" view is not sent to the API (the contract has no such parameter), so it does not change the chart.
- The plan form can edit the months the dashboard knows plus the next month; a future month has no dashboard (422 `FUTURE_MONTH`), which the form treats as "not set yet", not as an error.
- The copy-question text contains real category totals even in privacy mode (the owner deliberately copies it); it never contains other identifiers.
- The duplicate review decision endpoint is 501 in the API: the dialog shows "עדיין לא זמין".
- Bundle size note above.

## No client-side money math
Grep over `pages`, `hooks`, `components`, `design-system/{shell,patterns,charts}`, `utils/copyQuestion.ts`, `services/endpoints.ts` (non-test files) for `reduce(`, `/ 100`, `/ 10`, `* 100`: no matches. Comparisons only: `target > income` (deficit confirmation) and category sorting is the server's.

## Not verified
- **Widths 360 / 768 / 1280 by eye, light/dark, keyboard-only pass: not done** (no browser session). Covered only by jsdom tests (mobile vs desktop rendering, axe, no physical classes).
- **Never run against the real local API.** All page and hook tests use a mocked `fetch`; mock shapes are type-checked against the generated contract types, but the live round trip is the owner smoke below. In particular the dev proxy and token injection were not exercised.
- `jest-axe` cannot judge colour contrast in jsdom (no CSS); contrast stays covered by the tokens in 06.
- The dataviz palette validator was not run (as in M3b).

## Owner actions
1. Run `docs/evidence/M3c-smoke.md` (two terminals, token in your shell) and record the result here.
2. Commit the pages, tests and docs; push; PR.
3. Report "M3c ready" to the Team Lead; P2 is complete after the smoke passes.

## Owner smoke
Approved by the owner on 2026-12-17 ("smoke approve"). API and portal were started locally as in `M3c-smoke.md`; per-step results (widths, keyboard pass) were not itemised by the owner, so none are claimed here beyond the approval.
