"""DynamoDB implementation of the repository protocols (ports.py) on one table (D6). Key map: docs/contracts/dynamodb-keys.md.

`atomic()` buffers writes and applies them at the end in small conditional transactional chunks (a whole file never has
to fit one transaction). Reads inside `atomic()` see the buffered writes. An error before the flush writes nothing; a
crash during the flush is repaired by re-running the same operation id (the import pipeline derives ids from the file),
because inserts are conditional on "absent or written by this operation".
"""
from __future__ import annotations

import uuid
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import date, datetime
from typing import Any

from services.adapters.dynamo_table import ConditionFailed, DynamoTable, Write
from services.domain.models import Kind, Status
from services.domain.ports import HOUSEHOLD_ID, PlanVersion, ReviewItem, StoredTransaction

RepositoryConflict = ConditionFailed
_RANK_IDENTITY, _RANK_TXN, _RANK_INDEX, _RANK_MARKER, _RANK_DELETE = 0, 1, 2, 3, 9
_IMPORT_NS = uuid.UUID("6f1f0c58-8a53-4c0e-9d5b-3b9d8f0a7c11")


def _month(d: date) -> str:
    return d.isoformat()[:7]


def _txn_item(t: StoredTransaction) -> dict:
    item: dict[str, Any] = {
        "txnId": t.id, "sourceId": t.source_id, "sourceRefHash": t.source_ref_hash, "date": t.txn_date.isoformat(),
        "kind": t.kind.value, "merchantAlias": t.merchant_alias, "merchantNorm": t.merchant_norm,
        "category": t.category, "categoryOrigin": t.category_origin, "amountAgorot": t.amount_agorot,
        "currency": t.currency, "status": t.status.value, "revision": t.revision, "duplicateCandidate": t.duplicate_candidate,
    }
    for k, v in (("sourceCategory", t.source_category), ("cycle", t.cycle), ("importId", t.import_id)):
        if v is not None:  # absent attribute = None (no NULL type to handle)
            item[k] = v
    return item


def _to_txn(i: dict) -> StoredTransaction:
    return StoredTransaction(
        id=i["txnId"], source_id=i["sourceId"], source_ref_hash=i["sourceRefHash"],
        txn_date=date.fromisoformat(i["date"]), kind=Kind(i["kind"]), merchant_alias=i["merchantAlias"],
        merchant_norm=i["merchantNorm"], source_category=i.get("sourceCategory"), category=i["category"],
        category_origin=i["categoryOrigin"], amount_agorot=i["amountAgorot"], currency=i["currency"],
        status=Status(i["status"]), cycle=i.get("cycle"), revision=i["revision"], import_id=i.get("importId"),
        duplicate_candidate=bool(i["duplicateCandidate"]),
    )


