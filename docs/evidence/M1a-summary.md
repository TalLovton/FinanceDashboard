# M1a summary

2026-12-16 · branch `feat/m1a-parsers` (renamed by owner from `infrastructure_branch`) · Sonnet 5.5 (main session), Haiku (`test-runner`).

## Status per acceptance criterion

| Criterion | Status | Evidence |
|---|---|---|
| `.claude/agents/test-runner.md` and `code-explorer.md` exist, load, and `test-runner` was used | done | Both files exist (format checked against https://code.claude.com/docs/en/sub-agents). The first call returned "Agent type 'test-runner' not found"; once the agents loaded, `test-runner` ran the suite: pytest 86 passed, hooks passed=86 failed=0. |
| `TEMPLATE-summary.md` and `M1a-summary.md` exist | done | this file and `docs/evidence/TEMPLATE-summary.md` |
| Tests written before implementation | done | First run, tests only: `5 errors in 0.20s` (5 collection errors, `ModuleNotFoundError: services.domain.errors`; 0 passed). Implementation was written after that run. |
| `uv run pytest -q` green; hook tests ≥ 86 | done | `86 passed` (1 smoke + 85 new); hooks `passed=86 failed=0` |
| T01 parse counts proven by test (14 / 17 / 31 / delta 1) | done | `tests/unit/test_preview_fixtures.py::test_t01_row_counts_and_distinct_ids` and `test_t01_totals_match_raw_files` (totals computed from the raw files in the test). T01 is only partial overall: import persistence and dedupe are M1b. |
| No `float` in `services/` | done | `grep -rn "float" services/` printed nothing (exit 1) |
| No new runtime dependency except `openpyxl` | done | `openpyxl>=3.1.5` moved from the dev group to `dependencies`; `uv.lock` updated. |
| No persistence, dedupe, categorization or analytics | done | none written |

## Commands run and real output

- `uv run pytest -q` (tests only, before implementation): `5 errors in 0.20s`
- `uv run pytest -q` (after): `86 passed in 1.39s`
- `bash tests/hooks/test_hooks.sh`: `passed=86 failed=0`
- `uv run python fixtures/check_fixtures.py` (data check, not a product test): `Demo data verified: 31 rows + 1 delta, two settlements, 5960 -> 6000 ILS`
- `grep -rn "float" services/`: no output

## Files changed

- Workflow: `.claude/agents/test-runner.md`, `.claude/agents/code-explorer.md`, `CLAUDE.md` (one line), `docs/evidence/TEMPLATE-summary.md`, `docs/evidence/M1a-summary.md`
- Domain: `services/domain/{errors,money,dates,models}.py`
- Imports: `services/imports/{limits,table,csv_reader,xlsx_reader,fixture_adapter,preview}.py`
- Tests: `tests/unit/{conftest,test_money,test_dates,test_csv_reader,test_xlsx_reader,test_preview_fixtures}.py`
- Dependencies: `pyproject.toml`, `uv.lock`

## Decisions made / assumptions

- `total_debit_agorot` is the positive magnitude of the negative amounts; `total_credit_agorot` is the sum of the positive amounts. (Please confirm.)
- `ImportPreview.row_count` is the data rows read (valid + errored). `rows` holds only valid rows.
- CP1255 is only decoded when passed explicitly; auto mode raises `bad_encoding` on non-UTF-8 bytes.
- Numeric xlsx cells go through `Decimal(repr(value))` in `parse_amount`, never through arithmetic on the cell's native type.
- xlsx formula = cell with `data_type == "f"`; it is marked as `FormulaCell`, never evaluated, and makes the row a `formula_not_allowed` error. A string cell that merely starts with `=` stays text, as in CSV.
- Each bad row yields at most one `RowError` (the first problem found).
- Extra guard beyond the task: xlsx larger than 100 MB uncompressed is rejected (zip-bomb guard).
- Required columns: id, source, date, kind, alias, amount_ils, currency, status. `category` and `cycle` are optional. Missing ones → file error `missing_columns`.
- The row's `source` value must equal `Source.id`, and its currency must equal `Source.currency`.

## Not done / open items

- Not checked in the xlsx reader: macro, external-link and password-protected files (docs/02 mentions them). Password-protected files fail as `corrupt_file`. Add a deliberate check later if wanted.
- Mixed debit and credit columns in one row is not applicable to the fixture format (single signed `amount_ils`); it belongs in the real bank adapter.

## Proposed commits

1. `chore(agents): add test-runner and code-explorer subagents` (cite https://code.claude.com/docs/en/sub-agents); files: `.claude/agents/*`, `CLAUDE.md`, `docs/evidence/TEMPLATE-summary.md`
2. `test(imports): M1a unit tests for money, dates, readers and fixture previews`: `tests/unit/*`
3. `feat(domain,imports): money/date parsing, models, CSV/XLSX readers, fixture adapter, preview`: `services/*`, `pyproject.toml`, `uv.lock` (openpyxl to runtime)
4. `docs(evidence): M1a summary`: `docs/evidence/M1a-summary.md`

Co-Authored-By trailer: Claude Sonnet 5.5 <noreply@anthropic.com>
