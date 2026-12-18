"""Thin, typed access to the single DynamoDB table (D6). The only module that talks to the boto3 client.

Rules enforced here: Query only (no Scan, no table-wide read), `LastEvaluatedKey` pagination, strongly consistent
reads, integers only (floats are rejected by the serializer; `Decimal` never leaves this module), conditional writes.
"""
from __future__ import annotations

from collections.abc import Iterable, Iterator
from dataclasses import dataclass
from typing import Any

from boto3.dynamodb.types import TypeDeserializer, TypeSerializer

from services.domain.ports import HOUSEHOLD_ID

_SER = TypeSerializer()
_DES = TypeDeserializer()
TRANSACT_CHUNK = 25  # small batches; each chunk is retry-safe because writes are conditional on the operation id


class ConditionFailed(RuntimeError):
    """A conditional write lost: the item exists in a state the condition forbids."""


def create_table(client: Any, name: str) -> None:
    """Schema used by tests and mirrored by the CDK stack: pk/sk strings, on-demand, TTL on `expiresAt`."""
    client.create_table(
        TableName=name,
        AttributeDefinitions=[{"AttributeName": "pk", "AttributeType": "S"}, {"AttributeName": "sk", "AttributeType": "S"}],
        KeySchema=[{"AttributeName": "pk", "KeyType": "HASH"}, {"AttributeName": "sk", "KeyType": "RANGE"}],
        BillingMode="PAY_PER_REQUEST",
    )
    client.update_time_to_live(TableName=name, TimeToLiveSpecification={"Enabled": True, "AttributeName": "expiresAt"})


def _enc(item: dict) -> dict:
    return {k: _SER.serialize(v) for k, v in item.items()}


def _plain(v: Any) -> Any:
    if isinstance(v, bool):
        return v
    if hasattr(v, "as_tuple"):  # Decimal -> int, and never anything else
        i = int(v)
        if i != v:
            raise ValueError("non-integer number in the table")
        return i
    if isinstance(v, dict):
        return {k: _plain(x) for k, x in v.items()}
    if isinstance(v, (list, set)):
        return [_plain(x) for x in v]
    return v


def _dec(item: dict) -> dict:
    return {k: _plain(_DES.deserialize(v)) for k, v in item.items()}


@dataclass(frozen=True, slots=True)
class Write:
    pk: str
    sk: str
    item: dict | None  # None = delete
    op_id: str | None = None  # set: put only if absent or written by the same operation (retry-safe insert)
    rank: int = 1  # flush order: lower first (identity before data before markers)


class DynamoTable:
    def __init__(self, client: Any, name: str, household: str = HOUSEHOLD_ID) -> None:
        self._c = client
        self.name = name
        self.household = household

    def pk(self, *parts: str) -> str:
        return "#".join(["H", self.household, *parts])

    # reads -----------------------------------------------------------------------------------------------
    def get(self, pk: str, sk: str) -> dict | None:
        r = self._c.get_item(TableName=self.name, Key=_enc({"pk": pk, "sk": sk}), ConsistentRead=True)
        return _dec(r["Item"]) if "Item" in r else None

    def query(self, pk: str, *, prefix: str | None = None, lte: str | None = None, reverse: bool = False,
              limit: int | None = None) -> list[dict]:
        cond, vals = "#pk = :pk", {":pk": {"S": pk}}
        if prefix is not None:
            cond += " AND begins_with(#sk, :prefix)"
            vals[":prefix"] = {"S": prefix}
        if lte is not None:
            cond += " AND #sk <= :lte"
            vals[":lte"] = {"S": lte}
        out: list[dict] = []
        start: dict | None = None
        while True:
            names = {"#pk": "pk", **({"#sk": "sk"} if prefix is not None or lte is not None else {})}
            kw: dict[str, Any] = dict(TableName=self.name, KeyConditionExpression=cond,
                                      ExpressionAttributeNames=names,
                                      ExpressionAttributeValues=vals, ConsistentRead=True,
                                      ScanIndexForward=not reverse)
            if limit is not None:
                kw["Limit"] = limit - len(out)
            if start:
                kw["ExclusiveStartKey"] = start
            r = self._c.query(**kw)
            out.extend(_dec(i) for i in r.get("Items", []))
            start = r.get("LastEvaluatedKey")
            if not start or (limit is not None and len(out) >= limit):
                return out

    # writes ----------------------------------------------------------------------------------------------
    def put(self, pk: str, sk: str, item: dict, *, condition: str | None = None, values: dict | None = None) -> None:
        kw: dict[str, Any] = dict(TableName=self.name, Item=_enc({"pk": pk, "sk": sk, **item}))
        if condition:
            kw["ConditionExpression"] = condition
        if values:
            kw["ExpressionAttributeValues"] = _enc(values)
        try:
            self._c.put_item(**kw)
        except self._c.exceptions.ConditionalCheckFailedException as exc:
            raise ConditionFailed(condition or "") from exc

    def delete(self, pk: str, sk: str) -> None:
        self._c.delete_item(TableName=self.name, Key=_enc({"pk": pk, "sk": sk}))

    def write_all(self, writes: Iterable[Write], op_id: str) -> None:
        """Apply writes in rank order, in small transactional chunks. Puts that carry `op_id` are conditional, so a
        crashed run can be repeated with the same operation id and converges to the same items."""
        ordered = sorted(writes, key=lambda w: w.rank)
        for chunk in _chunks(ordered, TRANSACT_CHUNK):
            self._transact([self._op(w, op_id) for w in chunk])

    def _op(self, w: Write, op_id: str) -> dict:
        if w.item is None:
            return {"Delete": {"TableName": self.name, "Key": _enc({"pk": w.pk, "sk": w.sk})}}
        put: dict[str, Any] = {"TableName": self.name, "Item": _enc({"pk": w.pk, "sk": w.sk, **w.item, "opId": op_id})}
        if w.op_id is not None:
            put["ConditionExpression"] = "attribute_not_exists(pk) OR opId = :op"
            put["ExpressionAttributeValues"] = {":op": {"S": w.op_id}}
        return {"Put": put}

    def _transact(self, items: list[dict]) -> None:
        try:
            self._c.transact_write_items(TransactItems=items)
        except self._c.exceptions.TransactionCanceledException as exc:
            raise ConditionFailed("transaction cancelled") from exc


def _chunks(seq: list[Write], n: int) -> Iterator[list[Write]]:
    for i in range(0, len(seq), n):
        yield seq[i:i + n]
