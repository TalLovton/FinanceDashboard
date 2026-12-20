# M5 gap analysis: `docs/05-Acceptance.md` against the tests that exist today

Date 2026-12-18 · Branch `M5-qa` (task says `feat/m5-qa`; the owner created `M5-qa`) · Baseline from `main` at `5fafa31`.
Nothing has been fixed yet: **this table needs the owner's approval before Phase 2.** No test was run for this document except `pytest --collect-only` (305 ids) and reading portal test titles; no claim here means "ran green today". The last green runs are in `M4c-summary.md` (pytest 305, hooks 86, portal 137, infra 20).

Legend: **COVERED** (a test asserts it) · **PARTIAL** (part asserted, part not) · **GAP** (testable locally, no test: planned for Phase 2) · **FEATURE** (the product behaviour does not exist yet) · **N/A-FORMAT** (cannot be tested with the synthetic fixture format; waits for a redacted bank sample) · **N/A-DEPLOY** (needs AWS or the real bank) · **E2E** (planned in Phase 5, Playwright).
Test ids: `unit/…` = `tests/unit`, `contract/…`, `int/…` = `tests/integration`, `portal/…` = `portal/src`.

## 1. T01–T10 (demo scenario)
| Id | Existing tests | Status | Plan |
|---|---|---|---|
| T01 import both files: 14 + 17 rows, 31 ids, no balance | `unit/test_ledger_identity::test_t01_all_rows_persisted`; `unit/test_preview_fixtures::test_t01_row_counts_and_distinct_ids`, `::test_t01_totals_match_raw_files`, `::test_t01_no_reported_balance` | COVERED | E2E: import through the UI in Phase 5 |
| T02 re-import, reverse order: 31 records, both restaurant rows kept | `unit/test_ledger_identity::test_t02_reimport_same_files_is_noop`, `::test_t02_reversed_rows_and_order_never_duplicate`, `::test_identical_charges_with_different_ids_both_kept_and_flagged`; `int/test_repo_parity` (same on SQLite and DynamoDB) | COVERED | none |
| T03 December: 5,960 vs 5,460, +9.2%, 397.33/day, cashflow 6,540, balance unknown | `unit/test_analytics::test_t03_december_metrics`, `unit/test_periods::test_t03_comparable_window_same_day_count`; `contract/test_dashboard::test_dashboard_validates_and_matches_t03`; `portal/pages.test` "T03: shows the server numbers…" | COVERED | E2E: numbers on screen equal the API (also covers "API and app, same version") |
| T04 settlement 660 ₪ matches cycle C1-11, once in cashflow, zero as expense | `unit/test_reconciliation::test_t04_settlement_matches_cycle_c1_11`, `::test_c1_12_is_open_not_error`; `unit/test_analytics::test_settlements_savings_and_pending_are_not_expense` | COVERED | none |
| T05 filter card C1: 1,160 ₪ and category breakdown, household budget unchanged | `unit/test_analytics::test_t05_card_filter_and_breakdown`; `unit/test_snapshot::test_card_filter_changes_expense_not_household_scope`; `portal/pages.test` "T05: a source filter is sent to the API…" | COVERED | E2E |
| T06 lights: 1 subscription 60 ₪ × 3, suspect pair 200 ₪ on 8.12, three increases | `unit/test_warnings::test_t06_fixture_warnings`, `::test_subscription_negatives`, `::test_two_occurrences_is_low_confidence_three_is_high`, `::test_increases_new_category_and_fewer_than_three`; `portal/pages.test` "T06: the three warning groups are visible" | COVERED | none |
| T07 top ten: 8 expenses, rent first; demo with 14 shows 10 | `unit/test_top_expenses::test_t07_eight_expenses_rent_first`, `::test_cap_of_ten_with_fourteen_expenses`; `portal/pages.test` "T07: the top-ten list keeps the server order" | COVERED | none |
| T08 savings: budget 12,000, remaining 6,040, saved 2,000, short 1,000, surplus 8,040 | `unit/test_plan::test_t08_december_figures`; `portal/pages.test` "T08: the savings card shows the plan values from the API" | COVERED | none |
| T09 delta.csv: 32 records, 6,000 ₪, new version stamp, double click adds nothing | `unit/test_ledger_identity::test_t09_delta_adds_one_and_repeat_adds_zero`; `unit/test_snapshot::test_t09_versioning`; `contract/test_imports::test_import_flow_t09`; `portal/pages.test` "T09: preview, one explicit confirm (double click sends one commit)…"; `int/test_cloud_upload::test_presign_upload_preview_commit_and_dashboard` (cloud path) | COVERED | E2E: double click in a real browser |
| T10 January target 3,500 ₪: budget 11,500; December unchanged; no bank call | `unit/test_plan::test_t10_change_applies_from_selected_month_only`; `contract/test_plan_sync_idempotency::test_plan_t10_future_month_only`, `::test_sync_is_disabled`; `portal/pages.test` "T10: saving January sends only January…" | COVERED (January budget over HTTP is not readable: M2 limit, `FUTURE_MONTH` 422; domain math is covered) | E2E; document the limit |

