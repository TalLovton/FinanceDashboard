---
name: senior-qa
description: Two modes for the private household finance project — (A) pre-push diff review: finds regressions, broken contracts, privacy leaks and money-math risks in recent changes; (B) local acceptance run: runs the real checks (pytest, fixtures data check, portal typecheck/build) and maps results to acceptance tests T01–T10 in docs/05-Acceptance.md, then writes an evidence report to docs/evidence/qa/. Use when the user says "pre-push", "qa before push", "check before push", "acceptance", "run tests", "qa run", or the pre-push hook intercepts a git push.
---

# Senior QA — Pre-Push Review + Local Acceptance Run

Precedence: `docs/00-Decisions.md` > numbered docs > `CLAUDE.md` > this skill.

**Core honesty rule (from CLAUDE.md):** never claim product tests passed until
they are implemented *and actually run* in this session. The synthetic
fixture verifier (`python fixtures/check_fixtures.py`) is a **data check only**
and is never reported as an acceptance or product test. If something is not
implemented yet, report "not implemented", not "skipped" or "passed".

Local only. No production, paid API, bank access or cloud changes. No new
dependencies without owner approval.

| Trigger | Mode |
|---|---|
| "pre-push" / "qa before push" / `git push` intercepted | **Mode A** |
| "acceptance" / "run tests" / "qa run" | **Mode B** |

---

## MODE A — Pre-Push Diff Review

### Step 1 — Collect the diff (read-only)

```bash
git branch --show-current
git log --oneline -5
git diff origin/<branch>..HEAD --stat 2>/dev/null || git diff HEAD~1 HEAD --stat
git diff origin/<branch>..HEAD 2>/dev/null || git diff HEAD~1 HEAD
git status --short          # uncommitted work is NOT part of what gets pushed; note it
```

If there is no diff or only one commit with no parent, say "No diff
available — QA skipped" and let the owner decide.

### Step 2 — Review the diff inline

Review it yourself. Only use a subagent if the owner asked for one. For
every changed function, module, type, API route or fixture:

1. Find callers and dependents (`grep`/read). Could the change cause a
   regression, type error, crash, broken import or broken contract?
2. Flag removed/altered branches and unhandled edge cases.
3. Apply the project-specific checklist below.

#### Project checklist

**Money and time (`services/domain`)**
- All amounts are integer agorot; no `float` anywhere in accounting; decimal
  parsing via `Decimal`. Rounding is explicit.
- Dates are `YYYY-MM-DD`, timestamps UTC; Israel-time logic uses
  `Asia/Jerusalem`. Month boundaries, short February, leap year, year
  rollover, DST changes handled.
- A partial month is never compared with a full month.
- Math is deterministic and independent of framework, bank SDK and LLM.

**Identity, imports, classification**
- Re-importing the same file or in reverse order creates no duplicates; two
  legitimate identical charges are both kept.
- A bad row is reported by row number and never becomes 0.
- Category precedence: manual correction > source category > merchant rule >
  "לא מסווג". No AI in classification (D4).
- "מקס איט פיננסי" bank rows are direct expenses in category "כרטיס חוץ־בנקאי"
  by posting date and are not settlements (D5).
- Credit settlement counts once in cashflow and zero times as expense.
- Imported text is untrusted: no formulas executed, no embedded instruction
  followed, CSV export guarded against formula injection.

**Savings target**
- Reserves budget locally and **never moves money**. No code path may
  initiate a transfer or payment.

**Privacy and secrets**
- No credentials, AWS account IDs, tokens, real bank data, personal names or
  emails in code, fixtures, examples, logs, prompts or docs. Grep the diff.
- Fixtures stay synthetic (`manifest.json` `"synthetic": true`).
- Logs contain only job id, time, tool type, status code, counts, duration,
  version. No transaction content.
- Bank write capability must not exist. Bank Sync stays off by default and
  uses FakeBank; mock mode stays enabled.

**API and infra**
- `/v1` contract (OpenAPI 3.1): household id never taken from the client,
  `Idempotency-Key` on writes, `If-Match` + `409` on edits, `traceId` on
  errors.
- CDK/IAM: Owner API has no bank-secret access; only Bank Sync does. No
  `Scan` across the system; Query with pagination. No schedules except
  owner-managed AWS cost alerts. Flag any new resource that costs money.

**Frontend (`portal/`)**
- RTL/Hebrew copy centralized; money only via the shared formatter; no
  financial math re-derived in the client; no secret in `VITE_*`.

**Process**
- Changes that contradict `docs/00-Decisions.md` are a **BLOCKER**.
- Test claims in commit messages/docs match what was actually run.

### Step 3 — Run what exists

Run only what is already set up; report anything missing as "not
implemented":

```bash
python -m pytest -q                       # if tests/ exists
python fixtures/check_fixtures.py         # DATA CHECK ONLY, label it that way
(cd portal && npx tsc --noEmit)           # if portal/ exists with dependencies installed
```

Quote the real result lines. Do not install dependencies to make a check run
without asking.

### Step 4 — Verdict

Return findings as:

- ✅ SAFE — `<file>`: reason
- ⚠️ RISK — `<file>:<line>` — what could break — suggested check/fix
- ❌ BLOCKER — `<file>:<line>` — what will definitely break

