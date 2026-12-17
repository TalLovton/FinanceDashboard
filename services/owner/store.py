"""Owner-side persistence on the same SQLite connection: idempotency keys, staged uploads, jobs."""
import json
import sqlite3
import tempfile
import uuid
from datetime import datetime
from pathlib import Path

_SCHEMA = """
CREATE TABLE IF NOT EXISTS idempotency (
  key TEXT PRIMARY KEY, request_hash TEXT NOT NULL, status INTEGER NOT NULL, response TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS staged_imports (
  id TEXT PRIMARY KEY, source_id TEXT NOT NULL, ext TEXT NOT NULL, size INTEGER NOT NULL, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS jobs (
  id TEXT PRIMARY KEY, status TEXT NOT NULL, stage TEXT NOT NULL, data_version TEXT, counts TEXT,
  error_code TEXT, created_at TEXT NOT NULL
);
"""


class OwnerStore:
    def __init__(self, conn: sqlite3.Connection, staging_dir: Path | None) -> None:
        self._conn = conn
        self._conn.row_factory = sqlite3.Row
        self._conn.executescript(_SCHEMA)
        self._staging = staging_dir

    # idempotency
    def get_idempotent(self, key: str, now: int) -> sqlite3.Row | None:
        self._conn.execute("DELETE FROM idempotency WHERE expires_at < ?", (now,))
        return self._conn.execute("SELECT * FROM idempotency WHERE key=?", (key,)).fetchone()

    def put_idempotent(self, key: str, request_hash: str, status: int, response: dict, expires_at: int) -> None:
        self._conn.execute("INSERT OR REPLACE INTO idempotency VALUES (?,?,?,?,?)",
                           (key, request_hash, status, json.dumps(response), expires_at))

    # staged uploads (local stand-in for private S3; bytes are deleted after commit)
    def _dir(self) -> Path:
        if self._staging is None:
            self._staging = Path(tempfile.mkdtemp(prefix="owner-staging-"))
        self._staging.mkdir(parents=True, exist_ok=True)
        return self._staging

    def stage(self, source_id: str, ext: str, data: bytes, now: datetime) -> str:
        import_id = str(uuid.uuid4())
        (self._dir() / f"{import_id}.bin").write_bytes(data)
        self._conn.execute("INSERT INTO staged_imports VALUES (?,?,?,?,?)",
                           (import_id, source_id, ext, len(data), now.isoformat()))
        return import_id

    def staged(self, import_id: str) -> tuple[str, str, bytes] | None:
        row = self._conn.execute("SELECT * FROM staged_imports WHERE id=?", (import_id,)).fetchone()
        path = self._dir() / f"{import_id}.bin"
        if row is None or not path.exists():
            return None
        return row["source_id"], row["ext"], path.read_bytes()

    def discard(self, import_id: str) -> None:
        (self._dir() / f"{import_id}.bin").unlink(missing_ok=True)

    # jobs
    def create_job(self, now: datetime) -> str:
        job_id = str(uuid.uuid4())
        self._conn.execute("INSERT INTO jobs VALUES (?,?,?,?,?,?,?)",
                           (job_id, "running", "commit", None, None, None, now.isoformat()))
        return job_id

    def finish_job(self, job_id: str, status: str, data_version: str | None, counts: dict | None,
                   error_code: str | None = None) -> None:
        self._conn.execute("UPDATE jobs SET status=?, stage='done', data_version=?, counts=?, error_code=? WHERE id=?",
                           (status, data_version, json.dumps(counts) if counts is not None else None, error_code,
                            job_id))

    def get_job(self, job_id: str) -> sqlite3.Row | None:
        return self._conn.execute("SELECT * FROM jobs WHERE id=?", (job_id,)).fetchone()
