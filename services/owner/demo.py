"""Local demo wiring: settings and seed data built from the synthetic fixtures (no totals hardcoded)."""
import json
from datetime import UTC, date, datetime
from pathlib import Path

from services.domain.ledger import commit_import
from services.domain.models import Source, SourceKind
from services.domain.ports import PlanVersion, SnapshotRepository
from services.imports.preview import build_preview
from services.owner.auth import Verifier
from services.owner.settings import Settings

FIXTURES = Path(__file__).resolve().parents[2] / "fixtures"


def _manifest() -> dict:
    return json.loads((FIXTURES / "manifest.json").read_text(encoding="utf-8"))


def demo_settings(verifier: Verifier, *, staging_dir: Path | None = None, db_path: Path | None = None,
                  seed: bool = False) -> Settings:
    m = _manifest()
    as_of = date.fromisoformat(m["asOf"])
    cov = tuple(date.fromisoformat(d) for d in m["coverage"])
    sources = {sid: Source(sid, SourceKind.CHECKING if name.startswith("bank") else SourceKind.CARD, name, "ILS")
               for sid, name in m["sources"].items()}
    return Settings(sources=sources, coverage={sid: cov for sid in sources}, as_of=lambda: as_of, verifier=verifier,
                    db_path=db_path, staging_dir=staging_dir, seed=seed, demo=True,
                    clock=lambda: datetime.now(UTC))


def seed_demo(repo: SnapshotRepository, settings: Settings) -> None:
    """Import the base fixtures and set the planned income / savings target. delta.csv is left for the import flow."""
    m = _manifest()
    first = min(c[0] for c in settings.coverage.values())
    repo.save_plan_version(PlanVersion(f"{first.year:04d}-{first.month:02d}", m["plannedIncomeAgorot"],
                                       m["savingsTargetAgorot"], False))
    for sid, name in m["sources"].items():
        data = (FIXTURES / name).read_bytes()
        commit_import(build_preview(settings.sources[sid], data, name), repo, settings.clock)
