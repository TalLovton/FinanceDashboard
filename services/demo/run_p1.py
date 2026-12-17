"""P1 demo: import the synthetic fixtures, build December snapshots before/after delta.csv, write evidence JSON.

Run: uv run python -m services.demo.run_p1   (writes .local/p1-demo.sqlite and docs/evidence/p1-snapshot-v{1,2}.json)
Everything is computed from the files; no totals are hardcoded. Synthetic data only.
"""
import json
from datetime import UTC, date, datetime
from pathlib import Path

from services.adapters.sqlite_repo import SqliteRepository
from services.demo.run_m1b import FIXTURES, ROOT
from services.domain.ledger import commit_import
from services.domain.models import Source, SourceKind
from services.domain.ports import PlanVersion
from services.domain.snapshot import build_snapshot
from services.imports.preview import build_preview

DB_PATH = ROOT / ".local" / "p1-demo.sqlite"
EVIDENCE = ROOT / "docs" / "evidence"


def _summary(label: str, s: dict, rows: int) -> None:
    k, p, w = s["kpis"], s["plan"], s["warnings"]
    print(f"{label}: version={s['dataVersion']} rows={rows} month={s['month']}")
    print(f"  expense={k['expense']} prior={k['priorComparable']} change_tenths={k['changePctTenths']} "
          f"avg_daily={k['averageDaily']} cashflow={k['netCashflow']} income={k['actualIncome']} card={k['cardNet']}")
    print(f"  budget={p['plannedBudget']} remaining={p['remainingBudget']} savings={p['confirmedSavings']} "
          f"gap={p['savingsGap']} surplus={p['accountingSurplus']}")
    print(f"  warnings: state={w['state']} subscriptions={w['subscriptionCount']} duplicate_pairs={w['duplicatePairs']} "
          f"increases={[(r['category'], r['deltaAgorot']) for r in w['topIncreases']]} top10={len(s['topExpenses'])}")


def main() -> None:
    manifest = json.loads((FIXTURES / "manifest.json").read_text(encoding="utf-8"))
    as_of = date.fromisoformat(manifest["asOf"])
    cov_range = tuple(date.fromisoformat(d) for d in manifest["coverage"])
    sources = {
        sid: Source(sid, SourceKind.CHECKING if fname.startswith("bank") else SourceKind.CARD, fname, "ILS")
        for sid, fname in manifest["sources"].items()
    }
    coverage = {sid: cov_range for sid in sources}
    files = {"bank.csv": sources["B1"], "card.xlsx": sources["C1"], manifest["deltaFile"]: sources["C1"]}
    month = f"{as_of.year:04d}-{as_of.month:02d}"

    DB_PATH.unlink(missing_ok=True)
    repo = SqliteRepository.file(DB_PATH)
    clock = lambda: datetime.now(UTC)  # noqa: E731
    repo.save_plan_version(PlanVersion(f"{cov_range[0].year:04d}-{cov_range[0].month:02d}",
                                       manifest["plannedIncomeAgorot"], manifest["savingsTargetAgorot"], False))

    def load(name: str) -> None:
        commit_import(build_preview(files[name], (FIXTURES / name).read_bytes(), name), repo, clock)

    def snap() -> dict:
        return build_snapshot(repo, as_of, month, sources=sources, coverage=coverage, demo=True)

    load("bank.csv")
    load("card.xlsx")
    v1 = snap()
    _summary("v1 (base files)", v1, len(repo.list_all()))

    load(manifest["deltaFile"])
    v2 = snap()
    _summary("v2 (after delta)", v2, len(repo.list_all()))

    load(manifest["deltaFile"])
    v2b = snap()
    same = v2b["dataVersion"] == v2["dataVersion"]
    print(f"re-import delta: version={v2b['dataVersion']} unchanged={same} rows={len(repo.list_all())}")

    EVIDENCE.mkdir(parents=True, exist_ok=True)
    for name, s in (("p1-snapshot-v1.json", v1), ("p1-snapshot-v2.json", v2)):
        Path(EVIDENCE / name).write_text(json.dumps(s, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print("wrote docs/evidence/p1-snapshot-v1.json and -v2.json")
    repo.close()


if __name__ == "__main__":
    main()
