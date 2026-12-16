"""M1b demo: import the synthetic fixtures into a local SQLite ledger and print counts + reconciliation.

Run: uv run python -m services.demo.run_m1b   (writes .local/m1b-demo.sqlite, recreated each run)
No totals are hardcoded; everything is computed from the files.
"""
import io
import json
from datetime import UTC, datetime
from pathlib import Path

import openpyxl

from services.adapters.sqlite_repo import SqliteRepository
from services.domain.ledger import commit_import
from services.domain.models import Source, SourceKind
from services.domain.reconciliation import SettlementLink, reconcile
from services.imports.preview import build_preview

ROOT = Path(__file__).resolve().parents[2]
FIXTURES = ROOT / "fixtures"
DB_PATH = ROOT / ".local" / "m1b-demo.sqlite"


def _reversed(name: str, data: bytes) -> bytes:
    if name.endswith(".csv"):
        lines = data.decode("utf-8-sig").splitlines()
        return "\n".join([lines[0], *reversed(lines[1:])]).encode("utf-8")
    rows = list(openpyxl.load_workbook(io.BytesIO(data)).active.iter_rows(values_only=True))
    wb = openpyxl.Workbook()
    for r in [rows[0], *reversed(rows[1:])]:
        wb.active.append(list(r))
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def main() -> None:
    manifest = json.loads((FIXTURES / "manifest.json").read_text(encoding="utf-8"))
    sources = {
        sid: Source(sid, SourceKind.CHECKING if fname.startswith("bank") else SourceKind.CARD, fname, "ILS")
        for sid, fname in manifest["sources"].items()
    }
    files = {"bank.csv": sources["B1"], "card.xlsx": sources["C1"], manifest["deltaFile"]: sources["C1"]}
    DB_PATH.unlink(missing_ok=True)
    repo = SqliteRepository.file(DB_PATH)
    clock = lambda: datetime.now(UTC)  # noqa: E731
    links = (SettlementLink(sources["B1"].id, sources["C1"].id),)

    def run(label: str, name: str, *, reverse: bool = False) -> None:
        data = (FIXTURES / name).read_bytes()
        if reverse:
            data = _reversed(name, data)
        res = commit_import(build_preview(files[name], data, name), repo, clock)
        print(f"{label:<28} {name:<10} new={res.new} updated={res.updated} unchanged={res.unchanged} "
              f"rejected={res.rejected} review={res.pending_review} file_noop={res.skipped_duplicate_file} "
              f"-> total={len(repo.list_all())}")

    run("import", "bank.csv")
    run("import", "card.xlsx")
    run("import again", "bank.csv")
    run("import again", "card.xlsx")
    run("import reversed rows", "bank.csv", reverse=True)
    run("import reversed rows", "card.xlsx", reverse=True)
    run("delta", manifest["deltaFile"])
    run("delta again", manifest["deltaFile"])
    flagged = sum(t.duplicate_candidate for t in repo.list_all())
    print(f"duplicate candidates flagged: {flagged} rows (kept, never deleted)")
    print("reconciliation:")
    for r in reconcile(repo.list_all(), links):
        print(f"  {r.cycle}: {r.status:<20} settled={r.settled_agorot} net={r.cycle_net_agorot} gap={r.gap_agorot}"
              f"{' partial=' + ','.join(r.partial_months) if r.partial_months else ''}")
    repo.close()


if __name__ == "__main__":
    main()
