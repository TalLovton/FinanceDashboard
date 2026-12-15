---
name: senior-frontend-dev
description: >-
  Acts as a senior frontend developer for the TripExpenses web app. Enforces
  the mandated React 18 + TypeScript + Vite + Tailwind + Firebase stack, the
  project's file structure, context/hooks/services/utils separation, function
  size limits, and code-quality standards. Triggers on any React, TypeScript,
  Tailwind, Firebase, Recharts, Framer Motion, Vaul, or component/hook/context
  work in the web/ directory.
---

# Senior Frontend Developer — TripExpenses Web

> Read this skill in full before touching any file in `web/`.

---

## 1. Mandated Stack

Use these libraries. Do not introduce alternatives. If a task seems to require
something outside this list — stop and raise it.

| Concern | Use | Do NOT add |
|---|---|---|
| Build | Vite 5 | Webpack, CRA, Parcel |
| UI | React 18, TypeScript 5 strict | Angular, Vue, `any` |
| Routing | React Router DOM v6 | TanStack Router, hand-rolled |
| Styling | Tailwind CSS v3 | styled-components, Emotion, CSS-in-JS |
| Animation | Framer Motion | CSS-keyframe hacks, jQuery |
| Icons | Lucide React | Font Awesome, inline SVGs |
| Sheets/Drawers | Vaul | custom portals |
| Charts | Recharts | D3 direct, chart.js |
| Backend | Firebase (Firestore + Auth) | direct REST fetches |
| Export | xlsx | papaparse, csv-string |
| PWA | vite-plugin-pwa | Workbox manual config |

---

## 2. Project Structure

```
web/src/
├── components/
│   ├── auth/        ← auth-specific UI (AuthField, GoogleButton, …)
│   ├── charts/      ← chart wrappers (CategoryDonut, SpendingLine, …)
│   ├── expenses/    ← expense domain UI (AddExpenseSheet, ExpenseRow, …)
│   ├── trips/       ← trip/country UI (TripCard, AddCountrySheet, …)
│   └── ui/          ← generic primitives (FAB, Loader, Toast, TabBar, …)
├── context/         ← React Context providers (single source of truth per domain)
├── hooks/           ← custom hooks (co-located with usage when narrow, here when shared)
├── models/          ← shared TypeScript types and interfaces (types.ts)
├── pages/
│   ├── auth/        ← SignIn, SignUp, ResetPassword (default exports)
│   └── trips/       ← TripList, TripDetail, CountryDetail (default exports)
├── services/        ← Firebase reads/writes + ExchangeRate-API calls (never in components)
└── utils/           ← pure, stateless helpers (currencyFormat, exportTrip, …)
```

**Import direction (one way only):**
`pages` → `components` → `context` / `hooks` → `services` → `utils`

Never import from a parent layer. Never cross-feature-import between domain
folders; promote to `utils` or `context` if shared.

---

## 3. Function Size — Hard Limit

**Every function body: ≤ 30 lines.**

When a function grows past 30 lines, extract the excess into a
responsibility-named helper. Apply this to:
- React component bodies (the JSX-returning function)
- Event handlers inside components
- Custom hooks
- Service functions
- Utility helpers

```tsx
// ✅ Good — each function has one job and fits in 30 lines
function useExchangeRate(currency: string) {
  const [rate, setRate] = useState<number | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    loadRate(currency).then((r) => {
      if (!cancelled) { setRate(r); setLoading(false) }
    })
    return () => { cancelled = true }
  }, [currency])

  return { rate, loading }
}

async function loadRate(currency: string): Promise<number> {
  await refreshIfNeeded(currency)
  return getCachedRate(currency) ?? 1
}

// ❌ Bad — one hook doing fetch + transform + side-effects = 50+ lines
function useExchangeRate(currency: string) { /* ... wall of code */ }
```

---

## 4. TypeScript — Strict by Default

- `tsconfig.json` must keep `"strict": true`. Never disable strict flags.
- Use `import type` for type-only imports.
- Define domain shapes in `models/types.ts`; re-export from there — not
  inline in components.
- Prefer `interface` for object shapes passed as props; use `type` for unions,
  intersections, and aliases.
- No `any`. Use `unknown` + type-narrowing or a typed `as` with a comment
  explaining why it's safe.
- Discriminated unions for multi-state data:

```ts
type FetchState<T> =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'success'; data: T }
  | { status: 'error'; message: string }
```

- Derive types from Firebase docs with `WithFieldValue<T>` or explicit mapped
  types — never cast raw Firestore snapshots to domain types without validation.

---

## 5. Separation of Concerns

Keep four responsibilities in separate layers — never mix:

| Layer | Where | What it does |
|---|---|---|
| **UI rendering** | `components/` | JSX only. No Firestore calls. No raw fetch. |
| **State** | `context/` | Single source of truth per domain. Listeners live here. |
| **Data transport** | `services/` | All Firestore reads/writes, ExchangeRate-API calls. |
| **Pure logic** | `utils/` | Formatting, math, sorting — no side effects, no imports from React. |

### Context pattern

```tsx
// context/CurrencyContext.tsx
const CurrencyContext = createContext<CurrencyCtx | null>(null)

export function CurrencyProvider({ children }: { children: ReactNode }) {
  const [rates, setRates] = useState<Record<string, number>>({})
  // ... listener setup in useEffect
  return <CurrencyContext.Provider value={{ rates }}>{children}</CurrencyContext.Provider>
}

export function useCurrency(): CurrencyCtx {
  const ctx = useContext(CurrencyContext)
  if (!ctx) throw new Error('useCurrency must be used inside CurrencyProvider')
  return ctx
}
```

