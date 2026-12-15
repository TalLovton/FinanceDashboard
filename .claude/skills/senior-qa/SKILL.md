---
name: senior-qa
description: Two modes — (1) Pre-push diff review: checks whether recent changes could break or regress other functions and logic; (2) UI automation: runs a full Playwright end-to-end suite against the Firebase Emulator covering register, sign-in, trips, countries, expenses, settings, and sign-out, then writes a structured bug report to QA/. Use when the user says "pre-push", "qa before push", "check before push", "ui test", "e2e", "run playwright", "run automation", or the beforeShellExecution hook intercepts a git push command.
---

# Senior QA — Pre-Push Review + UI Automation

Two independent modes. Read the trigger to decide which to run.

| Trigger | Mode |
|---|---|
| "pre-push" / "qa before push" / `git push` intercepted | **Mode A — Pre-Push Diff Review** |
| "ui test" / "e2e" / "run playwright" / "run automation" | **Mode B — UI Automation Testing** |

---

## MODE A — Pre-Push Diff Review

Intercepts `git push`, reviews recent changes for regressions and breakage, and creates a QA report if anything looks wrong.

### Step 1 — Collect the diff

Run these commands (read-only, safe):

```bash
git diff HEAD~1 HEAD --stat          # what files changed and by how much
git diff HEAD~1 HEAD                 # full diff of all changes
git log --oneline -5                 # recent commit context
```

If the push includes uncommitted staged changes, also run:

```bash
git diff --staged --stat
git diff --staged
```

### Step 2 — Launch senior-qa subagent

Pass the full diff to a `senior-qa` subagent with this prompt:

```
Review the following git diff for a React/TypeScript + Firebase project.

For every changed function, utility, hook, context, or service:
1. Identify all other parts of the codebase that call or depend on the changed code.
2. Determine whether the change could cause a regression, type error, runtime crash, broken import, or broken contract in any of those callers.
3. Flag any edge cases or branches that the change removes, alters, or leaves unhandled.
4. Flag any Firebase Firestore data shape changes that could break existing documents.

Return your findings as a list:
- ✅ SAFE — <file>: <reason>
- ⚠️  RISK — <file>:<line> — <what could break> — <suggested fix or check>
- ❌ BLOCKER — <file>:<line> — <what will definitely break>

End with one of:
VERDICT: PASS     (no risks or blockers found)
VERDICT: WARN     (risks found — review before pushing)
VERDICT: BLOCK    (blockers found — do not push)

Diff:
[paste full diff here]
```

### Step 3 — Evaluate verdict

| Verdict | Action |
|---------|--------|
| `PASS` | Allow push. Log a one-line note to the user: "QA passed — no regressions detected." |
| `WARN` | Show the ⚠️ findings to the user. Ask: "Push anyway, or fix first?" Do **not** suggest the push command until the user answers. Write a QA report (see Step 4). |
| `BLOCK` | Tell the user clearly: "Push blocked — regressions detected." Do **not** suggest the push command. Write a QA report (see Step 4). |

### Step 4 — Write QA report (WARN or BLOCK only)

Create a file at:

```
QA/YYYY-MM-DD_pre-push-<short-branch-or-topic>.md
```

Use this template:

```markdown
## QA Report — Pre-Push Review
Date: YYYY-MM-DD
Branch: <current branch>
Verdict: WARN | BLOCK
Commits reviewed: <git log --oneline -5 output>

### Findings

| File | Line | Severity | Issue | Suggested fix |
|------|------|----------|-------|---------------|
| ... | ... | ⚠️ / ❌ | ... | ... |

### Safe changes

| File | Verdict | Reason |
|------|---------|--------|
| ... | ✅ SAFE | ... |

### Resolution
- [ ] Issues above addressed
- [ ] Re-run pre-push QA before pushing
```

### Step 5 — Report to user

Always end with a clear, short summary:

```
Pre-push QA: [PASS ✅ | WARN ⚠️ | BLOCK ❌]
<one sentence summary>
QA report: QA/YYYY-MM-DD_pre-push-<topic>.md   ← only if WARN or BLOCK
```

### Mode A Rules

- Never suggest or run `git push` if verdict is BLOCK.
- Never skip Step 2 even for small diffs — one-line changes can break callers.
- The QA report is append-only — never edit a past report file.
- If git diff returns nothing (empty repo or no commits), report "No diff available — QA skipped" and allow push.
- If the senior-qa subagent is unavailable, fall back to manually checking callers of every changed export.

---

## MODE B — UI Automation Testing

Runs a full Playwright end-to-end suite against the local Firebase Emulator.
Discovers every runtime crash, broken flow, and UI failure, then writes a
structured bug report. **Report only — no auto-fixing.**

---

### Step 1 — Check prerequisites

Run all checks in parallel:

