"""Sign-in through an OpenID provider (Neon Managed Better Auth; design section 3.3).

The API is an OAuth resource server: the web server sends the provider's access
token, and the API asks the provider whether it is still active (RFC 7662
introspection). Changes are always checked live; reads may reuse an answer for at
most 30 s and never past the token's expiry. Email and name come from the
provider's userinfo endpoint, only when an identity is linked.

Nothing here is specific to Neon: issuer, endpoints and client credentials are
configuration.
"""

import hashlib
import threading
from collections import OrderedDict
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any, Protocol

import httpx

READ_CACHE = timedelta(seconds=30)
CACHE_ENTRIES = 1000
TIMEOUT_SECONDS = 2.0


@dataclass(frozen=True)
class FederatedToken:
    issuer: str
    subject: str
    expires_at: datetime


@dataclass(frozen=True)
class FederatedProfile:
    email: str | None
    email_verified: bool
    name: str | None


class TokenRejected(Exception):
    """Inactive, expired, or not issued for this API and client: the caller is anonymous."""


class ProviderUnavailable(Exception):
    """The provider could not answer (timeout, error, rate limit): fail closed, 503."""


class TokenVerifier(Protocol):
    def verify(self, token: str, *, live: bool) -> FederatedToken: ...

    def profile(self, token: str) -> FederatedProfile: ...


@dataclass(frozen=True)
class ProviderConfig:
    issuer: str
    client_id: str
    client_secret: str
    resource: str

    @property
    def introspection_endpoint(self) -> str:
        return f"{self.issuer}/oauth2/introspect"

    @property
    def userinfo_endpoint(self) -> str:
        return f"{self.issuer}/oauth2/userinfo"


Post = Callable[..., httpx.Response]
Get = Callable[..., httpx.Response]


def _audience_includes(aud: Any, resource: str) -> bool:
    if isinstance(aud, str):
        return aud.rstrip("/") == resource
    if isinstance(aud, list):
        return any(isinstance(a, str) and a.rstrip("/") == resource for a in aud)
    return False


class IntrospectionVerifier:
    """RFC 7662 against the provider, with a small per-process read cache."""

    def __init__(
        self,
        config: ProviderConfig,
        *,
        clock: Callable[[], datetime],
        post: Post | None = None,
        get: Get | None = None,
    ) -> None:
        self._config = config
        self._clock = clock
        self._post = post or httpx.post
        self._get = get or httpx.get
        self._cache: OrderedDict[str, tuple[FederatedToken, datetime]] = OrderedDict()
        self._lock = threading.Lock()

    @staticmethod
    def _key(token: str) -> str:
        return hashlib.sha256(token.encode()).hexdigest()

    def verify(self, token: str, *, live: bool) -> FederatedToken:
        now = self._clock()
        key = self._key(token)
        if not live:
            with self._lock:
                hit = self._cache.get(key)
            if hit is not None:
                verified, at = hit
                if now - at < READ_CACHE and verified.expires_at > now:
                    return verified
        verified = self._introspect(token, now)
        with self._lock:
            self._cache[key] = (verified, now)
            self._cache.move_to_end(key)
            while len(self._cache) > CACHE_ENTRIES:
                self._cache.popitem(last=False)
        return verified

    def forget(self, token: str) -> None:
        with self._lock:
            self._cache.pop(self._key(token), None)

    def _introspect(self, token: str, now: datetime) -> FederatedToken:
        c = self._config
        try:
            response = self._post(
                c.introspection_endpoint,
                data={"token": token, "token_type_hint": "access_token"},
                auth=(c.client_id, c.client_secret),
                headers={"accept": "application/json"},
                timeout=TIMEOUT_SECONDS,
            )
        except httpx.HTTPError as error:
            raise ProviderUnavailable() from error
        if response.status_code == 429 or response.status_code >= 500:
            raise ProviderUnavailable()
        if response.status_code != 200:
            # A refused client or malformed request: nothing to trust.
            raise ProviderUnavailable()
        try:
            body = response.json()
        except ValueError as error:
            raise ProviderUnavailable() from error
        if not isinstance(body, dict) or body.get("active") is not True:
            self.forget(token)
            raise TokenRejected()
        subject = body.get("sub")
        exp = body.get("exp")
        issuer = body.get("iss", c.issuer)
        if (
            not isinstance(subject, str)
            or not subject
            or not isinstance(exp, int | float)
            or issuer != c.issuer
            or body.get("client_id") != c.client_id
            or not _audience_includes(body.get("aud"), c.resource)
        ):
            raise TokenRejected()
        expires_at = datetime.fromtimestamp(exp, UTC)
        if expires_at <= now:
            raise TokenRejected()
        return FederatedToken(issuer=c.issuer, subject=subject, expires_at=expires_at)

    def profile(self, token: str) -> FederatedProfile:
        try:
            response = self._get(
                self._config.userinfo_endpoint,
                headers={
                    "authorization": f"Bearer {token}",
                    "accept": "application/json",
                },
                timeout=TIMEOUT_SECONDS,
            )
        except httpx.HTTPError as error:
            raise ProviderUnavailable() from error
        if response.status_code in (401, 403):
            raise TokenRejected()
        if response.status_code != 200:
            raise ProviderUnavailable()
        try:
            body = response.json()
        except ValueError as error:
            raise ProviderUnavailable() from error
        email = body.get("email") if isinstance(body, dict) else None
        name = body.get("name") if isinstance(body, dict) else None
        verified = isinstance(body, dict) and body.get("email_verified") is True
        return FederatedProfile(
            email=email.strip() if isinstance(email, str) and email.strip() else None,
            email_verified=verified,
            name=name.strip()[:80] if isinstance(name, str) and name.strip() else None,
        )


def is_federated_token(secret: str) -> bool:
    """Our own session secrets are 43 URL-safe characters; anything else is a provider token."""
    return bool(secret) and not (
        len(secret) == 43 and all(ch.isalnum() or ch in "-_" for ch in secret)
    )