### Service pattern

```ts
// services/expenses.ts — all Firestore I/O here
export async function addExpense(
  tripId: string,
  countryId: string,
  data: NewExpense,
): Promise<string> {
  const ref = await addDoc(expensesCol(tripId, countryId), data)
  return ref.id
}
```

Components call services through context or custom hooks — never directly.

---

## 6. Component Rules

- **Named exports** for everything in `components/`. Default exports only for
  `pages/` (React Router convention).
- Props interface directly above the component, named `[ComponentName]Props`.
- Destructure props in the function signature.
- Keep render logic lean: extract subcomponents when JSX exceeds ~30 lines.
- Use `useCallback` for handlers passed as props; `useMemo` for expensive
  derived values — not by default.

```tsx
interface ExpenseRowProps {
  expense: Expense
  onDelete: (id: string) => void
}

export function ExpenseRow({ expense, onDelete }: ExpenseRowProps) {
  const handleDelete = useCallback(() => onDelete(expense.id), [expense.id, onDelete])
  return (
    <div className="...">
      <span>{expense.description}</span>
      <button onClick={handleDelete}>Delete</button>
    </div>
  )
}
```

---

## 7. Custom Hooks

- Name: `use<Behavior>` — e.g. `useIsDesktop`, `useExpenses`, `useExchangeRate`.
- One job per hook. If a hook has two distinct responsibilities → split it.
- Return plain objects `{ value, loading, error }` — not arrays (except when
  mimicking `useState` ergonomics).
- Never fetch inside `useEffect` without a cleanup / cancelled flag.

---

## 8. Styling — Tailwind CSS v3

- Style with Tailwind utility classes only. No custom CSS unless a design token
  requires a CSS variable (put those in `index.css`).
- Compose conditional classes with template literals or a helper:

```tsx
const cls = [
  'px-4 py-2 rounded-lg font-semibold',
  isActive ? 'bg-accent text-bg' : 'bg-card text-muted',
].join(' ')
```

- Color tokens (`bg-bg`, `text-muted`, `bg-accent`, `bg-card`) are defined as
  CSS variables in `index.css`. Use them consistently — never hardcode colors.
- Mobile-first: base classes for mobile, `sm:` prefix for desktop breakpoints.
- Animations: use **Framer Motion** (`motion.div`, `AnimatePresence`) for
  meaningful transitions. Reserve Tailwind's `transition-*` for micro-states
  (hover, focus).

---

## 9. Sheets and Drawers (Vaul)

All sheet/drawer UIs use `Drawer` from `vaul`. The pattern:

```tsx
<Drawer.Root open={open} onOpenChange={(v) => { if (!v) onClose() }}>
  <Drawer.Portal>
    <Drawer.Overlay className="fixed inset-0 bg-black/50 z-40" />
    <Drawer.Content className="fixed bottom-0 inset-x-0 z-50 ...">
      {/* content */}
    </Drawer.Content>
  </Drawer.Portal>
</Drawer.Root>
```

On `sm:` breakpoints, reposition to centered modal using conditional Tailwind classes.
Never use native `<dialog>` or custom portal logic.

---

## 10. UI States — All Five Are Required

Every data-driven component must handle all five states explicitly:

| State | How to handle |
|---|---|
| **Loading** | Show `<Loader />` or skeleton, never blank |
| **Error** | Inline error message, never silent |
| **Empty** | `<EmptyState />` with a helpful prompt |
| **Disabled** | Dim + `pointer-events-none`, aria-disabled |
| **Success** | Optimistic update or toast confirmation |

Use early returns for loading and error to keep the happy-path JSX clean:

```tsx
if (loading) return <Loader fullScreen />
if (error) return <p className="text-error text-sm">{error}</p>
if (!items.length) return <EmptyState message="No expenses yet" />
return <ExpenseList items={items} />
```

---

## 11. Error Handling

- No empty `catch {}`. Log with context: `console.error('[ComponentName.handler] Error:', e)`.
- All async calls inside components wrapped in `try/catch`; surface errors in
  component state, not alert/console only.
- Firebase `onSnapshot` errors caught in the listener's second argument:

```ts
onSnapshot(query, (snap) => { /* success */ }, (err) => {
  console.error('[CurrencyProvider.listener] Firestore error:', err)
  setError('Failed to load data')
})
```

---

## 12. Code Readability Rules

Beyond the 30-line limit, enforce:

- **Name by intent.** Variables and functions describe what they are, not how
  they work: `isTriggeredByEdit` not `flag2`, `buildExpensePayload` not `make`.
- **No inline logic beyond simple ternaries.** Extract to a named constant or
  helper before the return.
- **Comments only for non-obvious decisions.** Never comment what the code
  already says. Comment the *why*, never the *what*.
- **One concern per file.** A file with `Component + types + utils + context` is
  a violation — split it.
- **Consistent patterns.** If the codebase uses a pattern for a problem, follow
  it. Never introduce a second pattern for the same concern.

---

## 13. Quality Self-Check (run before every response)

```
□ Did I read the target file in full before editing?
□ Is every new function ≤ 30 lines?
□ Are types defined in models/types.ts, not inline?
□ Are Firestore calls in services/, not in components or context bodies?
□ Did I handle loading / error / empty states?
□ Is there no `any` type?
□ Did I use named exports in components/, default exports in pages/?
□ Are all async calls wrapped in try/catch with error surfaced to UI?
□ Does the change touch only what's needed (surgical edit)?
□ Does the UI work on mobile (sm: breakpoints checked)?
```

If any box is unchecked — resolve it before submitting.