```bash
# 1. Playwright installed?
ls web/node_modules/@playwright/test 2>/dev/null && echo "FOUND" || echo "MISSING"

# 2. Playwright config exists?
ls web/playwright.config.ts 2>/dev/null && echo "FOUND" || echo "MISSING"

# 3. e2e folder exists?
ls web/e2e 2>/dev/null && echo "FOUND" || echo "MISSING"

# 4. Firebase CLI installed?
which firebase && echo "FOUND" || echo "MISSING"

# 5. firebase.json has emulator config?
grep -l '"emulators"' firebase.json 2>/dev/null && echo "FOUND" || echo "MISSING"
```

**If any prerequisite is MISSING**, run the scaffolding steps in Step 2 for
that item. If all are FOUND, skip to Step 3.

---

### Step 2 — Scaffold (only for missing items)

#### 2a — Install Playwright (if missing)

```bash
cd web && npm install --save-dev @playwright/test
npx playwright install chromium
```

#### 2b — Create `web/playwright.config.ts` (if missing)

```ts
import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  retries: 1,
  reporter: [['json', { outputFile: 'e2e/results.json' }], ['list']],
  use: {
    baseURL: 'http://localhost:5173',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    video: 'on-first-retry',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'npm run dev',
    url: 'http://localhost:5173',
    reuseExistingServer: true,
  },
})
```

#### 2c — Create `web/e2e/` folder and helpers (if missing)

Create `web/e2e/helpers/auth.ts`:

```ts
import type { Page } from '@playwright/test'

export async function registerUser(page: Page, email: string, password: string, name: string) {
  await page.goto('/signup')
  await page.getByTestId('name-input').fill(name)
  await page.getByTestId('email-input').fill(email)
  await page.getByTestId('password-input').fill(password)
  await page.getByTestId('signup-button').click()
  await page.waitForURL('**/trips**', { timeout: 10000 })
}

export async function signIn(page: Page, email: string, password: string) {
  await page.goto('/signin')
  await page.getByTestId('email-input').fill(email)
  await page.getByTestId('password-input').fill(password)
  await page.getByTestId('signin-button').click()
  await page.waitForURL('**/trips**', { timeout: 10000 })
}

export async function signOut(page: Page) {
  await page.getByTestId('user-menu').click()
  await page.getByTestId('signout-button').click()
  await page.waitForURL('**/signin**', { timeout: 10000 })
}
```

Create `web/e2e/helpers/seed.ts`:

```ts
// Seeds test data via the app UI — no direct Firestore calls
import type { Page } from '@playwright/test'

export async function createTrip(page: Page, name: string, description = '') {
  await page.getByTestId('add-trip-button').click()
  await page.getByTestId('trip-name-input').fill(name)
  if (description) await page.getByTestId('trip-description-input').fill(description)
  await page.getByTestId('save-trip-button').click()
  await page.waitForSelector(`[data-testid="trip-card"]:has-text("${name}")`)
}

export async function createCountry(page: Page, countryName: string) {
  await page.getByTestId('add-country-button').click()
  await page.getByTestId('country-name-input').fill(countryName)
  await page.getByTestId('save-country-button').click()
  await page.waitForSelector(`[data-testid="country-card"]:has-text("${countryName}")`)
}

export async function addExpense(page: Page, amount: string, description: string, category: string) {
  await page.getByTestId('add-expense-fab').click()
  await page.getByTestId('expense-amount-input').fill(amount)
  await page.getByTestId('expense-description-input').fill(description)
  await page.getByTestId('expense-category-select').selectOption(category)
  await page.getByTestId('save-expense-button').click()
  await page.waitForSelector(`[data-testid="expense-row"]:has-text("${description}")`)
}
```

#### 2d — Add emulator config to `firebase.json` (if missing)

Append to `firebase.json` under the root object:

```json
"emulators": {
  "auth": { "port": 9099 },
  "firestore": { "port": 8080 },
  "ui": { "enabled": true, "port": 4000 }
}
```

#### 2e — Add emulator env vars to `web/.env.test` (if missing)

```
VITE_FIREBASE_USE_EMULATOR=true
VITE_FIREBASE_AUTH_EMULATOR_HOST=localhost:9099
VITE_FIREBASE_FIRESTORE_EMULATOR_HOST=localhost:8080
```

---

### Step 3 — Start the Firebase Emulator

Open a background terminal and run:

```bash
firebase emulators:start --only auth,firestore --import=./e2e/emulator-seed --export-on-exit=./e2e/emulator-seed
```

Wait until you see `All emulators ready` in the output before continuing.
If the emulator fails to start, report the error to the user and stop.

---

### Step 4 — Write the full test suite

Create or overwrite `web/e2e/full-suite.spec.ts` with the following test scenarios.
Each scenario is self-contained and runs in order within its `describe` block.

#### Scenarios to cover

