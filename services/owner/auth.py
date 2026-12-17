"""Auth seam. A verifier maps a bearer token to a subject; the household is derived from the subject server-side."""
import hmac
import os
import time
from collections.abc import Callable, Mapping
from dataclasses import dataclass, field
from typing import Any, Protocol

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


class _DenyAll:
    """Cloud mode has no bearer-token path: identity comes only from the API Gateway authorizer claims."""

    def verify(self, token: str) -> str | None:
        return None


DENY_ALL = _DenyAll()


@dataclass(frozen=True, slots=True)
class ClaimsPolicy:
    """Re-check of the Cognito JWT claims that API Gateway's authorizer already validated (defence in depth).

    401: claims missing, wrong token type, wrong client, expired, wrong issuer, no subject.
    403: a valid token whose `sub` is not on the owner allowlist (config only, never from the client).
    """

    allowed_subs: frozenset[str]
    client_ids: frozenset[str]
    issuer: str | None = None
    clock: Callable[[], float] = field(default=time.time)

    def owner_from(self, claims: Mapping[str, Any] | None) -> "Owner":
        deny = ApiError(401, "UNAUTHORIZED", "Missing or invalid access token.")
        if not claims:
            raise deny
        if claims.get("token_use") != "access":
            raise deny
        if (claims.get("client_id") or claims.get("aud")) not in self.client_ids:
            raise deny
        try:
            exp = float(claims["exp"])
        except (KeyError, TypeError, ValueError):
            raise deny from None
        if exp <= self.clock():
            raise deny
        if self.issuer is not None and claims.get("iss") != self.issuer:
            raise deny
        sub = claims.get("sub")
        if not sub or not isinstance(sub, str):
            raise deny
        if sub not in self.allowed_subs:
            raise ApiError(403, "FORBIDDEN", "This account is not allowed.")
        return Owner(sub, household_of(sub))


def _jwt_claims(request: Any) -> Mapping[str, Any] | None:
    event = request.scope.get("aws.event") or {}
    return ((event.get("requestContext") or {}).get("authorizer") or {}).get("jwt", {}).get("claims")


def household_of(sub: str) -> str:
    """Single household in v1: every verified subject maps to it. Never taken from client input."""
    return HOUSEHOLD_ID


def current_owner_factory(verifier_of, claims_policy_of=lambda request: None):
    """Build the `current_owner` dependency. With a claims policy (Lambda) the identity comes from the authorizer
    claims and the Authorization header is ignored; otherwise `verifier_of(request)` checks the bearer token (local)."""
    from fastapi import Request

    def current_owner(request: Request,
                      creds: HTTPAuthorizationCredentials | None = Depends(_bearer)) -> Owner:
        policy = claims_policy_of(request)
        if policy is not None:
            return policy.owner_from(_jwt_claims(request))
        sub = verifier_of(request).verify(creds.credentials) if creds and creds.scheme.lower() == "bearer" else None
        if sub is None:
            raise ApiError(401, "UNAUTHORIZED", "Missing or invalid access token.")
        return Owner(sub, household_of(sub))

    return current_owner