class DynamoRepository:
    """Implements SnapshotRepository (transactions, imports, rules, plan)."""

    def __init__(self, client: Any, table_name: str, household: str = HOUSEHOLD_ID) -> None:
        self._t = DynamoTable(client, table_name, household)
        self._buf: dict[tuple[str, str], Write] = {}
        self._depth = 0
        self._op = ""

    # ---- keys ------------------------------------------------------------------------------------------------
    def _tx_key(self, t: StoredTransaction) -> tuple[str, str]:
        return self._t.pk("M", _month(t.txn_date)), f"TX#{t.txn_date.isoformat()}#{t.id}"

    def _fp_key(self, t: StoredTransaction) -> tuple[str, str]:
        return (self._t.pk("S", t.source_id),
                f"FP#{t.merchant_norm}#{t.txn_date.isoformat()}#{t.amount_agorot}#{t.id}")

    # ---- buffered IO -----------------------------------------------------------------------------------------
    @contextmanager
    def atomic(self, op_id: str | None = None) -> Iterator[None]:
        outer = self._depth == 0
        if outer:
            self._buf = {}
            self._op = op_id or str(uuid.uuid4())
        self._depth += 1
        try:
            yield
            if outer:
                self._flush()
        finally:
            self._depth -= 1
            if outer:
                self._buf = {}

    def _flush(self) -> None:
        self._t.write_all(self._buf.values(), self._op)

    def _queue(self, pk: str, sk: str, item: dict | None, *, unique: bool = False, rank: int = _RANK_INDEX) -> None:
        self._buf[(pk, sk)] = Write(pk, sk, item, self._op if unique else None, _RANK_DELETE if item is None else rank)

    def _get(self, pk: str, sk: str) -> dict | None:
        w = self._buf.get((pk, sk))
        if w is not None:
            return None if w.item is None else dict(w.item)
        return self._t.get(pk, sk)

    def _query(self, pk: str, *, prefix: str | None = None, lte: str | None = None, reverse: bool = False,
               limit: int | None = None) -> list[dict]:
        buffered = [w for (p, _), w in self._buf.items() if p == pk]
        rows = {i["sk"]: i for i in self._t.query(pk, prefix=prefix, lte=lte, reverse=reverse,
                                                  limit=None if buffered else limit)}
        for w in buffered:
            if (prefix is not None and not w.sk.startswith(prefix)) or (lte is not None and w.sk > lte):
                continue
            if w.item is None:
                rows.pop(w.sk, None)
            else:
                rows[w.sk] = {"pk": pk, "sk": w.sk, **w.item}
        ordered = [rows[k] for k in sorted(rows, reverse=reverse)]
        return ordered[:limit] if limit is not None else ordered

    # ---- TransactionRepository -------------------------------------------------------------------------------
    def get_by_id(self, txn_id: str) -> StoredTransaction | None:
        ptr = self._get(self._t.pk("ID"), f"T#{txn_id}")
        item = self._get(ptr["tpk"], ptr["tsk"]) if ptr else None  # a pointer to a missing item (crashed run) = absent
        return _to_txn(item) if item else None

    def get_by_ref(self, source_id: str, ref_hash: str) -> StoredTransaction | None:
        ident = self._get(self._t.pk("S", source_id), f"EXT#{ref_hash}")
        return self.get_by_id(ident["txnId"]) if ident else None

    def insert(self, txn: StoredTransaction) -> None:
        with self.atomic():
            ident = self._get(self._t.pk("S", txn.source_id), f"EXT#{txn.source_ref_hash}")
            if ident is not None:  # repeat of a crashed run: keep the id its identity item already points to
                txn = _with(txn, id=ident["txnId"])
            pk, sk = self._tx_key(txn)
            fpk, fsk = self._fp_key(txn)
            self._queue(self._t.pk("S", txn.source_id), f"EXT#{txn.source_ref_hash}", {"txnId": txn.id},
                        unique=True, rank=_RANK_IDENTITY)
            self._queue(pk, sk, _txn_item(txn), unique=True, rank=_RANK_TXN)
            self._queue(self._t.pk("ID"), f"T#{txn.id}", {"tpk": pk, "tsk": sk})
            self._queue(fpk, fsk, {"txnId": txn.id})
            self._queue(self._t.pk("MONTHS"), f"M#{_month(txn.txn_date)}", {})
            if txn.duplicate_candidate:
                self._queue(self._t.pk("DUP"), f"T#{txn.id}", {})

    def update(self, txn: StoredTransaction) -> None:
        with self.atomic():
            old = self.get_by_id(txn.id)
            if old is None:
                raise KeyError("unknown transaction")
            self._rewrite(old, txn)

    def _rewrite(self, old: StoredTransaction, new: StoredTransaction) -> None:
        old_pk, old_sk = self._tx_key(old)
        pk, sk = self._tx_key(new)
        if (old_pk, old_sk) != (pk, sk):
            self._queue(old_pk, old_sk, None)
            self._queue(self._t.pk("ID"), f"T#{new.id}", {"tpk": pk, "tsk": sk})
            self._queue(self._t.pk("MONTHS"), f"M#{_month(new.txn_date)}", {})
        if self._fp_key(old) != self._fp_key(new):
            self._queue(*self._fp_key(old), None)
            self._queue(*self._fp_key(new), {"txnId": new.id})
        self._queue(pk, sk, _txn_item(new), rank=_RANK_TXN)
        dup = (self._t.pk("DUP"), f"T#{new.id}")
        self._queue(*dup, {} if new.duplicate_candidate else None)

    def list_all(self) -> list[StoredTransaction]:
        months = sorted(i["sk"][2:] for i in self._query(self._t.pk("MONTHS"), prefix="M#"))
        return [_to_txn(i) for m in months for i in self._query(self._t.pk("M", m), prefix="TX#")]

    def list_by_source(self, source_id: str) -> list[StoredTransaction]:
        return [t for t in self.list_all() if t.source_id == source_id]

    def find_weak_candidates(self, source_id: str, merchant_norm: str, txn_date: date,
                             amount_agorot: int) -> list[StoredTransaction]:
        prefix = f"FP#{merchant_norm}#{txn_date.isoformat()}#{amount_agorot}#"
        found = (self.get_by_id(i["txnId"]) for i in self._query(self._t.pk("S", source_id), prefix=prefix))
        return [t for t in found if t and (t.merchant_norm, t.txn_date, t.amount_agorot) ==
                (merchant_norm, txn_date, amount_agorot)]

    def replace_duplicate_flags(self, ids: list[str]) -> None:
        with self.atomic():
            current = {i["sk"][2:] for i in self._query(self._t.pk("DUP"), prefix="T#")}
            for txn_id in current.symmetric_difference(ids):
                t = self.get_by_id(txn_id)
                if t is not None:
                    self._rewrite(t, _with(t, duplicate_candidate=txn_id in ids))
                else:  # a flag whose transaction is gone
                    self._queue(self._t.pk("DUP"), f"T#{txn_id}", None)

    def set_category(self, txn_id: str, category: str, origin: str) -> None:
        with self.atomic():
            t = self.get_by_id(txn_id)
            if t is not None:
                self._rewrite(t, _with(t, category=category, category_origin=origin))

    # ---- ImportRepository ------------------------------------------------------------------------------------
    def has_file(self, source_id: str, sha256: str) -> bool:
        return self._get(self._t.pk("S", source_id), f"FILE#{sha256}") is not None

    def record_import(self, source_id: str, sha256: str, imported_at: datetime, counts: dict[str, int]) -> str:
        import_id = str(uuid.uuid5(_IMPORT_NS, f"{self._t.household}|{source_id}|{sha256}"))  # same file -> same id
        with self.atomic():
            self._queue(self._t.pk("S", source_id), f"FILE#{sha256}", {"importId": import_id}, unique=True,
                        rank=_RANK_MARKER)
            self._queue(self._t.pk("IMPORTS"), f"IMP#{import_id}", {
                "importId": import_id, "sourceId": source_id, "sha256": sha256, "importedAt": imported_at.isoformat(),
                "new": counts.get("new", 0), "updated": counts.get("updated", 0), "unchanged": counts.get("unchanged", 0),
                "rejected": counts.get("rejected", 0), "pendingReview": counts.get("pending_review", 0),
            }, rank=_RANK_MARKER)
        return import_id

    def list_import_ids(self) -> list[str]:
        rows = self._query(self._t.pk("IMPORTS"), prefix="IMP#")
        return [r["importId"] for r in sorted(rows, key=lambda r: (r["importedAt"], r["importId"]))]

    def add_review_item(self, item: ReviewItem) -> None:
        with self.atomic():
            # keyed by import and row, so repeating a crashed import overwrites instead of duplicating
            self._queue(self._t.pk("REVIEW"), f"R#{item.import_id or '-'}#{item.row_number:08d}", {
                "reviewId": item.id, "sourceId": item.source_id, "rowNumber": item.row_number, "reason": item.reason,
                "merchantNorm": item.merchant_norm, "date": item.txn_date.isoformat(),
                "amountAgorot": item.amount_agorot, **({"importId": item.import_id} if item.import_id else {})})

    def list_review_items(self) -> list[ReviewItem]:
        return [ReviewItem(r["reviewId"], r.get("importId"), r["sourceId"], r["rowNumber"], r["reason"],
                           r["merchantNorm"], date.fromisoformat(r["date"]), r["amountAgorot"])
                for r in self._query(self._t.pk("REVIEW"), prefix="R#")]

    # ---- RuleRepository / PlanRepository ---------------------------------------------------------------------
    def get_rule(self, merchant_norm: str) -> str | None:
        r = self._get(self._t.pk("RULES"), f"MERCHANT#{merchant_norm}")
        return r["category"] if r else None

    def save_manual_rule(self, merchant_norm: str, category: str) -> None:
        with self.atomic():
            self._queue(self._t.pk("RULES"), f"MERCHANT#{merchant_norm}", {"category": category, "origin": "manual"})

    def save_plan_version(self, version: PlanVersion) -> None:
        with self.atomic():
            self._queue(self._t.pk("PLAN"), f"MONTH#{version.effective_month}", {
                "effectiveMonth": version.effective_month, "plannedIncomeAgorot": version.planned_income_agorot,
                "savingsTargetAgorot": version.savings_target_agorot, "allowDeficit": version.allow_deficit})

    def plan_for_month(self, month: str) -> PlanVersion | None:
        rows = self._query(self._t.pk("PLAN"), lte=f"MONTH#{month}", reverse=True, limit=1)
        if not rows:
            return None
        r = rows[0]
        return PlanVersion(r["effectiveMonth"], r["plannedIncomeAgorot"], r["savingsTargetAgorot"], bool(r["allowDeficit"]))


def _with(t: StoredTransaction, **changes: Any) -> StoredTransaction:
    from dataclasses import replace

    return replace(t, **changes)