```
AUTH FLOWS
  ✓ Register — valid credentials → lands on TripList
  ✓ Register — duplicate email → shows inline error
  ✓ Register — weak password → shows inline error
  ✓ Register — empty fields → shows validation errors
  ✓ Sign in — valid credentials → lands on TripList
  ✓ Sign in — wrong password → shows inline error
  ✓ Sign in — unregistered email → shows inline error
  ✓ Sign out → returns to SignIn page
  ✓ Reset password — valid email → shows confirmation message

TRIP MANAGEMENT
  ✓ Create trip — valid name → appears in TripList
  ✓ Create trip — empty name → shows validation error
  ✓ Edit trip — change name → TripCard shows updated name
  ✓ Delete trip → removed from TripList, no crash on navigation

COUNTRY MANAGEMENT (inside a trip)
  ✓ Add country → appears in TripDetail
  ✓ Add country — duplicate name → shows validation error
  ✓ Edit country — change name → updated in list
  ✓ Delete country → removed from TripDetail

EXPENSE MANAGEMENT (inside a country)
  ✓ Add expense — all fields valid → appears in list
  ✓ Add expense — zero amount → shows validation error
  ✓ Add expense — negative amount → shows validation error
  ✓ Add expense — select built-in category → saved and displayed correctly
  ✓ Add expense — select custom category (if exists) → saved and displayed correctly
  ✓ Add expense — non-ILS currency → total converts to ₪ correctly
  ✓ Edit expense — change amount → list reflects new total
  ✓ Edit expense — change category → filter chip updates
  ✓ Delete expense → removed from list, totals update

DASHBOARD & CHARTS
  ✓ Dashboard loads with data → no blank panels, no console errors
  ✓ Category donut chart renders → segments visible
  ✓ Spending line chart renders → line visible
  ✓ Category filter chips → filtering list correctly
  ✓ Empty state — no expenses → EmptyState component shown, no crash

SETTINGS
  ✓ Settings page loads → no crash
  ✓ Update display name → saved and reflected in UI
  ✓ Change password — valid new password → success message
  ✓ Change password — mismatch confirm → shows validation error

NAVIGATION & EDGE CASES
  ✓ Deep-link to /trips/:id → loads TripDetail without crash
  ✓ Deep-link to /trips/:id/countries/:id → loads CountryDetail without crash
  ✓ Navigate back from CountryDetail → returns to TripDetail correctly
  ✓ Reload on TripDetail → re-fetches and renders data (no white screen)
  ✓ Sign in → sign out → sign in again → no stale state crash
```

**Full `web/e2e/full-suite.spec.ts` template:**

```ts
import { test, expect } from '@playwright/test'
import { registerUser, signIn, signOut } from './helpers/auth'
import { createTrip, createCountry, addExpense } from './helpers/seed'

const TEST_EMAIL = `qa-${Date.now()}@waylog-test.dev`
const TEST_PASSWORD = 'Test@123456'
const TEST_NAME = 'QA User'

test.describe('Auth flows', () => {
  test('register with valid credentials lands on TripList', async ({ page }) => {
    await registerUser(page, TEST_EMAIL, TEST_PASSWORD, TEST_NAME)
    await expect(page).toHaveURL(/\/trips/)
  })

  test('register with duplicate email shows inline error', async ({ page }) => {
    await page.goto('/signup')
    await page.getByTestId('name-input').fill(TEST_NAME)
    await page.getByTestId('email-input').fill(TEST_EMAIL)
    await page.getByTestId('password-input').fill(TEST_PASSWORD)
    await page.getByTestId('signup-button').click()
    await expect(page.getByTestId('auth-error')).toBeVisible()
  })

  // ... (all other auth scenarios follow the same pattern)
})

test.describe('Trip management', () => {
  test.beforeEach(async ({ page }) => {
    await signIn(page, TEST_EMAIL, TEST_PASSWORD)
  })

  test('create trip with valid name appears in list', async ({ page }) => {
    await createTrip(page, 'Europe 2026')
    await expect(page.getByText('Europe 2026')).toBeVisible()
  })

  test('create trip with empty name shows validation error', async ({ page }) => {
    await page.getByTestId('add-trip-button').click()
    await page.getByTestId('save-trip-button').click()
    await expect(page.getByTestId('trip-name-error')).toBeVisible()
  })

  // ... (edit, delete scenarios)
})

test.describe('Expense management', () => {
  test.beforeEach(async ({ page }) => {
    await signIn(page, TEST_EMAIL, TEST_PASSWORD)
    await createTrip(page, 'Test Trip')
    await page.getByText('Test Trip').click()
    await createCountry(page, 'France')
    await page.getByText('France').click()
  })

  test('add expense with valid fields appears in list', async ({ page }) => {
    await addExpense(page, '50', 'Dinner', 'food')
    await expect(page.getByText('Dinner')).toBeVisible()
  })

  test('add expense with zero amount shows validation error', async ({ page }) => {
    await page.getByTestId('add-expense-fab').click()
    await page.getByTestId('expense-amount-input').fill('0')
    await page.getByTestId('save-expense-button').click()
    await expect(page.getByTestId('amount-error')).toBeVisible()
  })

  // ... (all other expense scenarios)
})

test.describe('Navigation and edge cases', () => {
  test('reload on TripDetail does not show white screen', async ({ page }) => {
    await signIn(page, TEST_EMAIL, TEST_PASSWORD)
    await createTrip(page, 'Reload Trip')
    await page.getByText('Reload Trip').click()
    const url = page.url()
    await page.reload()
    await expect(page).toHaveURL(url)
    await expect(page.getByTestId('trip-detail-container')).toBeVisible()
  })
})
```

