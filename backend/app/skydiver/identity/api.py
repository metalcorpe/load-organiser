"""HTTP adapter for identity (/api/skydiver/v1/auth). Called only by the SvelteKit server.

The browser never talks to this API: the session secret arrives as a bearer
credential from the web server, and ambient cookies are ignored.
"""

import hmac
import ipaddress
from collections.abc import Callable
from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Header, Request, Response, status
from fastapi.responses import JSONResponse
from pydantic import BaseModel, EmailStr, Field

from app.skydiver.identity.policy import parse_signed_in_at
from app.skydiver.identity.service import (
    CodeRejected,
    ConfirmationFailed,
    IdentityDeleted,
    IdentityError,
    IdentityService,
    InvalidCredentials,
    InvalidToken,
    MailUnavailable,
    NotAuthenticated,
    NotLinked,
    PasswordRejected,
    ProviderEmailUnverified,
    ProviderUnavailableError,
    RegistrationBusy,
    RegistrationClosed,
    Throttled,
    Viewer,
)

PREFIX = "/api/skydiver/v1/auth"
CLIENT_IP_HEADER = "x-organiser-client-ip"
PROXY_KEY_HEADER = "x-organiser-proxy-key"
# When a provider sign-in happened (the ID token's auth_time, Unix seconds). The web
# server sets it from its sealed session cookie on every call with a provider token.
SIGNED_IN_AT_HEADER = "x-organiser-signed-in-at"

# Bounds on input size: hashing work is only spent on bounded strings.
Password = Annotated[str, Field(min_length=1, max_length=1024)]
Token = Annotated[str, Field(min_length=1, max_length=128)]
Code = Annotated[str, Field(min_length=1, max_length=16)]
LoginEmail = Annotated[str, Field(min_length=3, max_length=254)]


class RegisterIn(BaseModel):
    email: EmailStr = Field(max_length=254)
    password: Password
    display_name: str | None = Field(default=None, max_length=80)


class LoginIn(BaseModel):
    email: LoginEmail
    password: Password


class TokenIn(BaseModel):
    token: Token


class ResetRequestIn(BaseModel):
    email: LoginEmail


class ResetConfirmIn(BaseModel):
    token: Token
    new_password: Password


class PasswordChangeIn(BaseModel):
    current_password: Password
    new_password: Password


class ConfirmIn(BaseModel):
    """A fresh confirmation: `code` (emailed) for provider sign-ins, `password` for
    the legacy sessions until passwords go."""

    password: Password | None = None
    code: Code | None = None


class ViewerOut(BaseModel):
    account_id: UUID
    person_id: UUID
    email: str
    display_name: str | None
    email_verified: bool
    session_expires_at: datetime
    roles: list[str] = Field(
        description="The viewer's own server-granted beta roles, e.g. `reviewer`."
    )


class SessionOut(BaseModel):
    session_secret: str = Field(description="Opaque; store only in an HttpOnly cookie.")
    viewer: ViewerOut


class Accepted(BaseModel):
    status: Literal["accepted"] = "accepted"


class Problem(BaseModel):
    detail: str


_STATUS: dict[type[IdentityError], int] = {
    NotAuthenticated: status.HTTP_401_UNAUTHORIZED,
    NotLinked: status.HTTP_401_UNAUTHORIZED,
    IdentityDeleted: status.HTTP_401_UNAUTHORIZED,
    ProviderUnavailableError: status.HTTP_503_SERVICE_UNAVAILABLE,
    ProviderEmailUnverified: status.HTTP_403_FORBIDDEN,
    InvalidCredentials: status.HTTP_401_UNAUTHORIZED,
    ConfirmationFailed: status.HTTP_422_UNPROCESSABLE_CONTENT,
    CodeRejected: status.HTTP_422_UNPROCESSABLE_CONTENT,
    PasswordRejected: status.HTTP_422_UNPROCESSABLE_CONTENT,
    RegistrationClosed: status.HTTP_403_FORBIDDEN,
    RegistrationBusy: status.HTTP_503_SERVICE_UNAVAILABLE,
    InvalidToken: status.HTTP_400_BAD_REQUEST,
    Throttled: status.HTTP_429_TOO_MANY_REQUESTS,
    MailUnavailable: status.HTTP_503_SERVICE_UNAVAILABLE,
}

_ERRORS = {code: {"model": Problem} for code in (400, 401, 403, 422, 429, 503)}

NO_STORE = {"cache-control": "no-store"}


def _problem(error: IdentityError) -> JSONResponse:
    headers = dict(NO_STORE)
    if isinstance(error, Throttled):
        headers["retry-after"] = str(error.retry_after_seconds)
    if isinstance(error, NotAuthenticated):
        headers["www-authenticate"] = "Bearer"
    return JSONResponse(
        {"detail": error.code},
        status_code=_STATUS.get(type(error), status.HTTP_400_BAD_REQUEST),
        headers=headers,
    )


