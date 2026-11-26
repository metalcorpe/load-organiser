"""Account adapter (design section 11): pure, with a fake provider."""

from dataclasses import dataclass, field
from typing import Any

import httpx
import pytest

from app.skydiver.identity.accounts import (
    AccountsUnavailable,
    AdminConfig,
    ProviderAccounts,
    ProviderSession,
)

ISSUER = "https://auth.example.test/neondb/auth"
ADMIN = AdminConfig(
    base_url="https://console.example.test/api/v2",
    api_key="k" * 40,
    project_id="proj-1",
    branch_id="br-1",
)


@dataclass
class Fake:
    answers: list[httpx.Response | Exception]
    calls: list[dict[str, Any]] = field(default_factory=list)

    def __call__(self, method: str, url: str, **kwargs: Any) -> httpx.Response:
        self.calls.append({"method": method, "url": url, **kwargs})
        answer = self.answers.pop(0)
        if isinstance(answer, Exception):
            raise answer
        return answer


def response(
    status: int, body: Any = None, cookies: list[str] | None = None
) -> httpx.Response:
    headers = [("set-cookie", c) for c in cookies or []]
    return httpx.Response(status, json=body, headers=headers)


def accounts(fake: Fake, admin: AdminConfig | None = ADMIN) -> ProviderAccounts:
    return ProviderAccounts(
        issuer=ISSUER, origin="https://app.example.test", admin=admin, request=fake
    )


def test_send_code_asks_the_provider_for_a_sign_in_code() -> None:
    fake = Fake([response(200, {"success": True})])
    accounts(fake).send_code("a@example.com")
    call = fake.calls[0]
    assert call["url"] == f"{ISSUER}/email-otp/send-verification-otp"
    assert call["json"] == {"email": "a@example.com", "type": "sign-in"}
    assert call["headers"]["origin"] == "https://app.example.test"


@pytest.mark.parametrize(
    "answer", [response(500), response(429), httpx.ConnectTimeout("slow")]
)
def test_an_unreachable_provider_is_unavailable(answer: Any) -> None:
    with pytest.raises(AccountsUnavailable):
        accounts(Fake([answer])).send_code("a@example.com")


def test_a_valid_code_returns_the_user_and_the_session_it_created() -> None:
    fake = Fake(
        [
            response(
                200,
                {"token": "tok-1", "user": {"id": "user-1"}},
                cookies=[
                    "__Secure-neon-auth.session_token=abc.sig; Path=/; Secure",
                    "other=ignored; Path=/",
                ],
            )
        ]
    )
    check = accounts(fake).check_code("a@example.com", "123456")
    assert check is not None
    assert check.subject == "user-1"
    assert check.session.cookies == ("__Secure-neon-auth.session_token=abc.sig",)
    assert check.session.token == "tok-1"
    assert fake.calls[0]["json"] == {"email": "a@example.com", "otp": "123456"}


@pytest.mark.parametrize("code", ["INVALID_OTP", "OTP_EXPIRED", "TOO_MANY_ATTEMPTS"])
def test_a_refused_code_is_none(code: str) -> None:
    assert (
        accounts(Fake([response(400, {"code": code})])).check_code("a@x.io", "1")
        is None
    )


def test_a_success_without_a_user_is_not_trusted() -> None:
    with pytest.raises(AccountsUnavailable):
        accounts(Fake([response(200, {"token": "t"})])).check_code("a@x.io", "1")


def test_session_calls_carry_the_provider_session() -> None:
    fake = Fake([response(200, {"status": True}), response(200, {"success": True})])
    session = ProviderSession(
        cookies=("__Secure-neon-auth.session_token=s",), token="t"
    )
    accounts(fake).revoke_all_sessions(session)
    accounts(fake).end_session(session)
    assert [c["url"] for c in fake.calls] == [
        f"{ISSUER}/revoke-sessions",
        f"{ISSUER}/sign-out",
    ]
    for call in fake.calls:
        assert call["headers"]["cookie"] == "__Secure-neon-auth.session_token=s"
        assert call["headers"]["authorization"] == "Bearer t"


def test_delete_user_uses_the_management_api_and_tolerates_gone_users() -> None:
    fake = Fake([response(200, {}), response(404, {})])
    accounts(fake).delete_user("user/1")
    accounts(fake).delete_user("user-2")
    first = fake.calls[0]
    assert first["method"] == "DELETE"
    assert first["url"] == (
        "https://console.example.test/api/v2/projects/proj-1/branches/br-1"
        "/auth/users/user%2F1"
    )
    assert first["headers"]["authorization"] == f"Bearer {'k' * 40}"


def test_delete_user_without_a_key_or_on_error_is_unavailable() -> None:
    with pytest.raises(AccountsUnavailable):
        accounts(Fake([]), admin=None).delete_user("user-1")
    with pytest.raises(AccountsUnavailable):
        accounts(Fake([response(403, {})])).delete_user("user-1")