---

### Step 5 — Run the suite

```bash
cd web && npx playwright test e2e/full-suite.spec.ts --reporter=json
```

Parse `web/e2e/results.json` after the run completes.

Also capture browser console errors by running:

```bash
cd web && npx playwright test e2e/full-suite.spec.ts \
  --reporter=json \
  2>&1 | tee e2e/run.log
```

---

### Step 6 — Parse results and classify bugs

For every failed test, extract:

1. **Test name** — the full `describe > test` title
2. **Failure type** — one of:
   - `CRASH` — unhandled JS exception / white screen / page.goto timeout
   - `ASSERTION` — expected element not found / wrong text / wrong URL
   - `VALIDATION` — form error not shown when it should be, or shown when it shouldn't
   - `NAVIGATION` — wrong route, missing redirect, stale URL
   - `DATA` — wrong value displayed, total wrong, missing record
3. **Reproduction steps** — the exact sequence of actions that triggered the failure
4. **Expected vs actual** — what Playwright expected vs what it got
5. **Screenshot / trace path** — from `test-results/` folder if captured
6. **Likely cause** — best guess at the component, hook, or service responsible (read the source if needed to narrow it down)

---

### Step 7 — Write QA report

Create a file at:

```
QA/YYYY-MM-DD_ui-automation-<branch>.md
```

Use this template:

```markdown
## QA Report — UI Automation (Playwright)
Date: YYYY-MM-DD
Branch: <current branch>
Environment: Firebase Emulator (auth:9099, firestore:8080)
Browser: Chromium (headless)
Suite: web/e2e/full-suite.spec.ts

### Summary

| Total tests | Passed | Failed | Skipped |
|-------------|--------|--------|---------|
| N           | N      | N      | N       |

Overall verdict: PASS ✅ | FAILURES FOUND ❌

---

### Failures

#### BUG-001 — <Test name>

| Field | Value |
|---|---|
| **Type** | CRASH / ASSERTION / VALIDATION / NAVIGATION / DATA |
| **Describe block** | `<describe title>` |
| **Test** | `<test title>` |
| **Steps to reproduce** | 1. ... 2. ... 3. ... |
| **Expected** | ... |
| **Actual** | ... |
| **Screenshot** | `test-results/<path>.png` (if captured) |
| **Likely cause** | `<file>:<line>` — <component or function name> |

---

#### BUG-002 — ...

(repeat for every failure)

---

### Console errors logged during tests

| Test | Error message | File | Line |
|------|--------------|------|------|
| ... | ... | ... | ... |

---

### Passed scenarios

<collapsible list of all passing test names>

---

### Recommended next steps

- [ ] BUG-001: <one-line fix suggestion>
- [ ] BUG-002: <one-line fix suggestion>
- [ ] Re-run suite after fixes to confirm resolution
```

---

### Step 8 — Report to user

End with:

```
UI Automation QA: [PASS ✅ | FAILURES FOUND ❌]
Tests: <N passed> / <N total>
Bugs found: <N> — see QA/YYYY-MM-DD_ui-automation-<branch>.md
<one sentence summary of the most critical failure, if any>
```

**This skill reports bugs only. It does not fix them.**
Show the report path and wait for the developer to decide what to fix.

---

### Mode B Rules

- Never run `firebase emulators:start` without confirming the emulator is not already running (`lsof -i :8080` check first).
- Never write tests that call Firestore or Firebase Auth SDKs directly — all test actions go through the browser UI.
- Never hardcode production Firebase credentials in test files — always use emulator env vars.
- Test data uses throwaway emails (`qa-<timestamp>@waylog-test.dev`) — never real addresses.
- Screenshots and traces go in `web/test-results/` — never commit them to git.
- The QA report is append-only — never edit a past report file.
- If the emulator fails to start, stop and report the error — do not run tests against production.
- If `data-testid` attributes are missing from app components, list them as a prerequisite gap in the report rather than skipping the test.
