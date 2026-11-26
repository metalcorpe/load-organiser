"""Fresh email-code confirmation and sign out everywhere for provider sign-ins (design 3.4, 6).

Router, service and SQL store are production code; the provider's token check and its
account calls (codes, sessions) are fakes.
"""

import random
import uuid
from collections.abc import Callable, Iterator
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta

import pytest
from fastapi import FastAPI, Request
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlmodel import Session, col

from app.core.db import engine
from app.models import User
from app.skydiver.adapters import AppPasswordHasher
from app.skydiver.identity.accounts import (
    AccountsUnavailable,
    CodeCheck,
    ProviderSession,
)
from app.skydiver.identity.api import (
    PREFIX,
    SIGNED_IN_AT_HEADER,
    create_router,
    signed_in_at_resolver,
)
from app.skydiver.identity.federation import (
    FederatedProfile,
    FederatedToken,
    TokenRejected,
)
from app.skydiver.identity.service import IdentityConfig, IdentityService
from app.skydiver.identity.store import sql_store_factory
from app.skydiver.identity.tables import SkydiverDeletionIntent

ISSUER = "https://auth.example.test/neondb/auth"


@dataclass
class FakeProvider:
    """Access tokens -> (subject, email)."""

    tokens: dict[str, tuple[str, str]] = field(default_factory=dict)

    def issue(self, subject: str, email: str) -> str:
        token = f"eyJ.{uuid.uuid4().hex}.sig"
        self.tokens[token] = (subject, email)
        return token

    def verify(self, token: str, *, live: bool) -> FederatedToken:  # noqa: ARG002
        if token not in self.tokens:
            raise TokenRejected()
        return FederatedToken(
            issuer=ISSUER,
            subject=self.tokens[token][0],
            expires_at=datetime.now(UTC) + timedelta(hours=1),
        )

    def profile(self, token: str) -> FederatedProfile:
        return FederatedProfile(
            email=self.tokens[token][1], email_verified=True, name=None
        )


@dataclass
class FakeAccounts:
    """The provider's code and session calls. Each address holds at most one live code."""

    subjects: dict[str, str] = field(default_factory=dict)  # email -> subject
    live: dict[str, str] = field(default_factory=dict)  # email -> code
    sent: list[str] = field(default_factory=list)
    revoked: list[ProviderSession] = field(default_factory=list)
    ended: list[ProviderSession] = field(default_factory=list)
    down: bool = False
    cleanup_fails: bool = False
    deleted: list[str] = field(default_factory=list)
    delete_fails: bool = False
    issuer: str = ISSUER

    def send_code(self, email: str) -> None:
        if self.down:
            raise AccountsUnavailable()
        self.sent.append(email)
        self.live[email] = f"{random.randint(0, 999_999):06d}"

    def check_code(self, email: str, code: str) -> CodeCheck | None:
        if self.down:
            raise AccountsUnavailable()
        if self.live.get(email) != code:
            return None
        del self.live[email]  # consumed
        session = ProviderSession(cookies=(f"s={uuid.uuid4().hex}",), token="t")
        return CodeCheck(subject=self.subjects[email], session=session)

    def revoke_all_sessions(self, session: ProviderSession) -> None:
        if self.cleanup_fails:
            raise AccountsUnavailable()
        self.revoked.append(session)

    def end_session(self, session: ProviderSession) -> None:
        if self.cleanup_fails:
            raise AccountsUnavailable()
        self.ended.append(session)

    def delete_user(self, subject: str) -> None:
        if self.delete_fails:
            raise AccountsUnavailable()
        self.deleted.append(subject)


def _now() -> int:
    return int(datetime.now(UTC).timestamp())


@dataclass
class Person:
    """A linked provider identity with its own client address."""

    harness: Harness
    subject: str
    email: str
    token: str
    signed_in_at: int
    ip: str = field(
        default_factory=lambda: (
            f"10.{random.randint(0, 255)}.{random.randint(0, 255)}"
            f".{random.randint(1, 254)}"
        )
    )

    def headers(self, signed_in_at: object = "default") -> dict[str, str]:
        headers = {"authorization": f"Bearer {self.token}", "x-test-ip": self.ip}
        value = self.signed_in_at if signed_in_at == "default" else signed_in_at
        if value is not None:
            headers[SIGNED_IN_AT_HEADER] = str(value)
        return headers

    def session(self, signed_in_at: object = "default") -> int:
        return self.harness.client.get(
            f"{PREFIX}/session", headers=self.headers(signed_in_at)
        ).status_code

    def ask_code(self) -> int:
        return self.harness.client.post(
            f"{PREFIX}/confirmation-code", headers=self.headers()
        ).status_code

    def code(self) -> str:
        return self.harness.accounts.live[self.email]

    def revoke_all(self, code: str) -> tuple[int, dict[str, object] | None]:
        response = self.harness.client.post(
            f"{PREFIX}/sessions/revoke-all",
            json={"code": code},
            headers=self.headers(),
        )
        return response.status_code, (response.json() if response.content else None)

    def delete(self, code: str) -> int:
        return self.harness.client.post(
            f"{PREFIX}/account/deletion", json={"code": code}, headers=self.headers()
        ).status_code


