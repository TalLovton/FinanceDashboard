# Task M3c · Pages wired to the Owner API (DS-4) — completes P2

Status: **Ready to run** · Milestone: M3 (P2 app), part 3 · Team: Frontend (+ Unit Testing)
Skills: `senior-frontend-dev`, `unit-testing` · Model: **Sonnet** (Plan mode for the plan). `test-runner` for Python runs.

## Pre-flight (owner, before starting this task)
1. M3a + M3b committed on `m3_portal`, pushed, PR merged to `main`.
2. `git switch main && git pull`
3. `git switch -c feat/m3c-pages`
4. Claude Code: `/clear`. First action: `git status` + `git branch --show-current`; **stop and report** if not clean or not on `feat/m3c-pages`. Do not continue on a dirty tree, even if asked to skip pre-flight.

Read first: `docs/01-Product.md` (whole), `docs/05-Acceptance.md` T03–T10 + "שאלה מוכנה ל־Claude", `docs/06-Design-System.md` §6, §9–12, `docs/contracts/owner-api.openapi.json`, `.claude/skills/senior-frontend-dev/SKILL.md` §5 (API rules).

## Scope

### 0. Doc fix (owner-approved)
`docs/06-Design-System.md` §3.1: `status.warningText` light contrast is **7.16:1 on `status.warning.bg`** (where it is used); the 7.95 figure was against `bg.surface`. Write "7.16 (on warning.bg)". Bump to v1.2 + CHANGELOG line. No other 06 edits.
Also in `portal/vite.config.ts`: replace `__dirname` with `import.meta.dirname` (Vite native config loader warning).

### 1. Data hooks (`hooks/`, one job each)
`useDashboard(month, filters)`, `useTransactions(range, filters, cursor)`, `usePlan(month)`, `useImportFlow()`, `useJob(id)` with polling that stops on terminal status or timeout, `AbortController` cancellation, `Remote<T>` states, `409` handling (reload + Hebrew message), `traceId` surfaced. Filters live in URL search params.

### 2. Pages
| Page | Content (01-Product order) |
|---|---|
| לוח בקרה | KPI row (4 on desktop, 2/1 on mobile), SavingsCard + "איפה אפשר לצמצם?" button, CategoryBreakdown (click → transactions filtered), warnings (3 groups, "הצג עסקאות"), TopTenList, TrendChart, CoverageNotice, DataStatus with demo badge |
| עסקאות | table (desktop) / cards (mobile), filters, search, cursor paging, inline category change via `PATCH` with `If-Match` (409 → reload + message), duplicate review shows the pair (`reviewDecision` is 501 → show "not available yet", no crash) |
| תכנון וחיסכון | P and S per month via `PUT /v1/plan/{month}` with `Idempotency-Key`; deficit warning when S > P (explicit confirm, `allowDeficit`); shows from which month it applies; closed months unchanged (T10) |
| ייבוא קבצים | choose source → upload → preview (10 sample rows, debit/credit totals, row errors by number, coverage) → explicit confirm (partial needs extra confirm) → job progress → dashboard refreshes to the new `dataVersion` (T09). Double-click on confirm must not create a second import |
| הגדרות | theme, privacy mode, sources list (read-only), bank status "קריאה בלבד · כבוי", app/data/algorithm versions |
- **Sync button** in TopBar: calls `POST /v1/sync`; `409 BANK_DISABLED` is shown as an expected state in plain Hebrew, not an error toast.
- **"איפה אפשר לצמצם?"**: copies a prepared Hebrew question with month, filters, coverage, data version and the filtered category totals **only** (no transaction ids, no account/card numbers, no merchant names beyond categories). Uses `navigator.clipboard`, with a fallback dialog showing the text. No model call (D1).

### 3. Tests
- Hook tests with a mocked `fetch` returning responses recorded from the M2 API shapes (validate mocks against `api.ts` types).
- Page tests: T03 numbers on the dashboard from `p1-snapshot-v1.json`; T05 card filter changes expense metrics only (cash flow/budget keep household label); T06 warnings visible; T07 top-10 order; T08 savings card values; T09 import flow → new version shown, double confirm sends one commit (same `Idempotency-Key`); T10 plan change for January leaves December unchanged.
- Copy-question test: text contains month/filters/version/category totals and **no** ids, card/account numbers or merchant names.
- `jest-axe` on every page; privacy mode masks every amount on every page.

### 4. Owner smoke script
`docs/evidence/M3c-smoke.md`: exact steps for the owner to run API + portal locally (two terminals, the dev token set **by the owner** in their shell, never committed), and a checklist: 360/768/1280 widths, light/dark/privacy, T03/T09 by eye, keyboard-only pass on the import flow.

## Out of scope
Cognito, Amplify, deploy (M4); Playwright e2e and visual regression (M5); AI features (D1); export/revert endpoints.

## Acceptance criteria
- [ ] Pre-flight passed on a clean tree.
- [ ] 06 v1.2 fix done.
- [ ] 5 pages working against the typed client; all API rules from skill §5 applied (state each).
- [ ] T03, T05–T10 covered by page/hook tests; copy-question privacy test green.
- [ ] `npm run typecheck lint test build check:ds check:api` green; Python + hooks green via `test-runner`.
- [ ] No client-side money math beyond formatting (grep as in M3b).
- [ ] Smoke checklist written for the owner.

## Definition of Done
Evidence in `docs/evidence/M3c-summary.md`; owner runs the smoke checklist, commits, pushes, PR; "M3c ready" to the Team Lead. P2 complete after owner smoke passes.
