---
name: changelog-from-diff
description: >-
  Reads the git diff since the last CHANGELOG.md entry, drafts a new entry in
  the project's exact append-only format (PROJECT_RULES §6), shows the draft
  for approval, then appends it — never modifying existing entries. Use when
  the user asks to update the changelog, draft a changelog entry, or record
  recent changes in CHANGELOG.md. Trigger terms: changelog, CHANGELOG, draft
  entry, record changes.
disable-model-invocation: true
---

# changelog-from-diff

Reads the git diff since the last `CHANGELOG.md` entry, drafts a new entry
in the project's exact format, stops for explicit approval, then appends.
Never modifies existing entries. Never runs git write commands.

---

## Phase 1 — Read context (read-only, no writes)

Run all of the following. Do not skip any step.

**1. Recent commits**
```bash
git log --oneline -10
```

**2. Read `CHANGELOG.md` in full**
Find the date of the most recent entry (the `## [YYYY-MM-DD]` heading at the
top of the first entry after the header block).

**3. Commits since the last entry**
```bash
git log --oneline --since="YYYY-MM-DD"
```
Replace `YYYY-MM-DD` with the date found in step 2.
Count the number of commits returned — call this `N`.

**4. Full diff since the last entry**

Preferred (when you have the SHA of the commit that corresponds to the last entry):
```bash
git log --oneline   # find the SHA of the commit just before the first commit returned in step 3
git diff <last-entry-sha>..HEAD
```

Fallback (when the SHA is unclear):
```bash
git diff HEAD~N HEAD
```
where `N` is the commit count from step 3.

If the diff is very large (>600 lines), summarize it by file grouping — do not
truncate silently. Note "diff truncated — summarized by file" in the draft.

**5. Uncommitted changes**
```bash
git status
```
Note any staged or unstaged changes that are *not* yet in the diff. If
substantial, mention them in the draft under Notes.

---

## Phase 2 — Analyze the diff

From the diff output, identify:

| Question | How to answer |
|---|---|
| Which files changed? | List unique file paths from the diff header lines (`diff --git a/... b/...`) |
| What does each file do? | Infer from path + function names in the diff |
| Add / modify / delete? | `new file mode` = added; `deleted file` = removed; otherwise modified |
| Entry type? | Use commit message prefixes as signals: `feat` → Added, `fix` → Fixed, `refactor` / `chore` → Changed, `docs` → Notes |
| Sensitive files? | Flag explicitly if any of these changed: `GoogleService-Info.plist`, `*.entitlements`, `Info.plist`, `firestore.rules`, `Package.resolved`, `.env`, `Secrets.swift` |

---

## Phase 3 — Draft the entry

Produce a draft in **exactly** this format (from `PROJECT_RULES.mdc` §6):

```markdown
## [YYYY-MM-DD] — [Short title, imperative tense]

### Added
- [What was added and why]

### Changed
- [What changed and what it affects]

### Fixed
- [Bug description → what the fix was]

### Removed
- [What was removed and why it's safe to remove]

### Notes
- [Migration steps, warnings, or context for other devs]
```

### Drafting rules (enforce strictly)

- **Date:** today's date in `YYYY-MM-DD` format.
- **Title:** imperative tense — "Add X", "Fix Y", "Refactor Z" — not past tense.
- **Omit empty sections** — only include `### Added`, `### Changed`, `### Fixed`,
  `### Removed`, `### Notes` if they have actual content. Never output an empty
  section with a placeholder bullet.
- **Each bullet explains WHY, not just what.**
  - ✅ `Add \`signInWithGoogle()\` to \`auth.ts\` so pages never import Firebase directly`
  - ❌ `Add \`signInWithGoogle()\` to \`auth.ts\``
- **Sensitive file changes** must be called out by name in `### Notes` with a
  one-sentence explanation of what changed and why it was safe to touch.
- **One entry per logical change unit.** If the diff covers multiple unrelated
  features, ask the developer which one to document before drafting.

---

## Phase 4 — Approval gate (REQUIRED — never skip)

