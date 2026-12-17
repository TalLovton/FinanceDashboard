"""Auth seam. A verifier maps a bearer token to a subject; the household is derived from the subject server-side."""
import hmac
import os
from dataclasses import dataclass
from typing import Protocol

from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from services.domain.ports import HOUSEHOLD_ID
from services.owner.errors import ApiError

_bearer = HTTPBearer(auto_error=False, description="Owner access token")


@dataclass(frozen=True, slots=True)
class Owner:
    sub: str
    household_id: str


class Verifier(Protocol):
    def verify(self, token: str) -> str | None:
        """Return the subject for a valid token, else None."""
        ...


class FakeVerifier:
    """Local stand-in for the JWT authorizer: accepts a fixed set of tokens. Never used outside local mode."""

    def __init__(self, tokens: dict[str, str]) -> None:
        self._tokens = dict(tokens)

    @classmethod
    def from_env(cls) -> "FakeVerifier":
        token = os.environ.get("OWNER_DEV_TOKEN", "")
        return cls({token: "owner-dev"} if token else {})

    def verify(self, token: str) -> str | None:
        for known, sub in self._tokens.items():
            if hmac.compare_digest(known.encode(), token.encode()):
                return sub
        return None


def household_of(sub: str) -> str:
    """Single household in v1: every verified subject maps to it. Never taken from client input."""
    return HOUSEHOLD_ID


def current_owner_factory(verifier_of):
    """Build the `current_owner` dependency; `verifier_of(request)` returns the app's verifier."""
    from fastapi import Request

    def current_owner(request: Request,
                      creds: HTTPAuthorizationCredentials | None = Depends(_bearer)) -> Owner:
        sub = verifier_of(request).verify(creds.credentials) if creds and creds.scheme.lower() == "bearer" else None
        if sub is None:
            raise ApiError(401, "UNAUTHORIZED", "Missing or invalid access token.")
        return Owner(sub, household_of(sub))

    return current_owner
