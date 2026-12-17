"""Private object storage for uploaded files: a small port with a local-directory and an S3 implementation."""
from __future__ import annotations

from pathlib import Path
from typing import Any, Protocol


class ObjectStore(Protocol):
    def put(self, key: str, data: bytes) -> None: ...
    def get(self, key: str) -> bytes | None: ...
    def delete(self, key: str) -> None: ...


class LocalObjectStore:
    def __init__(self, root: Path) -> None:
        self._root = root

    def _path(self, key: str) -> Path:
        p = (self._root / key).resolve()
        if self._root.resolve() not in p.parents:
            raise ValueError("key escapes the store")
        return p

    def put(self, key: str, data: bytes) -> None:
        p = self._path(key)
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_bytes(data)

    def get(self, key: str) -> bytes | None:
        p = self._path(key)
        return p.read_bytes() if p.exists() else None

    def delete(self, key: str) -> None:
        self._path(key).unlink(missing_ok=True)


class S3ObjectStore:
    """Private bucket access with the Lambda's own role: no ACLs, server-side encryption requested on every write."""

    def __init__(self, client: Any, bucket: str) -> None:
        self._c = client
        self._bucket = bucket

    def put(self, key: str, data: bytes) -> None:
        self._c.put_object(Bucket=self._bucket, Key=key, Body=data, ServerSideEncryption="AES256")

    def get(self, key: str) -> bytes | None:
        try:
            return self._c.get_object(Bucket=self._bucket, Key=key)["Body"].read()
        except self._c.exceptions.NoSuchKey:
            return None

    def delete(self, key: str) -> None:
        self._c.delete_object(Bucket=self._bucket, Key=key)