1. Display the full draft entry (the complete markdown block).
2. Output **exactly** this message — verbatim, no paraphrasing:

> ⚠️ CHANGELOG is append-only (PROJECT_RULES §6). This entry will be appended to the END of CHANGELOG.md. Reply 'yes, append it' to write, or tell me what to change.

3. **STOP.** Do not write anything to `CHANGELOG.md` until the user replies.
4. If the user requests changes, revise the draft and show it again in full.
   Repeat the approval gate message after every revision.
5. Only proceed to Phase 5 when the user's reply contains explicit approval
   such as "yes, append it", "go ahead", "looks good, append", or equivalent
   unambiguous confirmation.

---

## Phase 5 — Write (only after explicit approval)

1. Read `CHANGELOG.md` in full one more time to confirm its current state
   (guard against concurrent edits).
2. Identify the exact end of the file.
3. Append the new entry. The separator between entries is `\n\n---\n\n`. If
   the file ends with `---`, append `\n\n` then the entry. If it does not end
   with `---`, append `\n\n---\n\n` then the entry.
4. **Never modify any line that already existed in the file.**
5. Confirm to the user: "Entry appended. CHANGELOG.md now has [N] entries."
   (Count `## [` occurrences in the file to get N.)

---

## Guardrails

```
⛔ NEVER prepend the entry — new entries go at the END, after all existing entries.
⛔ NEVER edit, reformat, or rewrite any existing entry.
⛔ NEVER run git commit, git push, git add, or any other git write command.
   Committing is the developer's job per PROJECT_RULES §7.
⛔ NEVER skip the approval gate in Phase 4 — not even if the draft looks
   obviously correct.
⛔ NEVER create a new CHANGELOG.md — the file must already exist. If it is
   missing, stop and tell the developer.
```

---

## Worked example

The following is the real first entry in this project's `CHANGELOG.md`.
Use it as the quality benchmark for every entry you draft.

```markdown
## [2026-06-23] — Add Google Sign-In to web auth flow

### Added
- `signInWithGoogle()` service function in `web/src/services/auth.ts` that
  authenticates via Firebase Auth's `GoogleAuthProvider` (popup flow,
  `prompt: 'select_account'`) and idempotently upserts `users/{uid}` on
  first login so share-by-email lookups and Firestore rules continue to
  work for Google-only accounts.
- `loginWithGoogle` action exposed on `AuthContext`, mirroring the existing
  service-layer architecture (pages never import Firebase directly).
- Reusable `GoogleButton` component in `web/src/components/auth/` with the
  official multi-color G logo inlined per Google brand guidelines.
- "Continue with Google" button on both `/signin` and `/signup` screens,
  with its own loading state and inline error reporting.
- `docs/specs/google-auth.md` — feature spec with 15 acceptance criteria
  and pinned decisions (popup over redirect, no auto-account-linking,
  Google `displayName` used verbatim on first login, any Google account
  allowed, `select_account` prompt always).
- `docs/plans/2026-06-23_google-auth.md` — implementation plan.

### Changed
- `mapAuthError` (`web/src/utils/authErrors.ts`) now handles four
  OAuth-popup codes: `cancelled-popup-request` (suppressed),
  `popup-closed-by-user`, `popup-blocked`, and
  `account-exists-with-different-credential`.

### Notes
- **Runtime requirement:** Google must be enabled in Firebase Console
  (Authentication → Sign-in method → Google) and `localhost` + the
  production domain must be in the Authorized domains list. Without this
  the button will surface `auth/operation-not-allowed`.
- **Tests:** This repo does not yet have Vitest wired up. The spec
  enumerates the tests that must be added once tooling is in place.
- **Out of scope (deferred):** account linking flow, iOS Google Sign-In,
  "Manage Google connection" UI in Settings.
```

Notice:
- Title is imperative tense ("Add", not "Added")
- Each bullet answers *why* the thing exists, not just *what* it is
- The `### Fixed` and `### Removed` sections are omitted because nothing was fixed or removed
- Notes are concrete dev-facing warnings, not generic filler
