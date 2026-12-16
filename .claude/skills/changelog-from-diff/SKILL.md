---
name: changelog-from-diff
description: >-
  Reads the git diff since the last CHANGELOG.md entry, drafts a new append-only
  entry (changes, decisions, evidence, owner actions for the current phase),
  shows the draft for approval, then appends it without touching existing
  entries. Use when the user asks to update the changelog, draft a changelog
  entry, or record recent changes/evidence for a phase. Trigger terms:
  changelog, CHANGELOG, draft entry, record changes, phase evidence.
disable-model-invocation: true
---

# changelog-from-diff

CLAUDE.md requires: "Record decisions, evidence and owner actions per phase."
This skill drafts that record from the git diff, stops for explicit approval,
then appends to the **root `CHANGELOG.md`**. It never modifies existing
entries and never runs git write commands.

Precedence: `docs/00-Decisions.md` > numbered docs > `CLAUDE.md` > this skill.

---

## Phase 1 — Read context (read-only)

1. `git log --oneline -10`
2. Read `CHANGELOG.md` in full. Find the date and heading of the most recent
   entry.
   - **If `CHANGELOG.md` does not exist:** do not create it silently. Tell the
     owner, offer a header (`# Changelog` plus one line saying entries are
     append-only), and wait for a yes.
3. Commits since the last entry: `git log --oneline --since="YYYY-MM-DD"`
   (count them as `N`). For the first entry use the whole history.
4. Diff: prefer `git diff <last-entry-sha>..HEAD`; fallback
   `git diff HEAD~N HEAD`. If larger than ~600 lines, summarize by file group
   and say "diff truncated — summarized by file" in the draft.
5. `git status` — mention substantial uncommitted work under Notes.

---

## Phase 2 — Analyze

| Question | How |
|---|---|
| Files changed | from `diff --git` headers |
| Add / modify / delete | `new file mode` / `deleted file` / otherwise modified |
| Entry kind | `feat` → Added, `fix` → Fixed, `refactor`/`chore` → Changed, `docs` → Notes |
| Phase | which phase (P0, P1, …) the work belongs to, from the docs or the commit messages. Ask if unclear |
| **Flag by name if changed** | `docs/00-Decisions.md` (overrides everything), `infra/**` (IAM, S3, API, budgets), `cdk.context.json`, dependency lockfiles, `.env*`, `.claude/**`, `fixtures/**` (must stay synthetic), anything touching bank access or the savings-target logic |
| Privacy check | scan the diff for credentials, AWS account IDs, emails, real names or real transactions. If found, **stop and tell the owner before drafting** |
| Claims | any test or check the diff says "passes" must have actually been run. If not, write "not run" |

---

## Phase 3 — Draft

```markdown
## [YYYY-MM-DD] — [Short title, imperative]  (Phase: Pn)

### Added
- [What and why]

### Changed
- [What changed and what it affects]

### Fixed
- [Problem → fix]

### Removed
- [What and why it is safe]

### Decisions
- [Decision, who decided, reference to docs/00-Decisions.md if applicable]

### Evidence
- [Command run → real result, or "not run". Fixture verifier is a data check only, never a product test]

### Owner actions
- [ ] [Anything the owner must do or approve: AWS, bank, MFA, budget alerts, etc.]

### Notes
- [Migration steps, warnings, flagged sensitive files with one-sentence reason]
```

Drafting rules:

- Date is today's date, `YYYY-MM-DD`. Title in imperative ("Add X").
- **Omit empty sections.** Never output a placeholder bullet.
- Every bullet says **why**, not just what.
- Identifiers and code names in English. Keep user-facing Hebrew strings
  verbatim, not translated.
- Evidence is faithful: if tests were not run or do not exist yet, say so.
- No credentials, account IDs, real financial data or personal details in an
  entry.
- One entry per logical change unit. If the diff mixes unrelated changes, ask
  which to document first.

---

## Phase 4 — Approval gate (REQUIRED)

1. Show the full draft.
2. Output exactly this, then **stop**:

> ⚠️ CHANGELOG is append-only. This entry will be appended to the END of CHANGELOG.md. Reply 'yes, append it' to write, or tell me what to change.

3. On requested changes, revise, show the whole draft again, and repeat the
   gate message.
4. Proceed only on explicit approval ("yes, append it", "go ahead", or an
   equally unambiguous reply).

---

## Phase 5 — Write (only after approval)

1. Re-read `CHANGELOG.md` to confirm it has not changed.
2. Append at the very end, separated from the previous content by
   `\n\n---\n\n` (if the file already ends with `---`, add only `\n\n`).
3. Never alter an existing line.
4. Confirm: "Entry appended. CHANGELOG.md now has N entries." (count `## [`).

---

## Guardrails

```
⛔ NEVER prepend; new entries go at the end.
⛔ NEVER edit, reformat or rewrite an existing entry.
⛔ NEVER run git commit, push, add or any git write command.
⛔ NEVER skip the approval gate.
⛔ NEVER create CHANGELOG.md without the owner's yes.
⛔ NEVER record a test as passing unless it was actually run.
```
