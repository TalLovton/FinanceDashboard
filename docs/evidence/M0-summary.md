# M0 summary: repo hygiene and project scaffold (completes P0)

Date: 2026-12-16 · Branch: `init-project` · Executed by Claude Code, run by Tal.
Status: all acceptance criteria met once the owner commits the changes below.

## Acceptance criteria
| Criterion | Status | Evidence |
|---|---|---|
| `.claude/` changes committed separately, first | Done | `fd7b08c`, pushed to `origin/init-project` |
| `git status` clean, no `.DS_Store` tracked | After owner commits | No `.DS_Store` is tracked; the files are ignored |
| Hook tests pass for every §3 case | Done | `passed=86 failed=0` |
| `uv sync`, then `uv run pytest -q` | Done | `1 passed in 0.01s` (Python 3.12.13) |
| `uv run python fixtures/check_fixtures.py` | Done | `Demo data verified: 31 rows + 1 delta, two settlements, 5960 -> 6000 ILS` (data check only, not a product test) |
| `CLAUDE.md` and D12 updated | Done | D11 restored, D12 added, toolchain line and design-system reference in `CLAUDE.md` |
| Two new skills exist | Done | `senior-backend-dev` (137 lines), `unit-testing` (106 lines). `/skills` listing to be confirmed by the owner |
| No business logic, runtime dependencies or AWS | Done | `dependencies = []`; only empty packages and a smoke test |

## What changed
- **`.gitignore`:** project section for secrets, private data, Node/CDK output, OS files, `.claude/settings.local.json`. `git check-ignore -v .claude/settings.local.json` → `.gitignore:232`.
- **Hooks (3 files) and `settings.json`:** documented `permissionDecision: "deny"` format (https://code.claude.com/docs/en/hooks). Git writes are caught inside compound commands. `protect-sensitive-files.sh` covers `Bash`, `Read`, `Grep`, `Glob` and blocks `private/` and `real-data/`.
- **Tests:** `tests/hooks/test_hooks.sh` (86 cases), `tests/unit/test_smoke.py`.
- **Toolchain and scaffold:** `pyproject.toml`, `uv.lock`, `.python-version` (3.12), `.nvmrc` (22), empty `services/{domain,imports,adapters,owner}` packages, `tests/{unit,integration}`, `docs/evidence/`.
- **Docs:** D11 restored and D12 added in `docs/00-Decisions.md`. `CLAUDE.md` prefixes spec names with `docs/`, states the toolchain, and references `docs/06-Design-System.md`. `docs/06-Design-System.md` itself is unmodified.
- **Skills:** added `senior-backend-dev` and `unit-testing`; `senior-frontend-dev` precedence line now includes the design system.
- **`CHANGELOG.md`:** one M0 entry.

## Commands run and results
| Command | Result |
|---|---|
| `bash tests/hooks/test_hooks.sh` | `passed=86 failed=0` |
| `uv sync` | created `.venv`; installed pytest 9.2.0, openpyxl 3.1.5 and their dependencies |
| `uv run pytest -q` | `1 passed in 0.01s` |
| `uv run python fixtures/check_fixtures.py` | `Demo data verified: 31 rows + 1 delta, two settlements, 5960 -> 6000 ILS` |

## Not done, limits, owner actions
- `.claude/settings.local.json` was not edited, per the spec. It still holds entries from another project (Firebase, wanderlog, `npx playwright`) and a broad `Bash(git *)`. **Owner: reset it by hand.**
- Hooks were tested by piping JSON to each script, not under live Grep/Glob calls. A Grep with no path or glob cannot be judged from its input. The Bash scan can block commands that merely mention a sensitive pattern (accepted false positive).
- No product tests exist yet. The smoke test only proves the harness.
- Owner: confirm `/skills` lists both new skills.

## Proposed commits (owner runs them)
1. Done: `fd7b08c chore(claude): adapt hooks and skills to the finance project`
2. `chore: gitignore secrets, private data, node, OS files and settings.local.json`: `.gitignore`
3. `fix(hooks): detect git writes in compound commands, protect Bash/Grep/Glob, use documented deny format`: three hooks, `.claude/settings.json`, `tests/hooks/`. Cite https://code.claude.com/docs/en/hooks
4. `chore: uv + Node 22 toolchain and empty package scaffold with smoke test`: `pyproject.toml`, `uv.lock`, `.python-version`, `.nvmrc`, `services/`, `tests/unit`, `tests/integration`, `docs/evidence/.gitkeep`
5. `docs: D11/D12, design system, CLAUDE.md, CHANGELOG and M0 summary`: `docs/00-Decisions.md`, `docs/06-Design-System.md`, `CLAUDE.md`, `CHANGELOG.md`, `docs/evidence/M0-summary.md`
6. `feat(skills): add senior-backend-dev and unit-testing, link design system`: the two new skills and `.claude/skills/senior-frontend-dev/SKILL.md`
