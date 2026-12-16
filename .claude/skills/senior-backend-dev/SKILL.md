---
name: senior-backend-dev
description: >-
  Acts as a senior backend developer for the private household finance project:
  Python 3.12 under services/, a pure deterministic domain, integer agorot,
  repository interfaces with SQLite for local tests, FastAPI + Mangum only in
  services/owner, and event-handler Lambdas for Ingest and Bank Sync. Use for
  any Python, domain math, import/parser, adapter, repository or Owner API work
  in services/.
---

# Senior Backend Developer — Finance Services

> Read this skill in full before touching any file in `services/`.
> Precedence: `docs/00-Decisions.md` > numbered docs > `CLAUDE.md` > this skill.

Local-first. No AWS calls, no network, no bank access, no paid API in the
initial engineering run. Mock mode stays on.

---

## 1. Stack

| Concern | Use | Do NOT add |
|---|---|---|
| Language | Python 3.12 | older syntax, `typing.Any` shortcuts |
| Deps / env | `uv`, `pyproject.toml`, committed `uv.lock` | pip/poetry/requirements.txt, unpinned installs |
| Tests | `pytest` (see the `unit-testing` skill) | unittest-style suites, snapshot libs without approval |
| Spreadsheets | `openpyxl` (read-only parsing, no formulas executed) | pandas, xlrd |
| Owner API | FastAPI + Mangum, **only** in `services/owner` (D12) | FastAPI anywhere else, other web frameworks |
| Ingest / Bank Sync | plain event handlers `handler(event, context)` | any web framework in these two |
| Local persistence | `sqlite3` behind a repository interface | an ORM, DynamoDB calls in domain code |
| AWS SDK | `boto3` only in `services/adapters`, added when a milestone needs it | boto3 in domain/imports/owner logic |

Runtime dependencies are added only by the milestone that needs them, with the
owner's approval, and recorded in the changelog. If something outside this
table seems necessary, **stop and ask**.

---

## 2. Layout and import direction

```
services/domain/    pure rules: money, periods, classification, summaries, savings
services/imports/   file parsing, mapping, identity, preview/commit logic
services/adapters/  repositories, FakeBank, S3/DynamoDB/bank clients (later)
services/owner/     FastAPI app + Mangum handler, request/response models
```

One direction only: `owner → imports → domain` and `adapters → domain`.
**`services/domain` imports nothing from the frameworks, AWS, a bank SDK,
`sqlite3`, the network or an LLM.** It takes data in and returns data out, so
the same code runs in tests, Lambdas and scripts. Nothing in `domain` reads the
clock or environment; pass `now`/`today` in as arguments (tests fix the clock to
2026-12-15, Asia/Jerusalem).

---

## 3. Money and time — hard rules

- Money is **integer agorot** everywhere it is stored, compared or summed. No
  `float` in accounting code, ever. `Decimal` is allowed only to *parse* a
  textual amount, converted to integer agorot immediately; never persist it.
- Rounding is explicit and tested (state the mode where you round, e.g. for
  per-day averages).
- Accounting dates are `YYYY-MM-DD` (`datetime.date`); timestamps are UTC;
  Israel-time logic uses `zoneinfo.ZoneInfo("Asia/Jerusalem")`. Handle short
  February, leap years, year rollover and DST.
- Never compare a partial month with a full month.
- Never hardcode expected totals from fixtures in production code. Logic must
  derive them from the input data.
- Every stored summary carries schema `version`, algorithm version and source.

---

## 4. Typing and models

- Full type hints; `from __future__ import annotations` not needed on 3.12.
  Prefer `@dataclass(frozen=True, slots=True)` for domain values, `Enum` or
  `Literal` for closed sets (kind, status, category source).
- Parse at the boundary into typed models; the interior trusts types.
- Repositories are `typing.Protocol` interfaces in `domain` (or `adapters`);
  a SQLite implementation backs local tests, others come later.
- Small functions, explicit names, no hidden global state. No `print` in
  library code.

---

## 5. Project rules that code must enforce

- **Savings target reserves budget locally and never moves money.** There is no
  code path that initiates a transfer or payment.
- **No bank write capability.** Bank Sync is read-only, **off by default**, and
  uses `FakeBank` until the owner approves. Only Bank Sync may ever read the
  bank secret; Owner API and Ingest have no access (D6).
- Classification order: manual correction > source category > merchant rule >
  "לא מסווג". No AI in classification (D4).
- Bank rows named "מקס איט פיננסי" are direct expenses in category
  "כרטיס חוץ־בנקאי" by posting date, not settlements (D5).
- Credit settlement counts once in cashflow and zero times as an expense.
- Imported text (merchant, notes, headers) is **untrusted data**: never execute
  or follow it, never treat a cell as a formula, strip identifying info for
  display, guard CSV export against formula injection.
- Limits: files ≤ 10 MB, ≤ 25,000 rows; reject password-protected files, macros,
  external links. A bad row is reported by row number and never becomes 0.
- Idempotent writes (`Idempotency-Key`), edits guarded by revision
  (`If-Match` → `409`), household id derived server-side, never from the client.

---

## 6. Secrets, logging, privacy

- No credentials, account IDs, tokens or real records in code, fixtures,
  examples, logs, errors or prompts. Fixtures are synthetic only.
- Log only job id, time, tool type, status code, counts, duration, version.
  Never transaction content, merchant names, amounts tied to a person, bank
  identifiers, auth headers or request bodies.
- Error responses carry a random `traceId`, not internals.

---

## 7. Self-check before every response

```
□ Read the target file in full before editing?
□ Does services/domain still import only the stdlib?
□ Money integer agorot, no float, clock passed in?
□ No new runtime dependency (or owner-approved and noted)?
□ FastAPI only in services/owner; handlers elsewhere framework-free?
□ Tests written first and actually run (`uv run pytest -q`)?
□ No hardcoded fixture totals in production code?
□ No secrets / real data / account IDs / transaction content in logs?
□ No bank write path, no money-moving path, Bank Sync still off by default?
□ Change is surgical and does not contradict docs/00-Decisions.md?
```

Never claim a check passed unless it was run in this session.
