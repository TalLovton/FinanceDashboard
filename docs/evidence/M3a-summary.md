# M3a summary: portal scaffold and design-system foundations (DS-0, DS-1)

Branch: `m3_portal` (from `origin/main` at `1f6051e`, M1 + M2 merged). Not committed.
Pre-flight: `git status` clean except the untracked task file; branch name differs from the task's suggestion (`feat/m3a-portal-foundations`) because the owner created `m3_portal`.

## What was built
- **D13** added to `docs/00-Decisions.md` (between D12 and D14).
- **`portal/`**: Vite + React 18.3.1 + TypeScript 5.9.3 strict, ESLint (typescript-eslint, no `any`), Prettier, Vitest + Testing Library + jest-axe + jsdom. `index.html` is `lang="he" dir="rtl"`; no CDN, analytics or external fonts.
- **API layer**: `src/models/api.ts` generated from `docs/contracts/owner-api.openapi.json` (`npm run gen:api`, stale check `npm run check:api`). `src/services/http.ts` is the only `fetch` caller: bearer from an auth stub, `Idempotency-Key`, `If-Match`, error envelope to `ApiError` with `traceId` (falls back to `X-Trace-Id`). `VITE_API_BASE_URL` is the only `VITE_*` variable.
- **DS-0**: `src/design-system/tokens.css` (tier 1 primitives, tier 2 semantic light + `.dark`, tier 3 knobs, `@theme inline` mapping; Tailwind's default palette is removed so only semantic colours exist), Rubik Variable self-hosted (Hebrew + Latin + Latin-ext subsets only, `fonts.css`), `ThemeProvider` (light default / dark / system, privacy mode off by default and remembered, Radix `Direction.Provider dir="rtl"`), `utils/money.ts`, `utils/dates.ts`, `copy/he.ts`, `scripts/check-design-tokens.sh`, dev-only `/__tokens` page.
- **DS-1**: 15 primitives in `src/design-system/primitives/`: Button, IconButton, Input, CurrencyInput, Select, Switch, Checkbox, Badge/Tag, Tooltip, Tabs, Dialog (+ ConfirmDialog), Drawer/BottomSheet, Toast, Skeleton, Progress.

## Documentation used
- Tailwind v4 Vite plugin and `@theme inline`: https://tailwindcss.com/docs/theme, https://tailwindcss.com/docs/upgrade-guide
- shadcn CLI `init` and RTL (`--rtl`, `components.json` `rtl: true`): https://ui.shadcn.com/docs/cli, https://ui.shadcn.com/docs/rtl, https://ui.shadcn.com/docs/rtl/vite

## Results (run in this session)
| Command | Result |
|---|---|
| `npm ci` | ok, 0 vulnerabilities |
| `npm run typecheck` | no errors |
| `npm run lint` | no errors, no warnings |
| `npm run test` | 9 files, 44 tests passed |
| `npm run build` | built; fonts: hebrew 9 kB, latin 35 kB, latin-ext 19 kB |
| `npm run check:ds` | ok on `src`; fails (exit 1, 5 finding types) on `scripts/fixtures/bad`; passes on `scripts/fixtures/good` (also covered by a Vitest test) |
| `npm run check:api` | ok; fails after appending a line to `api.ts`, ok again after `gen:api` |
| `uv run pytest -q` (via test-runner) | 203 passed (Python unchanged) |
| `bash tests/hooks/test_hooks.sh` | passed=86 failed=0 |

## Token spot-check against 06
A script compared every semantic colour row of 06 §3.1 and the 8 chart colours (light and dark): 50 values checked, 0 mismatches. Shadows, radii, motion, breakpoints and the type scale follow 06 §4-5 by hand.

## Primitives
Each has tests for: renders, keyboard interaction, `jest-axe` with no violations, and no physical direction classes in the rendered DOM (portals included).
| Primitive | Keyboard tested | Notes |
|---|---|---|
| Button / IconButton | Enter, Space, disabled | `sm` is 44px on touch screens, 36px from `md`; IconButton requires `label`, `mirror` only for directional icons |
| Input / CurrencyInput | typing, tab/blur | CurrencyInput: text to integer agorot, malformed gives `null` + `aria-invalid`, never 0 |
| Select | Tab, Enter, ArrowDown, Enter | Radix Select |
| Switch / Checkbox | Space | 44px hit area via pseudo-element; indeterminate supported |
| Badge / Tag, Skeleton, Progress | n/a / n/a / aria values | Progress fills from the inline start and clamps |
| Tooltip | focus shows it | |
| Tabs | ArrowLeft moves to next tab in RTL | |
| Dialog / ConfirmDialog | open, focus inside, Escape, focus returns, confirm | ConfirmDialog is a Radix AlertDialog |
| Drawer | open, Escape, bottom and end sides | Built on Radix Dialog |
| Toast | message shown, close button | Built on Radix Toast |

## RTL issues (06 risk R1)
- shadcn's generated Dialog centring used `translate-x`, which flips wrongly in RTL: replaced with `inset-x` + `mx-auto`.
- Switch thumb needs explicit `rtl:` translate variants.
- Toast swipe direction is physical in Radix: set to `down` (bottom toast) to avoid a left/right assumption.
- Select, Tabs and Dialog follow the `Direction` provider with no manual fix (Tabs verified by test: ArrowLeft moves forward).
- Drawer "end" side uses `slide-in-from-end`/`end-0`.

## Deviations and things to know
- **React 18.3.1 and TypeScript 5.9.3, not the newest** (React 19 / TypeScript 7): the task says React 18; `typescript-eslint` supports TypeScript below 6.1 and `openapi-typescript` 7 needs TypeScript 5.x.
- **Node**: the machine has Node 24.12, not 22. `.nvmrc` and `engines` say 22; everything ran on 24.
- **shadcn components were not kept as generated**: the CLI (`init --rtl --base radix`, then `add`) produced shadcn palette names and many arbitrary values that `check:ds` forbids, so each file was rewritten against our tokens, keeping its Radix structure and logical classes. The CLI also added a Geist font and a stray `cn` package; both were removed.
- **Extra dependencies from the shadcn setup, pinned exactly**: `shadcn` (its `tailwind.css` custom variants) and `tw-animate-css` (animation utilities). Not on the D13 list as such; owner to confirm or ask for removal. `vaul` and `sonner` (shadcn's Drawer/Toast) were deliberately not used; Radix primitives cover both.
- **Dev page**: `/__tokens` returned 200 from the dev server and its code is absent from `dist` (no `__tokens` route, no `TokensPage`). The Hebrew labels for that page live in `copy/he.ts` and are still in the bundle (a few strings).
- **Not verified visually**: the browser extension was not connected, so there are no screenshots of `/__tokens` in light, dark or privacy mode. Dark mode contrast for `border.input` and `status.warningText` (R3) is not measured. Behaviour is covered by tests only. Owner: open `npm run dev` and visit `/__tokens`.
- **No external runtime requests**: `dist` and `index.html` contain no CDN or font URLs; the only `http(s)` strings in the bundle are XML namespaces, the React error-decoder text and a Tailwind comment, none fetched. Fonts load from the build's own `assets/`. Not checked with a live network panel (see above).
- Direct dependency `@tailwindcss/vite` etc. are pinned exactly in `package.json`; `package-lock.json` is committed.

## Owner actions
1. Open the dev page and confirm light, dark and privacy mode look right.
2. Confirm or reject `shadcn` and `tw-animate-css` as tooling dependencies.
3. Review and commit (git writes are hook-gated), push, open the PR, tell the Team Lead "M3a ready".