def _viewer(viewer: Viewer) -> ViewerOut:
    return ViewerOut(
        account_id=viewer.account_id,
        person_id=viewer.person_id,
        email=viewer.email,
        display_name=viewer.display_name,
        email_verified=viewer.email_verified,
        session_expires_at=viewer.session_expires_at,
        roles=sorted(viewer.roles),
    )


def _bearer(authorization: Annotated[str | None, Header()] = None) -> str:
    if authorization:
        scheme, _, value = authorization.partition(" ")
        if scheme.lower() == "bearer" and value.strip():
            return value.strip()
    return ""


SignedInAt = Callable[[Request], int | None]


def signed_in_at_resolver(proxy_key: str | None) -> SignedInAt:
    """When the caller's provider sign-in happened, as the web server says.

    With a proxy key configured (always outside local) the header counts only
    alongside that key, as the forwarded client address does: a token sent to the
    API by anyone else gets no sign-in time, so it is refused.
    """

    def resolve(request: Request) -> int | None:
        if proxy_key:
            supplied = request.headers.get(PROXY_KEY_HEADER, "")
            if not (supplied and hmac.compare_digest(supplied, proxy_key)):
                return None
        return parse_signed_in_at(request.headers.get(SIGNED_IN_AT_HEADER))

    return resolve


def client_ip_resolver(proxy_key: str | None) -> Callable[[Request], str]:
    """Trust the forwarded client IP only from the web server holding `proxy_key`."""

    def resolve(request: Request) -> str:
        if proxy_key:
            supplied = request.headers.get(PROXY_KEY_HEADER, "")
            forwarded = request.headers.get(CLIENT_IP_HEADER, "")
            if supplied and hmac.compare_digest(supplied, proxy_key):
                try:
                    return str(ipaddress.ip_address(forwarded))
                except ValueError:
                    pass
        return request.client.host if request.client else "unknown"

    return resolve


