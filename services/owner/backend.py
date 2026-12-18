"""What the Owner API runs on: ledger repository, owner store and (cloud) the versioned projection."""
from __future__ import annotations

import sqlite3
from dataclasses import dataclass

from services.adapters.cloud_uploads import CloudUploads
from services.adapters.projection_store import ProjectionStore
from services.adapters.sqlite_repo import SqliteRepository
from services.domain.ports import SnapshotRepository
from services.owner.settings import Settings
from services.owner.store import OwnerStore, OwnerStorePort


@dataclass(frozen=True, slots=True)
class Backend:
    repo: SnapshotRepository
    store: OwnerStorePort
    projection: ProjectionStore | None = None  # set in the cloud: the dashboard is served from CURRENT
    uploads: CloudUploads | None = None  # set in the cloud: presigned upload to private S3 (UploadStrategy seam)


def sqlite_backend(settings: Settings) -> Backend:
    """Local mode (and tests): one SQLite connection holds the ledger and the owner store."""
    conn = sqlite3.connect(str(settings.db_path) if settings.db_path else ":memory:", isolation_level=None,
                           check_same_thread=False)
    repo = SqliteRepository(conn)
    store = OwnerStore(conn, settings.staging_dir)
    if settings.seed:
        from services.owner.demo import seed_demo

        seed_demo(repo, settings)
    return Backend(repo, store)