## 2. Edge cases: time ranges (טווחי זמן)
| Item | Existing tests | Status | Plan |
|---|---|---|---|
| 31 March vs short February | `unit/test_periods::test_31_march_vs_short_february_cuts_both` | COVERED | none |
| Leap year | `unit/test_periods::test_31_march_vs_leap_february_2028`; `unit/test_dates::test_parse_date_text[2028-02-29…]` | COVERED | none |
| Year rollover | `unit/test_periods::test_year_boundary_prior_is_december`; `portal/utils/dates.test` "handles leap days and year boundaries…" | COVERED | none |
| Travel timezone different from Israel | `unit/test_dates::test_accounting_timezone_constant`; `portal/utils/dates.test` "formats accounting dates without timezone drift" | PARTIAL: no test that the server clock in another zone yields the same accounting date | GAP: unit test of the as-of date from UTC instants (`services/runtime.py` TZ) |
| Clock change (DST) | `portal/utils/dates.test` "renders UTC timestamps in Asia/Jerusalem (winter UTC+2, summer UTC+3)" | PARTIAL: UI only | GAP: backend as-of across the March and October changes (UTC 22:30/23:30 vs the local date) |
| First day of month | `unit/test_periods::test_first_day_of_month_compares_one_day` | COVERED | none |
| Partial coverage on one card | `unit/test_periods::test_partial_coverage_is_detected`; `unit/test_snapshot::test_partial_september_not_compared`, `::test_sources_status` | COVERED | none |
| Never compare a partial month with a full one | `unit/test_snapshot::test_partial_september_not_compared`; `unit/test_periods::test_closed_months_compared_in_full` | COVERED | none |

## 3. Edge cases: files (קבצים)
| Item | Existing tests | Status | Plan |
|---|---|---|---|
| Text date and Excel date cell | `unit/test_dates::test_parse_date_excel_cells`; `unit/test_xlsx_reader::test_reads_date_cells_and_text_dates` | COVERED | none |
| Different separators | `unit/test_csv_reader::test_delimiter_sniffed[,/;/\t]`, `::test_delimiter_override` | COVERED | none |
| Windows-1255 + Hebrew | `unit/test_csv_reader::test_cp1255_only_when_explicit` (reader only) | PARTIAL: the preview/API never passes an encoding, and the fixture adapter needs English column names | FEATURE question for the owner (see §9, Q2): add an encoding option to the preview, or leave to the real adapter. Test at preview level if added |
| Empty file | `unit/test_csv_reader::test_empty_file_is_file_error[…]`; `unit/test_xlsx_reader::test_empty_sheet_is_file_error` | COVERED | none |
| Duplicate header | `unit/test_csv_reader::test_duplicate_header_is_file_error`; `unit/test_xlsx_reader::test_duplicate_header_is_file_error` | COVERED | none |
| Missing currency | `unit/test_preview_fixtures::test_bad_rows_become_errors_not_zeros_and_do_not_block_valid_rows` (row 6 `currency`) | COVERED | none |
| Card without an id | `unit/test_ledger_identity::test_missing_id_without_candidate_is_inserted`, `::test_weak_fingerprint_ambiguity_goes_to_pending_review` | COVERED | none |
| Negative amount | signed amounts in every T-test; `unit/test_money.py` (29) | COVERED | none |
| Debit and credit in one row | `docs/evidence/M1a-summary.md` | N/A-FORMAT: the fixture format has one signed `amount_ils`; belongs to the real adapter | document, no test |
| File above the limit | `unit/test_csv_reader::test_oversize_bytes_rejected_before_parsing`, `::test_too_many_rows_rejected`, `::test_exactly_max_rows_allowed`; `contract/test_imports::test_upload_limits_and_types`; `int/test_cloud_upload` (413 over 10 MB) | COVERED | none |
| Errors flagged by row number | `contract/test_imports::test_preview_reports_bad_rows_by_number`; `unit/test_preview_fixtures` (bad rows) | COVERED | none |
| No unapproved partial publication | `portal/pages.test` "row errors are listed by row number and a partial import needs an extra confirmation"; `contract/test_imports` (commit path) | PARTIAL: no API test that commit with errors and `allowPartial=false` is refused with 422 | GAP: one contract test |
| Formulas, macros, external links, passwords (02) | `unit/test_xlsx_security.py` (6); `unit/test_preview_fixtures::test_formula_cell_in_xlsx_is_row_error`; `::test_instruction_like_text_is_plain_data`; `unit/test_csv_reader::test_untrusted_text_stays_plain_text` | COVERED | none |

