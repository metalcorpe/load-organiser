"""Sign-in through a provider (design sections 3.3, 4 and 8) against the real PostgreSQL store.

The provider is a fake `TokenVerifier`; router, service and SQL store are production code.
"""

import random
import uuid
from collections.abc import Iterator
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta

import pytest
from fastapi import FastAPI, Request
from fastapi.testclient import TestClient
from sqlalchemy import delete, func, select
from sqlmodel import Session, col

from app.core.db import engine
from app.models import User
from app.skydiver.adapters import AppPasswordHasher
from app.skydiver.identity.api import PREFIX, SIGNED_IN_AT_HEADER, create_router
from app.skydiver.identity.federation import (
    FederatedProfile,
    FederatedToken,
    ProviderUnavailable,
    TokenRejected,
)
from app.skydiver.identity.service import IdentityConfig, IdentityService
from app.skydiver.identity.store import sql_store_factory
from app.skydiver.identity.tables import SkydiverIdentityLink

ISSUER = "https://auth.example.test/neondb/auth"


@dataclass
class Identity:
    subject: str
    email: str | None
    email_verified: bool = True
    name: str | None = "Test Jumper"
    active: bool = True


@dataclass
class FakeProvider:
    tokens: dict[str, Identity] = field(default_factory=dict)
    down: bool = False

    def issue(self, identity: Identity) -> str:
        token = f"eyJ.{uuid.uuid4().hex}.sig"
        self.tokens[token] = identity
        return token

    def verify(self, token: str, *, live: bool) -> FederatedToken:  # noqa: ARG002
        if self.down:
            raise ProviderUnavailable()
        identity = self.tokens.get(token)
        if identity is None or not identity.active:
            raise TokenRejected()
        return FederatedToken(
            issuer=ISSUER,
            subject=identity.subject,
            expires_at=datetime.now(UTC) + timedelta(hours=1),
        )

    def profile(self, token: str) -> FederatedProfile:
        identity = self.tokens[token]
        return FederatedProfile(
            email=identity.email,
            email_verified=identity.email_verified,
            name=identity.name,
        )


@dataclass
class Harness:
    client: TestClient
    provider: FakeProvider
    config: dict[str, object]

    def link(self, token: str) -> tuple[int, dict[str, object]]:
        response = self.client.post(
            f"{PREFIX}/provider-session",
            headers=_provider_headers(token),
        )
        return response.status_code, response.json()

    def session(self, token: str) -> tuple[int, dict[str, object]]:
        response = self.client.get(
            f"{PREFIX}/session",
            headers=_provider_headers(token),
        )
        return response.status_code, response.json()


def _provider_headers(token: str) -> dict[str, str]:
    """As the web server sends them: the token and when that sign-in happened."""
    return {
        "authorization": f"Bearer {token}",
        "x-test-ip": _ip(),
        SIGNED_IN_AT_HEADER: str(int(datetime.now(UTC).timestamp())),
    }


def _ip() -> str:
    return (
        f"10.{random.randint(0, 255)}.{random.randint(0, 255)}.{random.randint(1, 254)}"
    )


@pytest.fixture
def harness() -> Iterator[Harness]:
    provider = FakeProvider()
    config: dict[str, object] = {"registration_open": True, "max_accounts": 10_000}

    def service() -> IdentityService:
        return IdentityService(
            stores=sql_store_factory(engine),
            hasher=AppPasswordHasher(),
            mailer=None,
            clock=lambda: datetime.now(UTC),
            config=IdentityConfig(
                web_origin="https://web.example",
                registration_open=bool(config["registration_open"]),
                max_accounts=int(str(config["max_accounts"])),
            ),
            federation=provider,
        )

    def test_ip(request: Request) -> str:
        return request.headers["x-test-ip"]

    app = FastAPI()
    app.include_router(create_router(service=service, client_ip=test_ip))
    with TestClient(app) as client:
        yield Harness(client, provider, config)


def _address() -> str:
    return f"jumper-{uuid.uuid4().hex[:12]}@example.com"


def _subject() -> str:
    return str(uuid.uuid4())


def _existing_account(address: str) -> uuid.UUID:
    with Session(engine) as session:
        user = User(email=address, hashed_password="!legacy", full_name="Old Name")
        session.add(user)
        session.commit()
        return user.id


def _links(subject: str) -> list[SkydiverIdentityLink]:
    with Session(engine) as session:
        return list(
            session.execute(
                select(SkydiverIdentityLink).where(
                    col(SkydiverIdentityLink.subject) == subject
                )
            ).scalars()
        )


def test_an_existing_account_links_by_its_verified_email(harness: Harness) -> None:
    address = _address()
    account_id = _existing_account(address)
    token = harness.provider.issue(Identity(_subject(), address.upper()))

    status, viewer = harness.link(token)
    assert status == 200, viewer
    assert viewer["account_id"] == str(account_id)
    assert viewer["email_verified"] is True

    status, again = harness.session(token)
    assert status == 200
    assert again["account_id"] == str(account_id)


