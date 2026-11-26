"""Introspection verifier (design section 3.3): pure, with a fake provider."""

from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from typing import Any

import httpx
import pytest

from app.skydiver.identity.federation import (
    IntrospectionVerifier,
    ProviderConfig,
    ProviderUnavailable,
    TokenRejected,
    is_federated_token,
)

CONFIG = ProviderConfig(
    issuer="https://auth.example.test/neondb/auth",
    client_id="client-123",
    client_secret="s" * 32,
    resource="https://api.example.test",
)
NOW = datetime(2026, 11, 26, 12, 0, tzinfo=UTC)


@dataclass
class Clock:
    now: datetime = NOW

    def __call__(self) -> datetime:
        return self.now


@dataclass
class Provider:
    answer: dict[str, Any] = field(default_factory=dict)
    status: int = 200
    calls: int = 0
    fail: bool = False

    def post(self, url: str, **kwargs: Any) -> httpx.Response:
        self.calls += 1
        assert url == CONFIG.introspection_endpoint
        assert kwargs["auth"] == (CONFIG.client_id, CONFIG.client_secret)
        if self.fail:
            raise httpx.ConnectTimeout("timeout")
        return httpx.Response(self.status, json=self.answer)


def active(**overrides: Any) -> dict[str, Any]:
    body = {
        "active": True,
        "sub": "user-1",
        "client_id": CONFIG.client_id,
        "aud": [CONFIG.resource, f"{CONFIG.issuer}/oauth2/userinfo"],
        "exp": int((NOW + timedelta(hours=1)).timestamp()),
        "iss": CONFIG.issuer,
    }
    body.update(overrides)
    return body


def verifier(provider: Provider, clock: Clock | None = None) -> IntrospectionVerifier:
    return IntrospectionVerifier(CONFIG, clock=clock or Clock(), post=provider.post)


def test_an_active_token_for_this_api_and_client_is_accepted() -> None:
    result = verifier(Provider(active())).verify("tok.en.jwt", live=True)
    assert result.subject == "user-1"
    assert result.issuer == CONFIG.issuer
    assert result.expires_at == NOW + timedelta(hours=1)


@pytest.mark.parametrize(
    "answer",
    [
        {"active": False},
        active(client_id="someone-else"),
        active(aud=["https://other-api.example.test"]),
        active(iss="https://other-issuer.example.test"),
        active(sub=""),
        active(exp=int((NOW - timedelta(seconds=1)).timestamp())),
    ],
)
def test_anything_else_is_rejected(answer: dict[str, Any]) -> None:
    with pytest.raises(TokenRejected):
        verifier(Provider(answer)).verify("tok.en.jwt", live=True)


@pytest.mark.parametrize("status", [429, 500, 401])
def test_provider_errors_fail_closed(status: int) -> None:
    with pytest.raises(ProviderUnavailable):
        verifier(Provider(active(), status=status)).verify("tok.en.jwt", live=False)


def test_a_timeout_fails_closed() -> None:
    with pytest.raises(ProviderUnavailable):
        verifier(Provider(fail=True)).verify("tok.en.jwt", live=False)


def test_reads_reuse_an_answer_for_at_most_30_seconds_and_changes_never() -> None:
    provider, clock = Provider(active()), Clock()
    v = verifier(provider, clock)
    v.verify("t.o.k", live=False)
    v.verify("t.o.k", live=False)
    assert provider.calls == 1
    v.verify("t.o.k", live=True)
    assert provider.calls == 2
    clock.now += timedelta(seconds=31)
    v.verify("t.o.k", live=False)
    assert provider.calls == 3


def test_a_revoked_token_is_not_served_from_the_cache_after_a_live_check() -> None:
    provider = Provider(active())
    v = verifier(provider)
    v.verify("t.o.k", live=False)
    provider.answer = {"active": False}
    with pytest.raises(TokenRejected):
        v.verify("t.o.k", live=True)
    with pytest.raises(TokenRejected):
        v.verify("t.o.k", live=False)


def test_the_cache_never_outlives_the_token() -> None:
    provider, clock = (
        Provider(active(exp=int((NOW + timedelta(seconds=10)).timestamp()))),
        Clock(),
    )
    v = verifier(provider, clock)
    v.verify("t.o.k", live=False)
    clock.now += timedelta(seconds=11)
    provider.answer = active()
    v.verify("t.o.k", live=False)
    assert provider.calls == 2


def test_our_own_session_secrets_are_not_provider_tokens() -> None:
    assert not is_federated_token("A" * 43)
    assert not is_federated_token("")
    assert is_federated_token("eyJhbGciOiJFZERTQSJ9.eyJzdWIiOiJ1In0.c2ln")
