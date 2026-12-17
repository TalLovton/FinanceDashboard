# M3b summary: app shell, patterns, finance components, trend chart

Branch `m3_portal`, built on top of the uncommitted M3a work (owner decision). The task's pre-flight (M3a merged, `feat/m3b-components`) was skipped on purpose.

## Checks actually run (in `portal/`)
| Command | Result |
|---|---|
| `npm run typecheck` | clean |
| `npm run lint` | clean |
| `npx vitest run` | 14 files, 91 tests passed |
| `npm run build` | ok (JS 374 kB, 122 kB gzip; CSS 36 kB) |
| `npm run check:ds` | ok |
| `npm run check:api` | ok |
| `uv run pytest -q` (test-runner) | 203 passed |
| `bash tests/hooks/test_hooks.sh` (test-runner) | 86 passed, 0 failed |

## Not verified
- **Widths 360 / 768 / 1280 by eye: not done.** The Chrome extension was not connected. Layout is covered only by tests (mobile renders a bottom nav and no sidebar, cards instead of table, filters in a bottom sheet) and class inspection. **Owner action:** open `npm run dev`, `/__components` and `/`, check the three widths in light and dark.
- Real data fetching and page assembly are M3c; pages are placeholders.

## File split
- **M3a (earlier):** tokens, theme, 15 primitives, `utils/`, `services/http.ts`, generated API types, `/__tokens`, `check:ds`, `check:api`.
- **M3b (this task):** `design-system/{shell,patterns,charts}`, `components/finance`, `hooks/`, `pages/`, `models/index.ts`, `dev/ComponentsPage.tsx`, `dropdown-menu`, `variants.css`, copy additions, tests.
- **M3b clean-ups of M3a:** removed `shadcn` dep (variants copied to `variants.css`); moved `tailwindcss`, `@tailwindcss/vite`, `tw-animate-css` to devDependencies; added `react-router` 7.18.8 (v8 needs React 19) and `recharts` 3.11.3.
- `docs/06-Design-System.md` v1.1: `border.input` 3.65/3.38/3.75, `status.warningText` dark 6.94 marked verified, R3 verified.

## Note on 06
The light-theme `warningText` on `warning.bg` computes to **7.16:1**, not the 7.95 written in 06. Still passes AA; value left unedited for the owner to decide.

## R2: Recharts in RTL (findings)
- `<XAxis reversed>` puts the earliest month at the right edge; `<YAxis orientation="right">` puts amounts on the right. Both confirmed in the rendered SVG (tests assert the tick x positions).
- The chart wrapper is `dir="ltr"` so Recharts' own geometry is not mirrored; the reversal is explicit.
- Recharts' line animation overwrites `stroke-dasharray`, so the dashed target line has animation off. Other lines honour `prefers-reduced-motion`.
- Tick labels render in `.recharts-*-tick-labels` groups, not under the axis group (matters for tests).
- Identity is not colour-only: circle vs diamond markers, hollow markers for partial months, legend, and a table alternative.
- jsdom has no layout, so `TrendChart` takes a `size` prop for tests only.
- Dataviz skill reference files could not be read (sensitive-path hook), so I applied its rules from the skill text: one axis, legend, table view, 2px lines, markers of 8px, 2px surface ring. The palette validator was not run; colours are the 06 tokens.

## No client-side money math
Grep over components, charts, patterns, shell, pages and hooks for `reduce`, `*`/`/` on amounts, `/100`, `/10`: no matches after moving the one percentage-to-CSS-width conversion into `utils/money.ts` (`pctTenthsToCssWidth`, tested). The category list sorts by comparison only. Dev gallery and snapshot are absent from `dist` (`__components`, `__tokens`, `p1-snapshot` count 0); one Hebrew copy label remains, as in M3a.

## Owner actions
1. Check widths by eye (above).
2. Decide on the 06 `warningText` 7.95 vs 7.16 value.
3. Commit, push, PR (hook-gated; M3a and M3b are in one working tree).
