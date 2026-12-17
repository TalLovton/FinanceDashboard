"""SQLite implementation of the repository protocols (stdlib sqlite3 only)."""
import sqlite3
import uuid
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import date, datetime
from pathlib import Path

from services.domain.models import Kind, Status
from services.domain.ports import HOUSEHOLD_ID, PlanVersion, ReviewItem, StoredTransaction

SCHEMA_VERSION = 2

_SCHEMA = """
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS transactions (
  id TEXT PRIMARY KEY, household_id TEXT NOT NULL, source_id TEXT NOT NULL, source_ref_hash TEXT NOT NULL,
  txn_date TEXT NOT NULL, kind TEXT NOT NULL, merchant_alias TEXT NOT NULL, merchant_norm TEXT NOT NULL,
  source_category TEXT, category TEXT NOT NULL, category_origin TEXT NOT NULL, amount_agorot INTEGER NOT NULL,
  currency TEXT NOT NULL, status TEXT NOT NULL, cycle TEXT, revision INTEGER NOT NULL, import_id TEXT,
  duplicate_candidate INTEGER NOT NULL DEFAULT 0,
  UNIQUE (household_id, source_id, source_ref_hash)
);
CREATE INDEX IF NOT EXISTS ix_tx_weak ON transactions (source_id, merchant_norm, txn_date, amount_agorot);
CREATE TABLE IF NOT EXISTS imports (
  id TEXT PRIMARY KEY, source_id TEXT NOT NULL, file_sha256 TEXT NOT NULL, imported_at TEXT NOT NULL,
  new_count INTEGER NOT NULL, updated_count INTEGER NOT NULL, unchanged_count INTEGER NOT NULL,
  rejected_count INTEGER NOT NULL, pending_review_count INTEGER NOT NULL,
  UNIQUE (source_id, file_sha256)
);
CREATE TABLE IF NOT EXISTS review_items (
  id TEXT PRIMARY KEY, import_id TEXT, source_id TEXT NOT NULL, row_number INTEGER NOT NULL, reason TEXT NOT NULL,
  merchant_norm TEXT NOT NULL, txn_date TEXT NOT NULL, amount_agorot INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS plan_versions (
  household_id TEXT NOT NULL, effective_month TEXT NOT NULL, planned_income_agorot INTEGER NOT NULL,
  savings_target_agorot INTEGER NOT NULL, allow_deficit INTEGER NOT NULL,
  PRIMARY KEY (household_id, effective_month)
);
CREATE TABLE IF NOT EXISTS merchant_rules (
  merchant_norm TEXT PRIMARY KEY, category TEXT NOT NULL, origin TEXT NOT NULL
);
"""

_COLS = ("id, source_id, source_ref_hash, txn_date, kind, merchant_alias, merchant_norm, source_category, category, "
         "category_origin, amount_agorot, currency, status, cycle, revision, import_id, duplicate_candidate")


def _to_txn(r: sqlite3.Row) -> StoredTransaction:
    return StoredTransaction(
        id=r["id"], source_id=r["source_id"], source_ref_hash=r["source_ref_hash"],
        txn_date=date.fromisoformat(r["txn_date"]), kind=Kind(r["kind"]), merchant_alias=r["merchant_alias"],
        merchant_norm=r["merchant_norm"], source_category=r["source_category"], category=r["category"],
        category_origin=r["category_origin"], amount_agorot=r["amount_agorot"], currency=r["currency"],
        status=Status(r["status"]), cycle=r["cycle"], revision=r["revision"], import_id=r["import_id"],
        duplicate_candidate=bool(r["duplicate_candidate"]),
    )


def _values(t: StoredTransaction) -> tuple:
    return (t.id, t.source_id, t.source_ref_hash, t.txn_date.isoformat(), t.kind.value, t.merchant_alias,
            t.merchant_norm, t.source_category, t.category, t.category_origin, t.amount_agorot, t.currency,
            t.status.value, t.cycle, t.revision, t.import_id, int(t.duplicate_candidate))