def test_a_new_identity_gets_an_account_while_registration_is_open(
    harness: Harness,
) -> None:
    address = _address()
    token = harness.provider.issue(Identity(_subject(), address, name="New Jumper"))
    status, viewer = harness.link(token)
    assert status == 200, viewer
    assert viewer["email"] == address
    assert viewer["display_name"] == "New Jumper"
    assert viewer["email_verified"] is True


def test_closed_registration_creates_nothing(harness: Harness) -> None:
    harness.config["registration_open"] = False
    address, subject = _address(), _subject()
    status, body = harness.link(harness.provider.issue(Identity(subject, address)))
    assert (status, body["detail"]) == (403, "registration_closed")
    assert _links(subject) == []
    with Session(engine) as session:
        assert (
            session.execute(
                select(func.count()).select_from(User).where(col(User.email) == address)
            ).scalar_one()
            == 0
        )


def test_closed_registration_still_links_an_existing_account(harness: Harness) -> None:
    harness.config["registration_open"] = False
    address = _address()
    account_id = _existing_account(address)
    status, viewer = harness.link(harness.provider.issue(Identity(_subject(), address)))
    assert status == 200
    assert viewer["account_id"] == str(account_id)


def test_an_unverified_email_never_links(harness: Harness) -> None:
    address, subject = _address(), _subject()
    _existing_account(address)
    token = harness.provider.issue(Identity(subject, address, email_verified=False))
    status, body = harness.link(token)
    assert (status, body["detail"]) == (403, "email_unverified")
    assert _links(subject) == []


def test_an_unlinked_identity_is_not_signed_in(harness: Harness) -> None:
    token = harness.provider.issue(Identity(_subject(), _address()))
    status, body = harness.session(token)
    assert (status, body["detail"]) == (401, "not_linked")


def test_revoked_tokens_and_provider_outages(harness: Harness) -> None:
    identity = Identity(_subject(), _address())
    token = harness.provider.issue(identity)
    assert harness.link(token)[0] == 200

    harness.provider.down = True
    status, body = harness.session(token)
    assert (status, body["detail"]) == (503, "provider_unavailable")

    harness.provider.down = False
    identity.active = False
    status, body = harness.session(token)
    assert (status, body["detail"]) == (401, "not_authenticated")


def test_deleting_the_account_removes_its_links(harness: Harness) -> None:
    address, subject = _address(), _subject()
    account_id = _existing_account(address)
    token = harness.provider.issue(Identity(subject, address))
    assert harness.link(token)[0] == 200
    with Session(engine) as session:
        session.execute(delete(User).where(col(User.id) == account_id))
        session.commit()
    assert _links(subject) == []
    status, body = harness.session(token)
    assert (status, body["detail"]) == (401, "not_linked")


def test_duplicate_callbacks_link_once(harness: Harness) -> None:
    address, subject = _address(), _subject()
    tokens = [harness.provider.issue(Identity(subject, address)) for _ in range(6)]
    with ThreadPoolExecutor(max_workers=6) as pool:
        results = list(pool.map(harness.link, tokens))
    assert {status for status, _ in results} == {200}
    assert len({viewer["account_id"] for _, viewer in results}) == 1
    assert len(_links(subject)) == 1


def test_provider_accounts_have_no_usable_password(harness: Harness) -> None:
    address = _address()
    assert harness.link(harness.provider.issue(Identity(_subject(), address)))[0] == 200
    response = harness.client.post(
        f"{PREFIX}/sessions",
        json={"email": address, "password": "!provider-only"},
        headers={"x-test-ip": _ip()},
    )
    assert response.status_code == 401


def _account_with_password(address: str, *, verified: bool) -> None:
    hasher = AppPasswordHasher()
    with Session(engine) as session:
        user = User(
            email=address,
            hashed_password=hasher.hash("correct horse battery staple"),
            full_name="Someone",
        )
        session.add(user)
        session.commit()
        account_id = user.id
    store_factory = sql_store_factory(engine)
    now = datetime.now(UTC)
    with store_factory() as store:
        store.lock_account(account_id, now)
        if verified:
            store.mark_email_verified(account_id, address, now)


def _password_login(harness: Harness, address: str) -> int:
    return harness.client.post(
        f"{PREFIX}/sessions",
        json={"email": address, "password": "correct horse battery staple"},
        headers={"x-test-ip": _ip()},
    ).status_code


def test_the_verified_owner_takes_over_a_never_verified_account(
    harness: Harness,
) -> None:
    """Pre-hijacking: someone registered the owner's address but never verified it."""
    address = _address()
    _account_with_password(address, verified=False)
    assert _password_login(harness, address) == 201
    squatter = harness.client.post(
        f"{PREFIX}/sessions",
        json={"email": address, "password": "correct horse battery staple"},
        headers={"x-test-ip": _ip()},
    ).json()["session_secret"]

    assert harness.link(harness.provider.issue(Identity(_subject(), address)))[0] == 200

    assert _password_login(harness, address) == 401
    assert harness.session(squatter)[0] == 401


def test_a_verified_account_links_without_losing_its_sessions(harness: Harness) -> None:
    address = _address()
    _account_with_password(address, verified=True)
    assert harness.link(harness.provider.issue(Identity(_subject(), address)))[0] == 200
    assert _password_login(harness, address) == 201