## 4. Edge cases: identity (זהות)
| Item | Existing tests | Status | Plan |
|---|---|---|---|
| Overlapping week import | `unit/test_ledger_identity::test_changed_amount_updates_unchanged_does_not`; `::test_t02_*` | PARTIAL: no test of a file whose date range overlaps the previous one and carries a few new rows | GAP: overlap test (also on Dynamo through `int/test_repo_parity`) |
| Legitimate identical charges | `unit/test_ledger_identity::test_identical_charges_with_different_ids_both_kept_and_flagged`; `unit/test_warnings::test_duplicate_flag_recomputed_when_twin_changes` | COVERED | none |
| Full cancellation | none found | GAP | test: a full reversal row nets the month to zero, by posting date |
| Partial refund next month | `unit/test_analytics::test_refund_reduces_expense_by_posting_date` (same month) | PARTIAL | GAP: refund in the month after the charge reduces the later month only |
| Foreign currency without a final ILS amount | `unit/test_preview_fixtures` (row 7 `USD` → error `currency_mismatch`), `unit/test_reconciliation::test_currency_mismatch_does_not_match` | PARTIAL: it is a row error by number and no rate is invented; the "move to review" queue for foreign rows does not exist | GAP: explicit no-invented-rate test; review queue = FEATURE tied to the real format |
| Installments (תשלומים) | none; `M1c-summary.md`: "no field to key on yet" | N/A-FORMAT | document; needs the redacted bank sample (02 forbids inventing columns) |
| Pending became final | `unit/test_ledger_identity::test_pending_to_posted_updates_and_bumps_revision` | COVERED | GAP-small: across two separate imports on the Dynamo path (the `int/test_repo_parity` parametrised run covers the repository, not a second commit) |
| Category change after import | `unit/test_categorize::test_reimport_keeps_manual_category`, `::test_manual_override_saved_as_rule_and_applied_to_new_txn` | COVERED | none |
| Reconciliation between a file and an API | no API source exists (FakeBank only) | N/A-DEPLOY | after the bank documents |
| Missing card detail shows a visible gap | `unit/test_reconciliation::test_settlement_without_card_detail`, `::test_mismatch_shows_gap_in_agorot` | COVERED | none |

