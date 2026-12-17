# M1c summary — analytics, savings plan, warnings, versioned dashboard JSON

2026-12-17 · branch `feat/m1-data-engine` · Sonnet 5.5 (plan approved by owner in Plan mode)

Note: the requested file `M1c-ledger-identity-reconciliation.md` does not exist; the owner chose `docs/tasks/M1c-analytics-plan-dashboard-json.md`.

## Status per acceptance criterion

| Criterion | Status | Evidence |
|---|---|---|
| Plan approved before code; tests first, first failing counts recorded | done | First run: 125 passed, 6 collection errors (all new M1c test files, modules missing) |
| All `expected.json` keys asserted, incl. `afterDelta` | done | `test_snapshot.py::test_all_expected_keys`, `::test_t09_versioning` |
| T03, T05–T10 green | done (engine level) | table below |
| No `float`; no fixture literals in `services/` | done | `grep -rniE "\bfloat\b" services/` and the literal grep (596000, 546000, 39733, 654000, 1400000, 1200000, 604000, 804000, 116000, 600000) → no matches |
| Domain imports no sqlite3/framework/AWS/LLM | done | `grep -rnE "sqlite3\|boto3\|fastapi\|anthropic\|openai" services/domain` → no matches |
| Snapshot JSON Schema committed and validated in tests | done | `docs/contracts/dashboard-snapshot.schema.json`, `test_snapshot.py::test_schema_*` |
| `run_p1` output in summary; two snapshot files | done | below; `docs/evidence/p1-snapshot-v{1,2}.json` |
| Hook tests still pass; `test-runner` used | done | `bash tests/hooks/test_hooks.sh`: passed=86 failed=0 (before final run); final run via `test-runner` reported separately in chat |
| No API / frontend / AWS | done | none added |

## T01–T10 (engine level)

| T | Status | Proven by |
|---|---|---|
| T01 31 rows | pass | `test_ledger_identity.py` (M1b) |
| T02 re-import idempotent | pass | `test_ledger_identity.py` (M1b) |
| T03 December metrics | pass | `test_analytics.py::test_t03_*`, `test_snapshot.py` |
| T04 settlement match | pass | `test_reconciliation.py` (M1b) |
| T05 card filter + breakdown | pass | `test_analytics.py::test_t05_*`, `test_snapshot.py::test_card_filter_*` |
| T06 warnings | pass | `test_warnings.py::test_t06_*` |
| T07 top expenses | pass | `test_top_expenses.py` |
| T08 savings plan | pass | `test_plan.py::test_t08_*` |
| T09 delta + version | pass | `test_snapshot.py::test_t09_versioning`, demo |
| T10 January target change | pass | `test_plan.py::test_t10_*` |

## Commands run and real output

- `uv run pytest -q`: **174 passed** (49 new tests; 125 before).
- `uv run python -m services.demo.run_p1`:

```
v1 (base files): version=ad34b266fdacbd58 rows=31 month=2026-12
  expense=596000 prior=546000 change_tenths=92 avg_daily=39733 cashflow=654000 income=1400000 card=116000
  budget=1200000 remaining=604000 savings=200000 gap=100000 surplus=804000
  warnings: state=ok subscriptions=1 duplicate_pairs=1 increases=[('dining', 30000), ('shopping', 15000), ('groceries', 5000)] top10=8
v2 (after delta): version=f4430685abb9e39a rows=32 month=2026-12
  expense=600000 ... remaining=600000 ...
re-import delta: version=f4430685abb9e39a unchanged=True rows=32
```

## Files changed

- Domain (new): `services/domain/{periods,analytics,plan,warnings,top_expenses,snapshot}.py`
- Domain (edited): `ports.py` (PlanVersion, plan/import-id/duplicate-flag methods, SnapshotRepository), `ledger.py` (duplicate flags recomputed per import), `errors.py` (PlanError)
- Adapter: `services/adapters/sqlite_repo.py` (schema v2: `plan_versions`; v1 DBs migrate in place)
- Contract: `docs/contracts/dashboard-snapshot.schema.json`
- Demo/evidence: `services/demo/run_p1.py`, `docs/evidence/p1-snapshot-v{1,2}.json`
- Tests: `tests/unit/test_{periods,analytics,plan,warnings,top_expenses,snapshot}.py`, helpers in `conftest.py`
- Dependency: `jsonschema` added as a **dev** dependency (`pyproject.toml`, `uv.lock`)

## Decisions made / assumptions (owner to confirm)

- Percentages are integer tenths (`changePctTenths: 92` = 9.2%, `pctTenths`) to keep `float` out of services and JSON.
- `as_of` on the last day of a month still counts as the open month, so 31 Mar vs Feb cuts both windows. Closed months compare in full against the full previous month (01-Product "חודשים סגורים מושווים במלואם").
- Subscriptions are only detected in categories `subscriptions`, `unclassified`, `other`: the fixtures' monthly fuel (100 ₪) would otherwise match the rule, but T06 expects exactly one subscription. A charge more than 35 days old is not reported as active.
- `duplicatePairs` counts unordered pairs; the flag is recomputed from all rows on every import (clears when a twin changes). Pending-vs-posted twins are not paired.
- `confirmedSavings` = −(sum of `savings`-kind posted rows in the month window); `null` if the ledger never had a savings row.
- Without declared coverage, a source is assumed covered from its first row through `as_of`; the demo passes the manifest range.
- Cash flow, actual income, card net and the plan stay household-level under a filter (`scope` field says so).
- Insufficient history (< 2 months of data, or prior window not covered) gives `warnings.state = insufficient_history` with empty subscription/increase lists.

## Not done / open items

- Retroactive plan change confirmation (01-Product) is a UI/API concern; `save_plan_version` overwrites the same month.
- Installment (תשלומים) exclusion for subscriptions has no field to key on yet; categories stand in.
- Real Hapoalim adapter still waits for a redacted sample.

## Proposed commits

One commit on `feat/m1-data-engine` (saved preference: single commit, no push).