@dataclass
class Harness:
    client: TestClient
    provider: FakeProvider
    accounts: FakeAccounts
    service: Callable[[], IdentityService]

    def person(self) -> Person:
        subject = str(uuid.uuid4())
        email = f"jumper-{uuid.uuid4().hex[:12]}@example.com"
        self.accounts.subjects[email] = subject
        token = self.provider.issue(subject, email)
        person = Person(self, subject, email, token, _now())
        linked = self.client.post(
            f"{PREFIX}/provider-session", headers=person.headers()
        )
        assert linked.status_code == 200, linked.text
        return person


@pytest.fixture
def harness() -> Iterator[Harness]:
    provider = FakeProvider()
    accounts = FakeAccounts()
    service = _services(provider, accounts)

    def test_ip(request: Request) -> str:
        return request.headers["x-test-ip"]

    app = FastAPI()
    app.include_router(create_router(service=service, client_ip=test_ip))
    with TestClient(app) as client:
        yield Harness(client, provider, accounts, service)


def _services(
    provider: FakeProvider, accounts: FakeAccounts
) -> Callable[[], IdentityService]:
    def service() -> IdentityService:
        return IdentityService(
            stores=sql_store_factory(engine),
            hasher=AppPasswordHasher(),
            mailer=None,
            clock=lambda: datetime.now(UTC),
            config=IdentityConfig(
                web_origin="https://web.example",
                registration_open=True,
                max_accounts=10_000,
            ),
            federation=provider,
            accounts=accounts,
        )

    return service


# ----------------------------------------------------------------- sign-in time


def test_a_provider_session_must_say_when_it_signed_in(harness: Harness) -> None:
    person = harness.person()
    assert person.session() == 200
    assert person.session(signed_in_at=None) == 401
    assert person.session(signed_in_at="yesterday") == 401
    assert person.session(signed_in_at="1e9") == 401
    assert person.session(signed_in_at=_now() + 3600) == 401


# ------------------------------------------------------------------- the code


def test_the_code_goes_to_the_callers_own_linked_address(harness: Harness) -> None:
    person = harness.person()
    response = harness.client.post(
        f"{PREFIX}/confirmation-code",
        json={"email": "someone-else@example.com"},
        headers=person.headers(),
    )
    assert response.status_code == 202
    assert harness.accounts.sent == [person.email]


def test_sending_needs_a_signed_in_provider_session(harness: Harness) -> None:
    person = harness.person()
    no_token = harness.client.post(
        f"{PREFIX}/confirmation-code", headers={"x-test-ip": person.ip}
    )
    assert no_token.status_code == 401
    assert person.ask_code() == 202
    assert (
        harness.client.post(
            f"{PREFIX}/confirmation-code", headers=person.headers(signed_in_at=None)
        ).status_code
        == 401
    )
    assert harness.accounts.sent == [person.email]


def test_an_address_over_its_send_limit_is_told_so(harness: Harness) -> None:
    """Signed in, asking for one's own address: saying "sent" when nothing was sent hides a
    failure and reveals nothing (deviation from the sign-in page's neutral answer, spec 6)."""
    person = harness.person()
    assert [person.ask_code() for _ in range(4)] == [202, 202, 202, 429]
    assert harness.accounts.sent == [person.email] * 3
    over = harness.client.post(f"{PREFIX}/confirmation-code", headers=person.headers())
    assert over.json() == {"detail": "too_many_attempts"}
    assert int(over.headers["retry-after"]) > 0


def test_sending_from_one_address_is_limited(harness: Harness) -> None:
    people = [harness.person() for _ in range(4)]
    shared = people[0].ip
    for person in people:
        person.ip = shared
    answers = [p.ask_code() for p in people for _ in range(3)]
    assert answers[:10] == [202] * 10
    assert answers[10:] == [429, 429]


def test_an_unreachable_provider_is_503_and_costs_nothing(harness: Harness) -> None:
    person = harness.person()
    harness.accounts.down = True
    assert person.ask_code() == 503
    harness.accounts.down = False
    assert [person.ask_code() for _ in range(3)] == [202] * 3
    assert len(harness.accounts.sent) == 3


# ------------------------------------------------------------ sign out everywhere