## 5. Edge cases: savings (חיסכון)
| Item | Existing tests | Status | Plan |
|---|---|---|---|
| Zero actual income mid-month | `unit/test_plan::test_zero_income_mid_month_surplus_negative` | COVERED | none |
| Zero target | `unit/test_plan::test_zero_target_and_gap_floor` | COVERED | none |
| Over budget | `unit/test_plan::test_overspend_reports_full_amount`; `portal/components/finance` "switches to the overrun state…" | COVERED | none |
| Manual transfer matched to the bank | `unit/test_analytics::test_settlements_savings_and_pending_are_not_expense` | PARTIAL: classification only, no matching rule exists | note: no money moves (`/v1/sync` 409); no test of a savings-kind row on both sides |
| Withdrawal from savings | none | GAP | test: a credit row of kind savings does not count as income or reduce savings progress incorrectly (expected values derived in the test, from 05 rules) |
| Target above income | `contract/test_plan_sync_idempotency::test_plan_deficit_needs_approval`; `portal/pages.test` "asks for explicit confirmation before saving a target above the income" | COVERED | none |
| Two parallel plan edits | `PUT /v1/plan/{month}` has an `Idempotency-Key` but no `If-Match`/revision | GAP + decision | see §9, Q3 |
| Connection lost before confirm | `portal/hooks.test` "sends one commit for concurrent confirms and reuses the key…"; `contract/test_plan_sync_idempotency::test_idempotency_replay_and_mismatch`; `int/test_cloud_upload` (same key replays) | COVERED | none |
| Retroactive plan change confirmation (M1c open item) | none | GAP/FEATURE | owner decision (§9, Q4) |

## 6. Edge cases: cloud service (שירות ענן)
| Item | Existing tests | Status | Plan |
|---|---|---|---|
| Two-page source, error on page two, previous version kept | `int/test_dynamo_versioning` (crash between pages and swap; mixed-version refusal; pointer conflict) | COVERED (moto) | none |
| Retry after timeout | `int/test_dynamo_versioning` (crash at 3 points then retry converges); `int/test_ingest_handler` (re-delivery no-op) | COVERED (moto) | none |
| Revoked authorization | `unit/test_owner_lambda_auth.py` covers a non-allowlisted sub; real Cognito revocation cannot be tested | N/A-DEPLOY | |
| Rate limit exceeded | `infra/test/stacks.test` asserts 5 rps / burst 10 in the template | PARTIAL: configuration only | N/A-DEPLOY for behaviour |
| p95 ≤ 3 s on 50 opens (saved screen) | none | GAP | E2E: 50 opens, p95 reported, labelled "local, not cloud" |
| Error handling shown to the user | `portal/pages.test` "shows an error with the trace id and a retry when the API fails…" | COVERED | none |

## 7. Edge cases: permissions and display (הרשאות ותצוגה)
| Item | Existing tests | Status | Plan |
|---|---|---|---|
| Synthetic ownership, no financial content in logs | `unit/test_owner_lambda_auth.py` (24); `contract/test_auth.py`; `contract/test_logging_privacy::test_logs_never_contain_merchants_amounts_or_tokens`; `int/test_ingest_handler::test_logs_carry_only_operation_status_and_timing` | COVERED, but the privacy test is **flaky** (random trace id collides with an amount string; ~7%, partly fixed in M4c) | Phase 4: inject the trace id, 200/200 |
| API and app show the same version | `portal/pages.test` T03; `contract/test_dashboard` version 409 | PARTIAL | E2E compares screen to API |
| Title and numbers fine on mobile | `portal/design-system/shell/shell.test`, `…/patterns.test`, `…/finance.test` (card layout, axe, logical direction classes) | PARTIAL: jsdom has no layout | E2E screenshots at 360/768/1280, axe on every page; the real-phone check stays a manual owner step |
| Remote access with the Mac closed | n/a | N/A-DEPLOY | |
| Privacy mode masks all amounts | `portal/pages.test` "privacy mode masks every amount", `portal/utils/money.test` | COVERED | E2E on every page |