def create_router(
    *,
    service: Callable[[], IdentityService],
    client_ip: Callable[[Request], str],
    signed_in_at: SignedInAt | None = None,
) -> APIRouter:
    sign_in_time = signed_in_at or signed_in_at_resolver(None)
    router = APIRouter(prefix=PREFIX, tags=["skydiver-identity"], responses=_ERRORS)  # type: ignore[arg-type]

    def no_store(response: Response) -> None:
        response.headers["cache-control"] = "no-store"

    Bearer = Annotated[str, Depends(_bearer)]
    deps = [Depends(no_store)]

    @router.post(
        "/registrations",
        operation_id="register",
        status_code=status.HTTP_202_ACCEPTED,
        response_model=Accepted,
        dependencies=deps,
    )
    def register(body: RegisterIn, request: Request) -> Accepted | JSONResponse:
        try:
            service().register(
                email=str(body.email),
                password=body.password,
                display_name=body.display_name,
                client_ip=client_ip(request),
            )
        except IdentityError as error:
            return _problem(error)
        return Accepted()

    @router.post(
        "/sessions",
        operation_id="createSession",
        status_code=status.HTTP_201_CREATED,
        response_model=SessionOut,
        dependencies=deps,
    )
    def create_session(body: LoginIn, request: Request) -> SessionOut | JSONResponse:
        try:
            created = service().login(
                email=body.email, password=body.password, client_ip=client_ip(request)
            )
        except IdentityError as error:
            return _problem(error)
        return SessionOut(session_secret=created.secret, viewer=_viewer(created.viewer))

    @router.get(
        "/session",
        operation_id="getSession",
        response_model=ViewerOut,
        dependencies=deps,
    )
    def get_session(secret: Bearer, request: Request) -> ViewerOut | JSONResponse:
        try:
            return _viewer(
                service().current_viewer(
                    secret=secret, live=False, signed_in_at=sign_in_time(request)
                )
            )
        except IdentityError as error:
            return _problem(error)

    @router.post(
        "/provider-session",
        operation_id="linkProviderSession",
        response_model=ViewerOut,
        dependencies=deps,
    )
    def link_provider_session(
        secret: Bearer, request: Request
    ) -> ViewerOut | JSONResponse:
        """After sign-in through the provider: the viewer for its access token.

        Links the provider identity to the account with its verified email, or
        creates an account while registration is open (design section 4).
        """
        try:
            return _viewer(
                service().link_identity(
                    token=secret,
                    client_ip=client_ip(request),
                    signed_in_at=sign_in_time(request),
                )
            )
        except IdentityError as error:
            return _problem(error)

    @router.delete(
        "/session",
        operation_id="deleteSession",
        status_code=status.HTTP_204_NO_CONTENT,
        dependencies=deps,
    )
    def delete_session(secret: Bearer) -> Response:
        if secret:
            service().logout(secret=secret)
        return Response(status_code=status.HTTP_204_NO_CONTENT, headers=NO_STORE)

    @router.post(
        "/sessions/revoke-all",
        operation_id="revokeAllSessions",
        status_code=status.HTTP_204_NO_CONTENT,
        dependencies=deps,
    )
    def revoke_all(body: ConfirmIn, secret: Bearer, request: Request) -> Response:
        """Sign out everywhere; provider sign-ins confirm with a fresh emailed code."""
        try:
            service().revoke_all(
                secret=secret,
                password=body.password,
                code=body.code,
                client_ip=client_ip(request),
                signed_in_at=sign_in_time(request),
            )
        except IdentityError as error:
            return _problem(error)
        return Response(status_code=status.HTTP_204_NO_CONTENT, headers=NO_STORE)

    @router.post(
        "/account/deletion",
        operation_id="deleteAccount",
        status_code=status.HTTP_204_NO_CONTENT,
        dependencies=deps,
    )
    def delete_account(body: ConfirmIn, secret: Bearer, request: Request) -> Response:
        """Delete the caller's account and owned records now; needs a fresh
        confirmation (emailed code, or the password for legacy sessions)."""
        try:
            service().delete_account(
                secret=secret,
                password=body.password,
                code=body.code,
                client_ip=client_ip(request),
                signed_in_at=sign_in_time(request),
            )
        except IdentityError as error:
            return _problem(error)
        return Response(status_code=status.HTTP_204_NO_CONTENT, headers=NO_STORE)

    @router.post(
        "/confirmation-code",
        operation_id="sendConfirmationCode",
        status_code=status.HTTP_202_ACCEPTED,
        response_model=Accepted,
        dependencies=deps,
    )
    def send_confirmation_code(
        secret: Bearer, request: Request
    ) -> Accepted | JSONResponse:
        """Email a fresh code to the caller's own linked address (provider sign-ins).

        The same answer whether or not the address is over its hourly limit.
        """
        try:
            service().send_confirmation_code(
                secret=secret,
                client_ip=client_ip(request),
                signed_in_at=sign_in_time(request),
            )
        except IdentityError as error:
            return _problem(error)
        return Accepted()

    @router.post(
        "/password",
        operation_id="changePassword",
        status_code=status.HTTP_204_NO_CONTENT,
        dependencies=deps,
    )
    def change_password(
        body: PasswordChangeIn, secret: Bearer, request: Request
    ) -> Response:
        try:
            service().change_password(
                secret=secret,
                current_password=body.current_password,
                new_password=body.new_password,
                client_ip=client_ip(request),
            )
        except IdentityError as error:
            return _problem(error)
        return Response(status_code=status.HTTP_204_NO_CONTENT, headers=NO_STORE)

    @router.post(
        "/email-verification",
        operation_id="resendVerification",
        status_code=status.HTTP_202_ACCEPTED,
        response_model=Accepted,
        dependencies=deps,
    )
    def resend_verification(secret: Bearer) -> Accepted | JSONResponse:
        try:
            service().resend_verification(secret=secret)
        except IdentityError as error:
            return _problem(error)
        return Accepted()

    @router.post(
        "/email-verification/confirm",
        operation_id="confirmEmail",
        status_code=status.HTTP_204_NO_CONTENT,
        dependencies=deps,
    )
    def confirm_email(body: TokenIn) -> Response:
        try:
            service().confirm_email(token=body.token)
        except IdentityError as error:
            return _problem(error)
        return Response(status_code=status.HTTP_204_NO_CONTENT, headers=NO_STORE)

    @router.post(
        "/password-reset",
        operation_id="requestPasswordReset",
        status_code=status.HTTP_202_ACCEPTED,
        response_model=Accepted,
        dependencies=deps,
    )
    def request_reset(
        body: ResetRequestIn, request: Request
    ) -> Accepted | JSONResponse:
        try:
            service().request_password_reset(
                email=body.email, client_ip=client_ip(request)
            )
        except IdentityError as error:
            return _problem(error)
        return Accepted()

    @router.post(
        "/password-reset/confirm",
        operation_id="resetPassword",
        status_code=status.HTTP_204_NO_CONTENT,
        dependencies=deps,
    )
    def reset_password(body: ResetConfirmIn, request: Request) -> Response:
        try:
            service().reset_password(
                token=body.token,
                new_password=body.new_password,
                client_ip=client_ip(request),
            )
        except IdentityError as error:
            return _problem(error)
        return Response(status_code=status.HTTP_204_NO_CONTENT, headers=NO_STORE)

    return router
