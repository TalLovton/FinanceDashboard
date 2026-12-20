# Task M5 · QA: acceptance run, edge-case gap fill, export, e2e (local only)

Status: **Ready to run** · Milestone: M5 (P4, local part) · Teams: QA (lead) + Unit Testing + Backend/Frontend for fixes
Skills: `senior-qa` (Mode B), `unit-testing`, `senior-backend-dev`, `senior-frontend-dev` · Model: **Opus in Plan mode** for the gap analysis, **Sonnet** for fixes/tests. `test-runner` for all runs.
D11: no AWS. Everything against the local API + portal (SQLite) and moto.

## Pre-flight (owner)
1. M4 PR (`feat/m4a-dynamo-lambdas` → `main`) merged.
2. `git switch main && git pull && git switch -c feat/m5-qa`
3. Claude Code: `/clear`; verify clean tree + branch; stop and report otherwise.

Read first: `docs/05-Acceptance.md` (whole), `.claude/skills/senior-qa/SKILL.md`, all `docs/evidence/M*-summary.md` "Not done / open" sections.

## Scope

### 1. Gap analysis first (deliverable before any code)
`docs/evidence/qa/M5-gap-analysis.md`: a table of **every** item in 05 (T01–T10, each edge-case bullet in "טווחי זמן", "קבצים", "זהות", "חיסכון", "שירות ענן", "הרשאות ותצוגה", "סיווג", "שאלה מוכנה ל־Claude", and the "תנאי מסירה לגרסת קבצים" list) → existing test(s) by id, or **GAP**, or **N/A until deploy** (with reason). Show it to the owner in Plan mode; then fill the gaps.

### 2. Fill test gaps (tests first)
Unit/integration tests for every GAP that is testable locally. Known candidates from earlier summaries: Windows-1255 + Hebrew headers, Excel date cells vs text, debit/credit in one row (fixture adapter: document N/A), installments, foreign currency without final ILS amount (row goes to review, no invented rate), pending→posted across imports, partial refund next month, travel timezone, DST, concurrent plan edits (409), connection lost before confirm.

### 3. Missing feature required by the delivery conditions: export
05 "תנאי מסירה" requires export and restore. Implement `GET /v1/export?from&to&format=csv` (owner-only, streamed, UTF-8 with BOM for Excel Hebrew, **formula-injection guard** for cells starting with `= + - @ \t \r`, no internal ids beyond a stable export id). Add a Settings button in the portal. Restore = document + test a "re-import the export" round trip (same totals, no duplicates). Update OpenAPI snapshot deliberately; regenerate `api.ts`.

### 4. Known defects to fix
- Flaky `test_logging_privacy` (M4c): make it deterministic (inject trace id), prove with 200 loop runs.
- Portal bundle 851 kB: lazy-load the chart module and overlays (`React.lazy`), report new sizes.
- Trend 3/6/12 view does nothing: either add an optional `months` query param to `GET /v1/dashboard` (additive) or remove the control. Prefer the param; owner already approved the UI.

### 5. End-to-end (Playwright, local)
- Add `@playwright/test` + `@axe-core/playwright` as **portal dev dependencies** (owner approval is given by this task; nothing else). Chromium only.
- A script starts API (seeded demo, dev token generated per run, never written to disk) + Vite, runs: T03 dashboard numbers, T05 filter, T09 import of `delta.csv` with double-click, T10 plan, privacy mode on all pages, sync BANK_DISABLED, axe on every page, keyboard-only import flow.
- Screenshots of each page at 360 / 768 / 1280 in light + dark → `docs/evidence/qa/screens/` (synthetic data only). No visual-diff service.
- Performance (05 "שירות ענן"): 50 dashboard opens, report p95 load time locally (label it "local, not cloud").

### 6. QA report
Run `senior-qa` Mode B → `docs/evidence/qa/M5-acceptance-report.md`: T01–T10 + edge cases with PASS / FAIL / N/A-until-deploy, evidence links, and a go / no-go for "file version, private" per 05 delivery conditions (excluding items that need AWS).

## Acceptance criteria
- [ ] Gap analysis approved by owner before fixes.
- [ ] Every locally testable 05 item has a passing test; remaining items marked N/A with reason.
- [ ] Export + re-import round trip green; formula-injection test green.
- [ ] Flaky test fixed (200/200); bundle reduced (sizes before/after); trend months param or control removed.
- [ ] Playwright suite green; screenshots committed; p95 reported.
- [ ] All suites green (Python, hooks, portal, infra, e2e) with counts.

## Definition of Done
QA report with go/no-go; owner commits, pushes, PR; "M5 ready". After M5 the code side of v1 (file version) is complete; deploy waits for D11.