## 8. Classification (סיווג), ready question, delivery conditions
| Item | Existing tests | Status | Plan |
|---|---|---|---|
| "מקס איט פיננסי" bank row = direct expense, by posting date, not a settlement | `unit/test_external_card.py` (3) | COVERED | none |
| Manual correction saved as a rule, applied to a new transaction | `unit/test_categorize::test_manual_override_saved_as_rule_and_applied_to_new_txn` | COVERED | none |
| Source category beats a rule; manual beats both | `unit/test_categorize::test_source_category_beats_rule`, `::test_precedence_matrix` | COVERED | none |
| Ready question: month, filters, coverage, version only; no bank identifiers | `portal/utils/copyQuestion.test` (3); `portal/pages.test` "copies a prepared question and shows a fallback dialog…" | COVERED | |
| No call to a model from the app | none | GAP | E2E: assert the browser only talks to the local API origin |
| **Delivery:** all T01–T10 | §1 | COVERED + E2E | |
| **Delivery:** classification and external card tests | this section | COVERED | |
| **Delivery:** mobile usability | §7 | PARTIAL | E2E + owner phone check |
| **Delivery:** export and restore | `docs/evidence/M2-summary.md`: `/v1/export` omitted | **FEATURE** | Phase 3 |
| **Delivery:** AWS budget configured | CDK budget asserted in `infra/test`; console budget is an owner step (03-AWS) | N/A-DEPLOY | |
| **Delivery:** private data only | repo greps in every task; `fixtures` `"synthetic": true` | COVERED by process | grep again in the M5 report |

## 9. Known defects and open items from earlier summaries
| Item | Status | Plan |
|---|---|---|
| Flaky `test_logging_privacy` | defect | Phase 4 (200/200) |
| Portal bundle 851 kB | defect | Phase 4: lazy charts and overlays, sizes before/after |
| Trend 3/6/12 control does nothing (M3c) | defect | Phase 4: `months` query param (additive) |
| `PATCH` `reviewDecision` returns 501 (duplicate review) | FEATURE gap, not in the M5 task | list in the report; owner decision (Q5) |
| `/v1/imports/{id}/revert` omitted (02: "ביטול לפני שמירה ותיקון אצווה אחרי שמירה") | FEATURE gap | owner decision (Q5) |
| Duplicate flag not recomputed if a twin later changes | `unit/test_warnings::test_duplicate_flag_recomputed_when_twin_changes` exists, so this M1b item looks closed | verify in Phase 2, then close |
| Live `uvicorn` smoke (M2) and the M3c manual smoke were not run by me | manual | E2E starts the real server and replaces both |
| `.claude/settings.local.json` still has another project's entries (M0) | owner action | list in the report |
| Hooks tested by piping JSON only (M0) | limitation | note in the report |
| Cleanup of old projection versions (M4a) | later task | note |

## 10. Questions for the owner (the answers change what Phase 2 builds)
- **Q1 Scope of Phase 2:** confirm the GAP list above (DST/timezone as-of, partial-commit refusal, overlap import, full cancellation, partial refund next month, no-invented-rate test, savings withdrawal, pending→posted on Dynamo, concurrent plan edit, no-model-call, p95).
- **Q2 Windows-1255:** the reader supports it only when asked, but the preview and API never ask. Add an `encoding` option to the preview/upload (small, additive), or leave it for the real Poalim adapter?
- **Q3 Parallel plan edits:** add an optional `If-Match: <planVersion>` on `PUT /v1/plan/{month}` (409 on mismatch, additive contract change), or keep last-write-wins with the idempotency key only?
- **Q4 Retroactive plan change:** `save_plan_version` silently overwrites the same month. Add an explicit confirmation flag, or accept as is for v1?
- **Q5 Duplicate-review decision and import revert:** both are missing and both are in 01/02. They are not in the M5 task. Build them in M5, or record them as known v1 limits in the go/no-go?

## 11. Summary count
Rows classified (sections 1 to 8, by the first status in the Status column): 72 · COVERED 47 · FEATURE 1 · GAP 6 · N/A-DEPLOY 4 · N/A-FORMAT 2 · PARTIAL 12.

## 12. Resolution (end of M5)
Owner decisions: Q1 approve; Q2 leave Windows-1255 to the real adapter; Q3 add `If-Match` on `planVersion`; Q4 no answer, left as is (documented limit); Q5 record duplicate-review decision and import revert as v1 limits.
Every GAP row now has a passing test (see `M5-acceptance-report.md` section 3); FEATURE export is built; the three defects are fixed. The PARTIAL rows for cloud behaviour and the real-phone check remain N/A until deploy. Extra defects found by the browser run are listed in `../M5-summary.md`.
