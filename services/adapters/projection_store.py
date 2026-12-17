"""Versioned dashboard projection on the single table (D6): pages first, then a conditional pointer swap.

Layout (docs/contracts/dynamodb-keys.md): pages `H#h#V#<version>#M#<month> / SUMMARY#<filter>`, manifest
`H#h#VERS / V#<version>`, pointer `H#h#VERS / CURRENT`. A reader only ever follows CURRENT -> manifest -> pages, and every
page must carry the manifest's `dataVersion`: a summary assembled from mixed versions is refused, never served.
"""
from __future__ import annotations

import json
from collections.abc import Mapping
from typing import Any

from services.adapters.dynamo_table import ConditionFailed, DynamoTable, Write
from services.domain.ports import HOUSEHOLD_ID

ALL = "all"  # the unfiltered page; other filters use the source id


class PointerConflict(RuntimeError):
    """CURRENT is not the version the publisher expected: someone else published first."""


class MixedVersionError(RuntimeError):
    """A page does not belong to the version the manifest names."""


class ProjectionStore:
    def __init__(self, client: Any, table_name: str, household: str = HOUSEHOLD_ID) -> None:
        self._t = DynamoTable(client, table_name, household)

    def _page_pk(self, version: str, month: str) -> str:
        return self._t.pk("V", version, "M", month)

    def current_version(self) -> str | None:
        item = self._t.get(self._t.pk("VERS"), "CURRENT")
        return item["ver"] if item else None

    def publish(self, version: str, pages: Mapping[tuple[str, str], dict], *, expected_current: str | None) -> bool:
        """Write all pages and the manifest, then swap CURRENT from `expected_current` to `version`.

        Returns False when CURRENT already is `version` (a repeated publish is a no-op). Raises PointerConflict when
        CURRENT is something else than `expected_current`; the pages stay unreferenced and harmless.
        """
        if not pages:
            raise ValueError("a projection needs at least one page")
        for (_, _), snap in pages.items():
            if snap.get("dataVersion") != version:
                raise MixedVersionError("page built from another data version")
        if self.current_version() == version:
            return False
        writes = [Write(self._page_pk(version, month), f"SUMMARY#{flt}",
                        {"dataVersion": version, "body": json.dumps(snap, sort_keys=True, separators=(",", ":"))})
                  for (month, flt), snap in pages.items()]
        manifest_keys = sorted(f"{m}|{f}" for m, f in pages)
        writes.append(Write(self._t.pk("VERS"), f"V#{version}",
                            {"dataVersion": version, "pageCount": len(pages), "pages": manifest_keys}, rank=2))
        self._t.write_all(writes, op_id=f"publish-{version}")  # pages and manifest first
        self._swap(version, expected_current)
        return True

    def _swap(self, version: str, expected: str | None) -> None:
        pk = self._t.pk("VERS")
        try:
            if expected is None:
                self._t.put(pk, "CURRENT", {"ver": version}, condition="attribute_not_exists(pk)")
            else:
                self._t.put(pk, "CURRENT", {"ver": version}, condition="ver = :expected", values={":expected": expected})
        except ConditionFailed as exc:
            raise PointerConflict("CURRENT changed since it was read") from exc

    def read(self, month: str, flt: str = ALL) -> dict | None:
        """The current page for (month, filter), or None when nothing is published or that page does not exist."""
        version = self.current_version()
        if version is None:
            return None
        manifest = self._t.get(self._t.pk("VERS"), f"V#{version}")
        if manifest is None:
            raise MixedVersionError("CURRENT points at a version without a manifest")
        if f"{month}|{flt}" not in manifest["pages"]:
            return None
        page = self._t.get(self._page_pk(version, month), f"SUMMARY#{flt}")
        if page is None or page["dataVersion"] != manifest["dataVersion"]:
            raise MixedVersionError("page missing or from another version")
        snap = json.loads(page["body"])
        if snap.get("dataVersion") != manifest["dataVersion"]:
            raise MixedVersionError("page body from another version")
        return snap
