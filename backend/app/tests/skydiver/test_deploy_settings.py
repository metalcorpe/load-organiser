"""#161 settings for a hosted deployment and the no-mail owner account command."""

import uuid
from typing import Literal

import pytest

from app.core.config import Settings, database_url_for_psycopg
from app.core.db import engine
from app.skydiver.identity.operator import create_confirmed, main
from app.tests.skydiver.support import Accounts

NEON = (
    "postgresql://owner:secret@ep-quiet-sea-123456.eu-central-1.aws.neon.tech/neondb"
    "?sslmode=require&channel_binding=require"
)


def test_a_hosted_connection_string_keeps_its_tls_settings() -> None:
    url = database_url_for_psycopg(NEON)
    assert url.startswith("postgresql+psycopg://owner:secret@ep-quiet-sea-123456.")
    assert url.endswith("/neondb?sslmode=require&channel_binding=require")
    assert (
        database_url_for_psycopg("postgres://u:p@h/db")
        == "postgresql+psycopg://u:p@h/db"
    )
    with pytest.raises(ValueError):
        database_url_for_psycopg("mysql://u:p@h/db")


def test_database_url_wins_and_one_database_is_required() -> None:
    hosted = Settings(
        PROJECT_NAME="x", DATABASE_URL=NEON, POSTGRES_SERVER="", POSTGRES_USER="",
        _env_file=None,
    )  # type: ignore[call-arg]  # fmt: skip
    assert str(hosted.SQLALCHEMY_DATABASE_URI).startswith("postgresql+psycopg://owner:")
    assert "sslmode=require" in str(hosted.SQLALCHEMY_DATABASE_URI)
    with pytest.raises(ValueError, match="DATABASE_URL"):
        Settings(
            PROJECT_NAME="x", DATABASE_URL=None, POSTGRES_SERVER="", POSTGRES_USER="",
            _env_file=None,
        )  # type: ignore[call-arg]  # fmt: skip


def test_the_owner_account_is_created_confirmed_without_mail() -> None:
    accounts = Accounts.create()
    email = f"Owner-{uuid.uuid4().hex[:10]}@Example.com"
    password = "a long staging passphrase"
    assert create_confirmed(engine, email=email, password=password) == "created"
    signed_in = accounts.service.login(
        email=email.lower(), password=password, client_ip="203.0.113.7"
    )
    assert signed_in.viewer.email_verified is True
    # The same address again is refused, and a weak password is refused before anything.
    assert create_confirmed(engine, email=email, password=password) == "email_in_use"
    assert create_confirmed(engine, email=f"x{email}", password="short") != "created"


def test_the_command_asks_twice_and_never_takes_a_password_argument(
    capsys: pytest.CaptureFixture[str],
) -> None:
    answers = iter(["first passphrase here", "second passphrase here"])
    code = main(["create-confirmed", "a@example.com"], ask=lambda _: next(answers))
    assert code == 1
    assert capsys.readouterr().out.strip() == "passwords_differ"
    with pytest.raises(SystemExit):
        main(["create-confirmed", "a@example.com", "--password", "x"], ask=lambda _: "")


def test_a_settings_error_never_prints_the_values_it_received(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    # As on a host where PROJECT_NAME was not set yet (seen on FastAPI Cloud).
    monkeypatch.delenv("PROJECT_NAME", raising=False)
    secret = "postgresql://owner:do-not-print-this@db.example/neondb"
    with pytest.raises(ValueError) as refused:
        Settings(
            DATABASE_URL=secret, SMTP_PASSWORD="re_do_not_print_this_either",
            _env_file=None,
        )  # type: ignore[call-arg]  # fmt: skip
    message = str(refused.value)
    assert "PROJECT_NAME" in message  # still says what is missing
    assert "do-not-print-this" not in message
    assert "re_do_not_print_this_either" not in message


def _with_issuer(
    issuer: str,
    environment: Literal["local", "staging", "production"] = "local",
    admin_url: str = "https://console.neon.tech/api/v2",
) -> Settings:
    return Settings(
        PROJECT_NAME="x", DATABASE_URL=NEON, POSTGRES_SERVER="", POSTGRES_USER="",
        ENVIRONMENT=environment, SECRET_KEY="k" * 43, SKYDIVER_AUTH_ISSUER=issuer,
        SKYDIVER_WEB_PROXY_KEY="p" * 32, SKYDIVER_AUTH_ADMIN_URL=admin_url,
        _env_file=None,
    )  # type: ignore[call-arg]  # fmt: skip


def test_the_sign_in_issuer_is_https_or_a_local_loopback_test_provider() -> None:
    assert _with_issuer(
        "https://ep-x.neonauth.aws.neon.tech/neondb/auth/"
    ).SKYDIVER_AUTH_ISSUER == ("https://ep-x.neonauth.aws.neon.tech/neondb/auth")
    assert (
        _with_issuer("http://127.0.0.1:8244").SKYDIVER_AUTH_ISSUER
        == "http://127.0.0.1:8244"
    )
    with pytest.raises(ValueError, match="SKYDIVER_AUTH_ISSUER"):
        _with_issuer("http://auth.example.org")
    with pytest.raises(ValueError, match="SKYDIVER_AUTH_ISSUER"):
        _with_issuer("http://127.0.0.1:8244", environment="staging")
    with pytest.raises(ValueError, match="SKYDIVER_AUTH_ISSUER"):
        _with_issuer("https://auth.example.org/?x=1")


def test_the_management_api_is_https_or_the_local_test_provider() -> None:
    https = "https://ep-x.neonauth.aws.neon.tech/neondb/auth"
    assert (
        _with_issuer(https).SKYDIVER_AUTH_ADMIN_URL
        == "https://console.neon.tech/api/v2"
    )
    local = _with_issuer(
        "http://127.0.0.1:8244", admin_url="http://127.0.0.1:8244/api/v2/"
    )
    assert local.SKYDIVER_AUTH_ADMIN_URL == "http://127.0.0.1:8244/api/v2"
    with pytest.raises(ValueError, match="SKYDIVER_AUTH_ADMIN_URL"):
        _with_issuer(https, admin_url="http://console.example.org/api/v2")
    with pytest.raises(ValueError, match="SKYDIVER_AUTH_ADMIN_URL"):
        _with_issuer(https, environment="staging", admin_url="http://127.0.0.1:1/api")