def test_sign_out_everywhere_ends_every_earlier_sign_in(harness: Harness) -> None:
    person = harness.person()
    other_device = Person(
        harness,
        person.subject,
        person.email,
        harness.provider.issue(person.subject, person.email),
        _now() - 600,
    )
    assert other_device.session() == 200
    person.ask_code()
    status, _ = person.revoke_all(person.code())
    assert status == 204
    assert person.session() == 401
    assert other_device.session() == 401
    # The provider's sessions are revoked too, with the session the code check made.
    assert len(harness.accounts.revoked) == 1
    temporary = harness.accounts.revoked[0]
    assert temporary.cookies
    # A sign-in after the cutoff works.
    assert person.session(signed_in_at=_now() + 1) == 200


def test_a_code_works_once(harness: Harness) -> None:
    person = harness.person()
    person.ask_code()
    code = person.code()
    assert person.revoke_all(code)[0] == 204
    person.signed_in_at = _now() + 1
    status, body = person.revoke_all(code)
    assert (status, body) == (422, {"detail": "code_confirmation_failed"})


def test_a_wrong_code_changes_nothing_and_counts(harness: Harness) -> None:
    person = harness.person()
    person.ask_code()
    code = person.code()
    wrong = f"{(int(code) + 1) % 1_000_000:06d}"
    assert person.revoke_all(wrong) == (422, {"detail": "code_confirmation_failed"})
    assert person.session() == 200
    assert harness.accounts.revoked == []
    # Ten wrong codes from this address for this person, then even the right one waits.
    for _ in range(9):
        assert person.revoke_all(wrong)[0] == 422
    assert person.revoke_all(code)[0] == 429
    assert person.session() == 200


def test_a_right_code_costs_no_attempt(harness: Harness) -> None:
    person = harness.person()
    for _ in range(9):
        person.revoke_all("000000")
    person.ask_code()
    assert person.revoke_all(person.code())[0] == 204
    person.signed_in_at = _now() + 1
    person.ask_code()
    # The successful check refunded its slot, so the tenth attempt is still allowed.
    assert person.revoke_all(person.code())[0] == 204


def test_a_code_for_another_person_is_refused(harness: Harness) -> None:
    person = harness.person()
    intruder = harness.person()
    # The intruder's own address gets a code, but the provider answers with the
    # intruder's subject, not the token's: the provider maps the person's address to
    # the intruder (a stand-in for a code that proves a different user).
    harness.accounts.subjects[person.email] = intruder.subject
    person.ask_code()
    assert person.revoke_all(person.code()) == (
        422,
        {"detail": "code_confirmation_failed"},
    )
    assert person.session() == 200
    assert len(harness.accounts.ended) == 1  # the session that check made is ended


def test_an_unreachable_provider_refuses_and_costs_nothing(harness: Harness) -> None:
    person = harness.person()
    person.ask_code()
    harness.accounts.down = True
    for _ in range(12):
        assert person.revoke_all("000000")[0] == 503
    harness.accounts.down = False
    assert person.revoke_all(person.code())[0] == 204


def test_cleanup_at_the_provider_does_not_undo_sign_out(harness: Harness) -> None:
    person = harness.person()
    person.ask_code()
    harness.accounts.cleanup_fails = True
    assert person.revoke_all(person.code())[0] == 204
    assert person.session() == 401


# ---------------------------------------------------------------------- deletion


def _accounts_with(email: str) -> int:
    with Session(engine) as session:
        count: int = session.execute(
            select(func.count()).select_from(User).where(col(User.email) == email)
        ).scalar_one()
        return count


def test_deletion_with_a_fresh_code(harness: Harness) -> None:
    person = harness.person()
    assert person.delete("123456") == 422
    assert _accounts_with(person.email) == 1
    person.ask_code()
    assert person.delete(person.code()) == 204
    assert _accounts_with(person.email) == 0
    assert len(harness.accounts.ended) == 1
    assert person.session() == 401


def test_neither_password_nor_code_is_422(harness: Harness) -> None:
    person = harness.person()
    response = harness.client.post(
        f"{PREFIX}/account/deletion", json={}, headers=person.headers()
    )
    assert response.status_code == 422
    assert _accounts_with(person.email) == 1


# ------------------------------------------------- deleting the provider's user


def _intent(subject: str) -> SkydiverDeletionIntent | None:
    with Session(engine) as session:
        return session.execute(
            select(SkydiverDeletionIntent).where(
                col(SkydiverDeletionIntent.issuer) == ISSUER,
                col(SkydiverDeletionIntent.subject) == subject,
            )
        ).scalar_one_or_none()


def _last_attempt_minutes_ago(subject: str, minutes: int) -> None:
    with Session(engine) as session:
        intent = session.execute(
            select(SkydiverDeletionIntent).where(
                col(SkydiverDeletionIntent.subject) == subject
            )
        ).scalar_one()
        intent.last_attempt_at = datetime.now(UTC) - timedelta(minutes=minutes)
        session.add(intent)
        session.commit()


def _delete(person: Person) -> None:
    person.ask_code()
    assert person.delete(person.code()) == 204