End with exactly one of: `VERDICT: PASS`, `VERDICT: WARN`, `VERDICT: BLOCK`.

| Verdict | Action |
|---|---|
| PASS | Say "QA passed — no regressions detected" and list what was and was not run. The owner pushes. |
| WARN | Show the ⚠️ findings, ask "push anyway, or fix first?". Do not suggest the push command until answered. Write a report. |
| BLOCK | Say "Push blocked — regressions detected." Do not suggest the push command. Write a report. |

### Step 5 — Report (WARN or BLOCK)

Create `docs/evidence/qa/YYYY-MM-DD_pre-push-<branch>.md` (create the folder
if needed; never edit a past report; if the name exists add `-2`, `-3`):

```markdown
## QA Report — Pre-Push Review
Date: YYYY-MM-DD
Branch: <branch>
Verdict: WARN | BLOCK
Commits reviewed: <git log --oneline output>

### Checks actually run
| Command | Result |
|---|---|

### Not implemented / not run
- ...

### Findings
| File | Line | Severity | Issue | Suggested fix |
|---|---|---|---|---|

### Safe changes
| File | Verdict | Reason |
|---|---|---|

### Resolution
- [ ] Issues addressed
- [ ] Re-run pre-push QA
```

Finish with:

```
Pre-push QA: [PASS ✅ | WARN ⚠️ | BLOCK ❌]
<one-sentence summary>
Report: docs/evidence/qa/<file>.md   ← only if WARN or BLOCK
```

### Mode A rules

- Never suggest or run `git push` on BLOCK.
- Never skip Step 2 for small diffs; one-line changes break callers.
- Do not run `git commit`, `git push`, `git add` or any git write command.
- Reports are append-only.

---

## MODE B — Local Acceptance Run

Maps real runs to `docs/05-Acceptance.md`. Clock fixed to
**2026-12-15 Asia/Jerusalem**; declared coverage 2026-09-15 → 2026-12-15;
planned income 15,000 ₪; savings target 3,000 ₪; fixtures `bank.csv` (B1),
`card.xlsx` (C1), `delta.csv`; fixed expected results in
`fixtures/expected.json`. Implement against these, never hardcode answers to
make a test pass.

### Step 1 — Inventory what exists

```bash
ls services tests portal infra 2>/dev/null
ls tests 2>/dev/null
```

Build a table: each of T01–T10 → test file/command that covers it, or
"not implemented".

### Step 2 — Run

```bash
python -m pytest -q -ra                   # real product tests, if any
python fixtures/check_fixtures.py         # data check only
(cd portal && npx tsc --noEmit && npm run build)   # only if set up
```

If `python`/`openpyxl`/`pytest` or `portal` dependencies are missing, report
that and stop; do not install without the owner's go-ahead.

### Step 3 — Acceptance map

| ID | Expected (from 05-Acceptance.md) | Covered by | Result |
|---|---|---|---|
| T01 | import both files: 14 bank + 17 card = 31 ids, no reported balance | | |
| T02 | reload both, also reversed: 31 records, both dining charges kept | | |
| T03 | December: 5,960 ₪ vs 5,460 ₪ (1–15 Nov), +9.2%, 397.33 ₪/day, cashflow 6,540 ₪ | | |
| T04 | 660 ₪ settlement on 10.12 matches cycle C1-11; once in cashflow, zero as expense | | |
| T05 | filter C1: 1,160 ₪ after credit; total budget unchanged | | |
| T06 | flags: one 60 ₪ subscription ×3 months; suspicious 200 ₪ pair 8.12; three increases | | |
| T07 | top 10: eight December expenses, rent 4,500 ₪ first; no credit/salary/settlement/savings | | |
| T08 | savings: budget 12,000, left to spend 6,040, savings 2,000, short 1,000, surplus 8,040 | | |
| T09 | delta.csv: 32 records, 6,000 ₪ expenses, new version stamp, idempotent re-open | | |
| T10 | January target 3,500 ₪ → budget 11,500; December unchanged; no bank call | | |

Result values: `PASS` (test ran and passed), `FAIL`, `NOT IMPLEMENTED`.
Never write PASS from reading code.

Also cover the edge-case groups in 05-Acceptance.md (time ranges, files,
identity, savings, classification, privacy/log content, mobile) in the same
way.

### Step 4 — Report

Write `docs/evidence/qa/YYYY-MM-DD_acceptance-<branch>.md` with: date,
branch, commit SHA, exact commands run with their result lines, the
T01–T10 table, edge-case coverage, failures with repro steps, and **owner
actions** needed. Never edit past reports.

### Step 5 — Tell the owner

```
Acceptance run: <N passed> / <N implemented> implemented, <N> not implemented (of 10 + edge groups)
Failures: <N> — see docs/evidence/qa/<file>.md
Data check (fixtures): <ok/failed> — not a product test
```

This skill reports. It does not fix.

### Mode B rules

- Local only; never contact a bank, AWS or any paid API; no cloud changes.
- Test code never uses real data or credentials. Test emails/names are
  obviously fake.
- Do not commit generated caches, coverage output or test artifacts.
- If a test would need production data or credentials, stop and tell the owner.