class SqliteRepository:
    def __init__(self, conn: sqlite3.Connection) -> None:
        self._conn = conn
        self._conn.row_factory = sqlite3.Row
        self._depth = 0
        self._conn.executescript(_SCHEMA)
        self._conn.execute("INSERT OR IGNORE INTO meta VALUES ('schema_version', ?)", (str(SCHEMA_VERSION),))
        self._conn.commit()
        row = self._conn.execute("SELECT value FROM meta WHERE key='schema_version'").fetchone()
        if int(row["value"]) == 1:  # v1 -> v2 only adds plan_versions, created above
            self._conn.execute("UPDATE meta SET value=? WHERE key='schema_version'", (str(SCHEMA_VERSION),))
            row = self._conn.execute("SELECT value FROM meta WHERE key='schema_version'").fetchone()
        if int(row["value"]) != SCHEMA_VERSION:
            raise RuntimeError("Unsupported ledger schema version")

    @classmethod
    def memory(cls) -> "SqliteRepository":
        return cls(sqlite3.connect(":memory:", isolation_level=None))

    @classmethod
    def file(cls, path: Path) -> "SqliteRepository":
        path.parent.mkdir(parents=True, exist_ok=True)
        return cls(sqlite3.connect(str(path), isolation_level=None))

    def close(self) -> None:
        self._conn.close()

    @contextmanager
    def atomic(self) -> Iterator[None]:
        if self._depth:  # nested: join the outer transaction
            yield
            return
        self._conn.execute("BEGIN")
        self._depth = 1
        try:
            yield
        except BaseException:
            self._conn.execute("ROLLBACK")
            raise
        else:
            self._conn.execute("COMMIT")
        finally:
            self._depth = 0

    # TransactionRepository
    def get_by_ref(self, source_id: str, ref_hash: str) -> StoredTransaction | None:
        r = self._conn.execute(
            f"SELECT {_COLS} FROM transactions WHERE household_id=? AND source_id=? AND source_ref_hash=?",
            (HOUSEHOLD_ID, source_id, ref_hash)).fetchone()
        return _to_txn(r) if r else None

    def get_by_id(self, txn_id: str) -> StoredTransaction | None:
        r = self._conn.execute(f"SELECT {_COLS} FROM transactions WHERE id=?", (txn_id,)).fetchone()
        return _to_txn(r) if r else None

    def insert(self, txn: StoredTransaction) -> None:
        self._conn.execute(f"INSERT INTO transactions ({_COLS}, household_id) VALUES ({','.join('?' * 18)})",
                           (*_values(txn), HOUSEHOLD_ID))

    def update(self, txn: StoredTransaction) -> None:
        self._conn.execute(
            "UPDATE transactions SET txn_date=?, kind=?, merchant_alias=?, merchant_norm=?, source_category=?, "
            "category=?, category_origin=?, amount_agorot=?, currency=?, status=?, cycle=?, revision=?, import_id=?, "
            "duplicate_candidate=? WHERE id=?",
            (txn.txn_date.isoformat(), txn.kind.value, txn.merchant_alias, txn.merchant_norm, txn.source_category,
             txn.category, txn.category_origin, txn.amount_agorot, txn.currency, txn.status.value, txn.cycle,
             txn.revision, txn.import_id, int(txn.duplicate_candidate), txn.id))

    def list_all(self) -> list[StoredTransaction]:
        return [_to_txn(r) for r in self._conn.execute(f"SELECT {_COLS} FROM transactions ORDER BY txn_date, id")]

    def list_by_source(self, source_id: str) -> list[StoredTransaction]:
        return [t for t in self.list_all() if t.source_id == source_id]

    def find_weak_candidates(self, source_id: str, merchant_norm: str, txn_date: date,
                             amount_agorot: int) -> list[StoredTransaction]:
        rows = self._conn.execute(
            f"SELECT {_COLS} FROM transactions WHERE source_id=? AND merchant_norm=? AND txn_date=? AND amount_agorot=?",
            (source_id, merchant_norm, txn_date.isoformat(), amount_agorot))
        return [_to_txn(r) for r in rows]

    def replace_duplicate_flags(self, ids: list[str]) -> None:
        self._conn.execute("UPDATE transactions SET duplicate_candidate=0 WHERE duplicate_candidate=1")
        self._conn.executemany("UPDATE transactions SET duplicate_candidate=1 WHERE id=?", [(i,) for i in ids])

    def set_category(self, txn_id: str, category: str, origin: str) -> None:
        self._conn.execute("UPDATE transactions SET category=?, category_origin=? WHERE id=?",
                           (category, origin, txn_id))

    # ImportRepository
    def has_file(self, source_id: str, sha256: str) -> bool:
        return self._conn.execute("SELECT 1 FROM imports WHERE source_id=? AND file_sha256=?",
                                  (source_id, sha256)).fetchone() is not None

    def list_import_ids(self) -> list[str]:
        return [r["id"] for r in self._conn.execute("SELECT id FROM imports ORDER BY rowid")]

    def record_import(self, source_id: str, sha256: str, imported_at: datetime, counts: dict[str, int]) -> str:
        import_id = str(uuid.uuid4())
        self._conn.execute(
            "INSERT INTO imports VALUES (?,?,?,?,?,?,?,?,?)",
            (import_id, source_id, sha256, imported_at.isoformat(), counts.get("new", 0), counts.get("updated", 0),
             counts.get("unchanged", 0), counts.get("rejected", 0), counts.get("pending_review", 0)))
        return import_id

    def add_review_item(self, item: ReviewItem) -> None:
        self._conn.execute("INSERT INTO review_items VALUES (?,?,?,?,?,?,?,?)",
                           (item.id, item.import_id, item.source_id, item.row_number, item.reason,
                            item.merchant_norm, item.txn_date.isoformat(), item.amount_agorot))

    def list_review_items(self) -> list[ReviewItem]:
        return [ReviewItem(r["id"], r["import_id"], r["source_id"], r["row_number"], r["reason"],
                           r["merchant_norm"], date.fromisoformat(r["txn_date"]), r["amount_agorot"])
                for r in self._conn.execute("SELECT * FROM review_items ORDER BY rowid")]

    # RuleRepository
    def get_rule(self, merchant_norm: str) -> str | None:
        r = self._conn.execute("SELECT category FROM merchant_rules WHERE merchant_norm=?", (merchant_norm,)).fetchone()
        return r["category"] if r else None

    def save_manual_rule(self, merchant_norm: str, category: str) -> None:
        self._conn.execute("INSERT INTO merchant_rules VALUES (?,?, 'manual') ON CONFLICT(merchant_norm) "
                           "DO UPDATE SET category=excluded.category, origin='manual'", (merchant_norm, category))

    # PlanRepository
    def save_plan_version(self, version: PlanVersion) -> None:
        self._conn.execute(
            "INSERT INTO plan_versions VALUES (?,?,?,?,?) ON CONFLICT(household_id, effective_month) DO UPDATE SET "
            "planned_income_agorot=excluded.planned_income_agorot, savings_target_agorot=excluded.savings_target_agorot, "
            "allow_deficit=excluded.allow_deficit",
            (HOUSEHOLD_ID, version.effective_month, version.planned_income_agorot, version.savings_target_agorot,
             int(version.allow_deficit)))

    def plan_for_month(self, month: str) -> PlanVersion | None:
        r = self._conn.execute(
            "SELECT * FROM plan_versions WHERE household_id=? AND effective_month<=? "
            "ORDER BY effective_month DESC LIMIT 1", (HOUSEHOLD_ID, month)).fetchone()
        if r is None:
            return None
        return PlanVersion(r["effective_month"], r["planned_income_agorot"], r["savings_target_agorot"],
                           bool(r["allow_deficit"]))
