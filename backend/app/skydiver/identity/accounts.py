"""The provider's account calls the API makes (design section 11, "account admin").

The Neon-specific half: Better Auth's email-code endpoints and session calls on the
provider's auth URL, and the Neon management API for deleting a user. The local test
identity provider (web/tests/support/identity-provider.ts) answers the same paths, so
this code runs unchanged in dev and e2e; contract tests against Neon itself are part of
the switch (plan, step B).

- `send_code`: Neon creates and emails a sign-in code; nothing is stored here.
- `check_code`: signs in with the code, which consumes it (a replay fails), and returns
  the provider user and the provider session that sign-in created. The caller compares
  the user with the token's subject and ends or uses that session.
"""

from collections.abc import Callable
from dataclasses import dataclass
from typing import Any
from urllib.parse import quote

import httpx

TIMEOUT_SECONDS = 5.0
SESSION_COOKIE_PREFIX = "__Secure-neon-auth."
# Better Auth's answers for a wrong, expired or exhausted code.
CODE_REFUSALS = {"INVALID_OTP", "OTP_EXPIRED", "TOO_MANY_ATTEMPTS", "INVALID_EMAIL"}


class AccountsUnavailable(Exception):
    """The provider could not answer (timeout, 5xx, 429, unexpected reply)."""


@dataclass(frozen=True)
class ProviderSession:
    """A provider session the API holds for the length of one request."""

    cookies: tuple[str, ...]
    token: str | None

    def headers(self) -> dict[str, str]:
        headers: dict[str, str] = {}
        if self.cookies:
            headers["cookie"] = "; ".join(self.cookies)
        if self.token:
            headers["authorization"] = f"Bearer {self.token}"
        return headers


@dataclass(frozen=True)
class CodeCheck:
    subject: str
    session: ProviderSession


@dataclass(frozen=True)
class AdminConfig:
    """Neon management API: deleting a user needs the project's API key."""

    base_url: str
    api_key: str
    project_id: str
    branch_id: str


Request = Callable[..., httpx.Response]


def _provider_cookies(response: httpx.Response) -> tuple[str, ...]:
    pairs = []
    for line in response.headers.get_list("set-cookie"):
        pair = line.split(";", 1)[0].strip()
        name, _, value = pair.partition("=")
        if name.startswith(SESSION_COOKIE_PREFIX) and value:
            pairs.append(pair)
    return tuple(pairs)


def _json(response: httpx.Response) -> dict[str, Any]:
    try:
        body = response.json()
    except ValueError:
        return {}
    return body if isinstance(body, dict) else {}


class ProviderAccounts:
    def __init__(
        self,
        *,
        issuer: str,
        origin: str,
        admin: AdminConfig | None,
        request: Request | None = None,
    ) -> None:
        self._issuer = issuer.rstrip("/")
        self._origin = origin
        self._admin = admin
        self._request = request or httpx.request

    @property
    def issuer(self) -> str:
        return self._issuer

    def _call(
        self,
        method: str,
        path: str,
        *,
        body: dict[str, Any] | None = None,
        session: ProviderSession | None = None,
    ) -> httpx.Response:
        headers = {"origin": self._origin, "accept": "application/json"}
        if session is not None:
            headers.update(session.headers())
        try:
            response = self._request(
                method,
                f"{self._issuer}{path}",
                json=body,
                headers=headers,
                timeout=TIMEOUT_SECONDS,
                follow_redirects=False,
            )
        except httpx.HTTPError as error:
            raise AccountsUnavailable() from error
        if response.status_code == 429 or response.status_code >= 500:
            raise AccountsUnavailable()
        return response

    def send_code(self, email: str) -> None:
        response = self._call(
            "POST",
            "/email-otp/send-verification-otp",
            body={"email": email, "type": "sign-in"},
        )
        if response.status_code >= 400:
            raise AccountsUnavailable()

    def check_code(self, email: str, code: str) -> CodeCheck | None:
        """The provider user and new session for a valid code; None for a refused code."""
        response = self._call(
            "POST", "/sign-in/email-otp", body={"email": email, "otp": code}
        )
        body = _json(response)
        if response.status_code >= 400:
            if body.get("code") in CODE_REFUSALS or response.status_code in (400, 401):
                return None
            raise AccountsUnavailable()
        user = body.get("user")
        subject = user.get("id") if isinstance(user, dict) else None
        token = body.get("token")
        if not isinstance(subject, str) or not subject:
            raise AccountsUnavailable()
        return CodeCheck(
            subject=subject,
            session=ProviderSession(
                cookies=_provider_cookies(response),
                token=token if isinstance(token, str) and token else None,
            ),
        )

    def revoke_all_sessions(self, session: ProviderSession) -> None:
        """Ends every provider session of the session's user, this one included."""
        response = self._call("POST", "/revoke-sessions", body={}, session=session)
        if response.status_code >= 400:
            raise AccountsUnavailable()

    def end_session(self, session: ProviderSession) -> None:
        response = self._call("POST", "/sign-out", body={}, session=session)
        if response.status_code >= 400:
            raise AccountsUnavailable()

    def delete_user(self, subject: str) -> None:
        """Deletes the provider user (management API); an unknown user counts as done."""
        admin = self._admin
        if admin is None:
            raise AccountsUnavailable()
        url = (
            f"{admin.base_url.rstrip('/')}/projects/{quote(admin.project_id, safe='')}"
            f"/branches/{quote(admin.branch_id, safe='')}"
            f"/auth/users/{quote(subject, safe='')}"
        )
        try:
            response = self._request(
                "DELETE",
                url,
                headers={
                    "authorization": f"Bearer {admin.api_key}",
                    "accept": "application/json",
                },
                timeout=TIMEOUT_SECONDS,
                follow_redirects=False,
            )
        except httpx.HTTPError as error:
            raise AccountsUnavailable() from error
        if response.status_code == 404 or response.status_code < 300:
            return
        raise AccountsUnavailable()
