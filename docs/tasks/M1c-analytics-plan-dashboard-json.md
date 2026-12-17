# Task M1c · Analytics, savings plan, warnings, versioned dashboard JSON

Status: **Ready to run** · Milestone: M1 (P1 data engine), part 3 of 3 — closes P1
Teams: Unit Testing (tests first) → Backend · Skills: `unit-testing`, `senior-backend-dev`
Recommended model: **Opus in Plan mode** for the plan (all money math lives here), then **Sonnet** to execute. `test-runner` subagent for every test run.
Session rules: `/clear` first. Branch `feat/m1c-analytics` from `main` after M1a+M1b are merged. Do NOT commit or push. Summary: `docs/evidence/M1c-summary.md` (template).

Read first (authoritative, do not re-derive from memory):
- `docs/01-Product.md`: "הגדרות חשבונאיות מחייבות", "תקציב בשיטת חיסכון תחילה", "מתי להדליק נורת אזהרה", "מה רואים במסך" items 2–7.
- `docs/05-Acceptance.md`: T03, T05–T10 and edge cases "טווחי זמן" and "חיסכון".
- `fixtures/expected.json` (every key), `fixtures/manifest.json`.
- Existing M1b code: `services/domain/{ledger,reconciliation,categorize,ports}.py`.

## Scope

### 1. Period and coverage (`services/domain/periods.py`)
- Month window for an `as_of` date; current month = day 1..as_of; closed month = full month.
- Comparable prior window: same number of days in the previous month; if the previous month is shorter, cut both windows to the common length and expose the dates used.
- Coverage per source; a month with partial coverage is flagged and never compared against a full month.
- Edge tests: 31 Mar vs Feb (incl. leap 2028), year boundary, day 1 of month, partial card coverage.

### 2. Metrics (`services/domain/analytics.py`) — pure functions over ledger rows
Exactly as defined in 01-Product; output keys mirror `expected.json`:
`expense` (E), `priorComparable`, `changePct` (1 decimal, rounded at the end), `averageDaily` (agorot, rounding rule from 01-Product), `netCashflow` (checking posted rows incl. settlements and savings transfers; card purchases excluded), `bankBalance` (only if reported by source; else `null`, never inferred), `actualIncome` (I), `cardNet` (card filter), `categoryBreakdown` (sum incl. unclassified == E; % of positive E), `topExpenseCount`.
- Only posted transactions; settlements, internal transfers and savings transfers are never expense; refunds reduce E by posting date.
- Rounding: integer agorot throughout; percentages via integer/Decimal arithmetic, rounded half-up at the end. No `float`.

### 3. Savings-first plan (`services/domain/plan.py`) — implement `PlanRepository`
- P, S per effective month; change applies from the selected month onward; earlier months unchanged (T10).
- B = P − S; R = B − E ("חריגה" when negative); A = verified savings transfers − withdrawals; gap = max(0, S − A); accounting surplus = I − E. Unknown A when no tracked source → `null`.
- Validation: non-negative, ≤2 decimals; S > P allowed only with an explicit `allow_deficit=True`.
- T08 and T10 proven by tests.

### 4. Warnings (`services/domain/warnings.py`) — thresholds as named constants
- Subscription, suspected duplicate charge, top-3 increases: rules exactly per the 01-Product table (windows, tolerances, exclusions, secondary sort by category code, "new" when base is 0).
- Reuse the M1b duplicate-candidate flag as input; recompute flags when a twin changes (closes M1b open item).
- Insufficient history → explicit `insufficient_history` state, not "no warnings".
- T06: 1 subscription (60 ₪ × 3 months), 1 duplicate pair (200 ₪ on 8.12), increases dining 300 / shopping 150 / groceries 50.

### 5. Top 10 (`services/domain/top_expenses.py`)
- Expenses only (no refunds, salary, settlements, savings); sort amount desc, date desc, stable id; max 10 after filters. T07 (8 in December; first = rent 4,500 ₪) + synthetic 14-expense case → 10.

### 6. Dashboard snapshot (`services/domain/snapshot.py`)
- `build_snapshot(repo, as_of, month, filters) -> dict` with `schemaVersion`, `algorithmVersion`, `dataVersion` (new on every committed import; stable on re-import no-op), `asOf`, `coverage`, `kpis`, `plan`, `categoryBreakdown`, `warnings`, `topExpenses`, `trend` (monthly expense vs income, partial month flagged, target line), `sources` status, `demo: true` for synthetic data.
- All money as integer agorot (≤ 2^53−1). No Hebrew labels in the domain (codes only).
- Filters: account/card filter changes expense metrics, average, comparison, warnings, top-10; cash flow and household budget stay at household level and say so (`scope` field).
- Write a JSON Schema for the snapshot at `docs/contracts/dashboard-snapshot.schema.json` and validate the output against it in a test (this becomes the input for M2's OpenAPI). `jsonschema` may be added as a **dev** dependency only.

### 7. Demo (`services/demo/run_p1.py`)
Full P1 run: import both fixtures, print the December snapshot summary, import `delta.csv`, print the new version (T09: E 6,000 ₪, R 6,000 ₪, 32 rows, new `dataVersion`), re-import → same version. Write the two snapshots to `docs/evidence/p1-snapshot-v1.json` and `-v2.json` (synthetic data only).

## Tests first (`tests/unit/`, T-ids in docstrings)
`test_periods.py`, `test_analytics.py` (T03, T05), `test_plan.py` (T08, T10, deficit/zero/edge), `test_warnings.py` (T06 + negative cases), `test_top_expenses.py` (T07), `test_snapshot.py` (schema validation, filters, T09 versioning).
Every expected number comes from `expected.json` or is computed in the test from raw fixtures. Grep proof that no fixture total appears as a literal in `services/`.

## Acceptance criteria
- [ ] Plan approved in Plan mode before code; tests first (first failing counts recorded).
- [ ] All `expected.json` keys asserted by tests, incl. `afterDelta`. T03, T05–T10 green.
- [ ] No `float`; no fixture literals in `services/` (show both greps).
- [ ] Snapshot JSON Schema committed and validated in tests.
- [ ] `run_p1` demo output (short) in the summary; two snapshot files in `docs/evidence/`.
- [ ] Hook tests still pass. `test-runner` used.
- [ ] No API/FastAPI, no frontend, no AWS (that is M2+).

## Definition of Done
P1 complete: evidence in `docs/evidence/M1c-summary.md` with a T01–T10 status table (engine level). Owner commits; tells the Team Lead "M1c ready".