def test_deletion_deletes_the_user_at_the_provider(harness: Harness) -> None:
    person = harness.person()
    _delete(person)
    assert harness.accounts.deleted == [person.subject]
    intent = _intent(person.subject)
    assert intent is not None
    assert intent.provider_deleted_at is not None
    assert intent.attempts == 1


def test_a_failed_provider_deletion_is_recorded_and_retried(harness: Harness) -> None:
    person = harness.person()
    harness.accounts.delete_fails = True
    _delete(person)  # our data is gone whatever the provider says
    assert _accounts_with(person.email) == 0
    intent = _intent(person.subject)
    assert intent is not None
    assert (intent.attempts, intent.provider_deleted_at) == (1, None)
    assert intent.last_error == "provider_unavailable"
    # The provider is back. Its token for that user still works there, but here it is
    # refused, and presenting it retries the deletion at most once a minute.
    harness.accounts.delete_fails = False
    assert person.session() == 401
    assert harness.accounts.deleted == []
    _last_attempt_minutes_ago(person.subject, 2)
    assert person.session() == 401
    assert harness.accounts.deleted == [person.subject]
    intent = _intent(person.subject)
    assert intent is not None and intent.provider_deleted_at is not None


def test_pending_deletions_are_retried_at_start_up(harness: Harness) -> None:
    people = [harness.person() for _ in range(2)]
    harness.accounts.delete_fails = True
    for person in people:
        _delete(person)
        _last_attempt_minutes_ago(person.subject, 2)
    harness.accounts.delete_fails = False
    harness.service().retry_provider_deletions()
    assert {p.subject for p in people} <= set(harness.accounts.deleted)


def test_a_deleted_identity_cannot_sign_in_again(harness: Harness) -> None:
    person = harness.person()
    harness.accounts.delete_fails = True
    _delete(person)
    relink = harness.client.post(f"{PREFIX}/provider-session", headers=person.headers())
    assert relink.status_code == 401
    # Said apart from an ordinary refusal, so the person learns to wait, not to retry now.
    assert relink.json() == {"detail": "identity_deleted"}
    assert _accounts_with(person.email) == 0


# ------------------------------------------- who may say when a sign-in happened


def test_the_sign_in_time_counts_only_from_the_web_server() -> None:
    """With a proxy key configured, the time is trusted only alongside that key: a
    stolen token sent straight to the API cannot claim a later sign-in."""
    provider = FakeProvider()
    accounts = FakeAccounts()
    key = "k" * 32
    app = FastAPI()
    app.include_router(
        create_router(
            service=_services(provider, accounts),
            client_ip=lambda request: "10.1.2.3",  # noqa: ARG005
            signed_in_at=signed_in_at_resolver(key),
        )
    )
    with TestClient(app) as client:
        harness = Harness(client, provider, accounts, _services(provider, accounts))
        subject = str(uuid.uuid4())
        email = f"jumper-{uuid.uuid4().hex[:12]}@example.com"
        token = provider.issue(subject, email)
        headers = {
            "authorization": f"Bearer {token}",
            SIGNED_IN_AT_HEADER: str(_now()),
        }
        assert (
            client.post(f"{PREFIX}/provider-session", headers=headers).status_code
            == 401
        )
        web = {**headers, "x-organiser-proxy-key": key}
        assert client.post(f"{PREFIX}/provider-session", headers=web).status_code == 200
        assert client.get(f"{PREFIX}/session", headers=headers).status_code == 401
        wrong = {**headers, "x-organiser-proxy-key": "x" * 32}
        assert client.get(f"{PREFIX}/session", headers=wrong).status_code == 401
        assert client.get(f"{PREFIX}/session", headers=web).status_code == 200
        assert harness.accounts.sent == []


# ------------------------------- password sign-out also ends provider sign-ins


def _give_password(person: Person, password: str) -> None:
    with Session(engine) as session:
        user = session.execute(
            select(User).where(col(User.email) == person.email)
        ).scalar_one()
        user.hashed_password = AppPasswordHasher().hash(password)
        session.add(user)
        session.commit()


def test_password_sign_out_everywhere_also_ends_provider_sign_ins(
    harness: Harness,
) -> None:
    person = harness.person()
    password = "a long enough passphrase"
    _give_password(person, password)
    legacy = harness.client.post(
        f"{PREFIX}/sessions",
        json={"email": person.email, "password": password},
        headers={"x-test-ip": person.ip},
    )
    assert legacy.status_code == 201
    secret = legacy.json()["session_secret"]
    revoked = harness.client.post(
        f"{PREFIX}/sessions/revoke-all",
        json={"password": password},
        headers={"authorization": f"Bearer {secret}", "x-test-ip": person.ip},
    )
    assert revoked.status_code == 204
    assert person.session() == 401
