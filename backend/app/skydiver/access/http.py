"""FastAPI dependencies resolving the bearer session into an `Actor` (#146).

Usage in a beta router:

    access = AccessDependencies(service)
    @router.get("/things/{id}")
    def read(id: UUID, actor: Annotated[Actor, Depends(access.actor)]): ...

`actor` answers 401 without a valid session, `verified_actor` additionally 403
`email_unverified`, and `role(Role.REVIEWER)` 403 `forbidden`. The web server only
forwards the session; it never sends roles or owner IDs.
"""

from collections.abc import Callable
from typing import Annotated

from fastapi import Depends, Header, HTTPException, Request, status

from app.skydiver.access.policy import Actor, Role, actor_roles
from app.skydiver.identity.api import SignedInAt, signed_in_at_resolver
from app.skydiver.identity.service import (
    IdentityService,
    NotAuthenticated,
    ProviderUnavailableError,
)

# Requests that change nothing may reuse a provider token check for up to 30 s;
# everything else is checked live (design section 3.3).
_READ_METHODS = frozenset({"GET", "HEAD", "OPTIONS"})

NO_STORE = {"cache-control": "no-store"}


def bearer_secret(authorization: Annotated[str | None, Header()] = None) -> str:
    if authorization:
        scheme, _, value = authorization.partition(" ")
        if scheme.lower() == "bearer" and value.strip():
            return value.strip()
    return ""


def _denied(code: str, status_code: int) -> HTTPException:
    headers = dict(NO_STORE)
    if status_code == status.HTTP_401_UNAUTHORIZED:
        headers["www-authenticate"] = "Bearer"
    return HTTPException(status_code=status_code, detail=code, headers=headers)


class AccessDependencies:
    """Dependencies bound to one identity service (built at the composition root)."""

    def __init__(
        self,
        service: Callable[[], IdentityService],
        signed_in_at: SignedInAt | None = None,
    ) -> None:
        # Tests construct this without a proxy key; main.py passes the configured one.
        sign_in_time = signed_in_at or signed_in_at_resolver(None)
        self.signed_in_at = sign_in_time

        def actor(
            request: Request, secret: Annotated[str, Depends(bearer_secret)]
        ) -> Actor:
            try:
                viewer = service().current_viewer(
                    secret=secret,
                    live=request.method not in _READ_METHODS,
                    signed_in_at=sign_in_time(request),
                )
            except NotAuthenticated:
                raise _denied(
                    "not_authenticated", status.HTTP_401_UNAUTHORIZED
                ) from None
            except ProviderUnavailableError:
                # Fail closed and say so: never an anonymous answer (design 3.3).
                raise _denied(
                    "provider_unavailable", status.HTTP_503_SERVICE_UNAVAILABLE
                ) from None
            return Actor(
                account_id=viewer.account_id,
                person_id=viewer.person_id,
                email_verified=viewer.email_verified,
                roles=actor_roles(viewer.roles),
            )

        def optional_actor(
            request: Request,
            secret: Annotated[str, Depends(bearer_secret)],
        ) -> Actor | None:
            """For public reads that also serve signed-in viewers (blocks, follows).

            No or an expired session reads as anonymous, never as an error. A provider
            that cannot answer stays a 503: it must not turn into an anonymous read.
            """
            if not secret:
                return None
            try:
                return actor(request, secret)
            except HTTPException as error:
                if error.status_code == status.HTTP_401_UNAUTHORIZED:
                    return None
                raise

        def verified_actor(current: Annotated[Actor, Depends(actor)]) -> Actor:
            """For private writes: the account's email must be confirmed."""
            if not current.email_verified:
                raise _denied("email_unverified", status.HTTP_403_FORBIDDEN)
            return current

        self.actor = actor
        self.optional_actor = optional_actor
        self.verified_actor = verified_actor

    def role(self, role: Role) -> Callable[..., Actor]:
        actor = self.actor

        def require(current: Annotated[Actor, Depends(actor)]) -> Actor:
            if not current.has(role):
                raise _denied("forbidden", status.HTTP_403_FORBIDDEN)
            return current

        return require
