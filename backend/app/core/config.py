import secrets
import warnings
from typing import Annotated, Any, Literal, Self
from urllib.parse import urlsplit

from pydantic import (
    AnyUrl,
    BeforeValidator,
    EmailStr,
    HttpUrl,
    PostgresDsn,
    computed_field,
    model_validator,
)
from pydantic_settings import BaseSettings, SettingsConfigDict


def parse_cors(v: Any) -> list[str] | str:
    if isinstance(v, str) and not v.startswith("["):
        return [i.strip() for i in v.split(",")]
    elif isinstance(v, list | str):
        return v
    raise ValueError(v)


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        # Use top level .env file (one level above ./backend/)
        env_file="../.env",
        env_ignore_empty=True,
        extra="ignore",
        # A settings error at startup must not print the values it received: they
        # include secrets (database URL, SMTP password) and would land in host logs.
        hide_input_in_errors=True,
    )
    API_V1_STR: str = "/api/v1"
    SECRET_KEY: str = secrets.token_urlsafe(32)
    # 60 minutes * 24 hours * 8 days = 8 days
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60 * 24 * 8
    FRONTEND_HOST: str = "http://localhost:5173"
    ENVIRONMENT: Literal["local", "staging", "production"] = "local"

    BACKEND_CORS_ORIGINS: Annotated[
        list[AnyUrl] | str, BeforeValidator(parse_cors)
    ] = []

    @computed_field  # type: ignore[prop-decorator]
    @property
    def all_cors_origins(self) -> list[str]:
        return [str(origin).rstrip("/") for origin in self.BACKEND_CORS_ORIGINS] + [
            self.FRONTEND_HOST
        ]

    PROJECT_NAME: str
    SENTRY_DSN: HttpUrl | None = None
    # Hosted databases (Neon through FastAPI Cloud) give one connection string; it
    # wins over the separate POSTGRES_* values, which local and test runs use.
    DATABASE_URL: str | None = None
    POSTGRES_SERVER: str = ""
    POSTGRES_PORT: int = 5432
    POSTGRES_USER: str = ""
    POSTGRES_PASSWORD: str = ""
    POSTGRES_DB: str = ""

    @model_validator(mode="after")
    def _one_database(self) -> Self:
        if not self.DATABASE_URL and not (self.POSTGRES_SERVER and self.POSTGRES_USER):
            raise ValueError("Set DATABASE_URL, or POSTGRES_SERVER and POSTGRES_USER")
        return self

    @computed_field  # type: ignore[prop-decorator]
    @property
    def SQLALCHEMY_DATABASE_URI(self) -> PostgresDsn:
        if self.DATABASE_URL:
            return PostgresDsn(database_url_for_psycopg(self.DATABASE_URL))
        return PostgresDsn.build(
            scheme="postgresql+psycopg",
            username=self.POSTGRES_USER,
            password=self.POSTGRES_PASSWORD,
            host=self.POSTGRES_SERVER,
            port=self.POSTGRES_PORT,
            path=self.POSTGRES_DB,
        )

    SMTP_TLS: bool = True
    SMTP_SSL: bool = False
    SMTP_PORT: int = 587
    SMTP_HOST: str | None = None
    SMTP_USER: str | None = None
    SMTP_PASSWORD: str | None = None
    EMAILS_FROM_EMAIL: EmailStr | None = None
    EMAILS_FROM_NAME: EmailStr | None = None

    @model_validator(mode="after")
    def _set_default_emails_from(self) -> Self:
        if not self.EMAILS_FROM_NAME:
            self.EMAILS_FROM_NAME = self.PROJECT_NAME
        return self

    EMAIL_RESET_TOKEN_EXPIRE_HOURS: int = 48

    @computed_field  # type: ignore[prop-decorator]
    @property
    def emails_enabled(self) -> bool:
        return bool(self.SMTP_HOST and self.EMAILS_FROM_EMAIL)

    # Skydiver beta identity (#145). Registration is closed unless explicitly opened.
    SKYDIVER_WEB_ORIGIN: str = "http://localhost:5173"
    SKYDIVER_REGISTRATION_OPEN: bool = False
    SKYDIVER_MAX_ACCOUNTS: int = 25
    # Suggestions/corrections/reports intake; closed by default, like registration.
    SKYDIVER_SUBMISSIONS_OPEN: bool = False
    # New posts and widening a post to public; closed by default. Unpublishing,
    # narrowing and private logging never depend on it.
    SKYDIVER_PUBLISHING_OPEN: bool = False
    # Hosted deploys (#161): apply Alembic migrations when the app starts, over the
    # direct (not pooled) connection and under an advisory lock. Off locally and in tests.
    SKYDIVER_MIGRATE_ON_START: bool = False
    # Hosted deploys: at start-up, grant the reviewer role to this account if it
    # exists (the owner, after registering on the site). Idempotent; empty: nothing.
    SKYDIVER_BOOTSTRAP_REVIEWER: EmailStr | None = None
    # Closed beta (#161): answer only requests carrying SKYDIVER_WEB_PROXY_KEY, i.e.
    # coming through the web server; others get a plain 404. The health check stays open.
    SKYDIVER_REQUIRE_PROXY_KEY: bool = False
    # Shared secret proving that the forwarded client IP comes from the web server.
    SKYDIVER_WEB_PROXY_KEY: str | None = None
    # Local/test only: write identity mail as JSON files instead of sending it.
    SKYDIVER_MAIL_OUTBOX_DIR: str | None = None
    # Sign-in through an OpenID provider (Neon Managed Better Auth, design 3.3): the API
    # introspects the access tokens the web server forwards. Off while any is unset.
    SKYDIVER_AUTH_ISSUER: str | None = None
    SKYDIVER_AUTH_CLIENT_ID: str | None = None
    SKYDIVER_AUTH_CLIENT_SECRET: str | None = None
    # The API the tokens are for (OAuth resource), e.g. https://load-organiser.fastapicloud.dev.
    SKYDIVER_AUTH_RESOURCE: str | None = None
    # Deleting an account also deletes its provider user through Neon's management API
    # (design 3.4). Held by the API only; without all three, deletions stay pending.
    SKYDIVER_AUTH_ADMIN_URL: str = "https://console.neon.tech/api/v2"
    SKYDIVER_AUTH_ADMIN_KEY: str | None = None
    SKYDIVER_AUTH_PROJECT_ID: str | None = None
    SKYDIVER_AUTH_BRANCH_ID: str | None = None

    @model_validator(mode="after")
    def _required_proxy_key_is_set(self) -> Self:
        if self.SKYDIVER_REQUIRE_PROXY_KEY and not self.SKYDIVER_WEB_PROXY_KEY:
            raise ValueError("SKYDIVER_REQUIRE_PROXY_KEY needs SKYDIVER_WEB_PROXY_KEY")
        return self

    @model_validator(mode="after")
    def _proxy_key_outside_local(self) -> Self:
        # Without it every login shares the web server's address and its limits.
        if self.ENVIRONMENT != "local" and not self.SKYDIVER_WEB_PROXY_KEY:
            raise ValueError("SKYDIVER_WEB_PROXY_KEY is required outside local")
        return self

    # Legacy /api/v1 prototype (operations, generic items, user administration,
    # JWT login/signup). Reference/rollback only: never mounted outside local (#146).
    LEGACY_API_ENABLED: bool = False

    @model_validator(mode="after")
    def _legacy_api_is_local_only(self) -> Self:
        if self.LEGACY_API_ENABLED and self.ENVIRONMENT != "local":
            raise ValueError(
                "LEGACY_API_ENABLED is only allowed when ENVIRONMENT=local"
            )
        return self

    def _provider_url(self, name: str, raw: str) -> str:
        # https, or the local test identity provider on a loopback address (design 11).
        url = urlsplit(raw.strip())
        loopback = url.hostname in ("127.0.0.1", "localhost", "::1")
        local_test = url.scheme == "http" and loopback and self.ENVIRONMENT == "local"
        if (
            (url.scheme != "https" and not local_test)
            or not url.hostname
            or url.query
            or url.fragment
            or url.username
            or url.password
        ):
            raise ValueError(
                f"{name} must be a plain https URL "
                "(http only for a loopback test provider when ENVIRONMENT=local)"
            )
        return raw.strip().rstrip("/")

    @model_validator(mode="after")
    def _auth_issuer_is_https(self) -> Self:
        if self.SKYDIVER_AUTH_ISSUER:
            self.SKYDIVER_AUTH_ISSUER = self._provider_url(
                "SKYDIVER_AUTH_ISSUER", self.SKYDIVER_AUTH_ISSUER
            )
        self.SKYDIVER_AUTH_ADMIN_URL = self._provider_url(
            "SKYDIVER_AUTH_ADMIN_URL", self.SKYDIVER_AUTH_ADMIN_URL
        )
        return self

    @model_validator(mode="after")
    def _outbox_is_local_only(self) -> Self:
        if self.SKYDIVER_MAIL_OUTBOX_DIR and self.ENVIRONMENT != "local":
            raise ValueError(
                "SKYDIVER_MAIL_OUTBOX_DIR is only allowed when ENVIRONMENT=local"
            )
        return self

    EMAIL_TEST_USER: EmailStr = "test@example.com"
    # Template admin account, created only by `app.initial_data`; the beta never needs it.
    FIRST_SUPERUSER: EmailStr | None = None
    FIRST_SUPERUSER_PASSWORD: str | None = None

    def _check_default_secret(self, var_name: str, value: str | None) -> None:
        if value == "changethis":
            message = (
                f'The value of {var_name} is "changethis", '
                "for security, please change it, at least for deployments."
            )
            if self.ENVIRONMENT == "local":
                warnings.warn(message, stacklevel=1)
            else:
                raise ValueError(message)

    @model_validator(mode="after")
    def _enforce_non_default_secrets(self) -> Self:
        self._check_default_secret("SECRET_KEY", self.SECRET_KEY)
        self._check_default_secret("POSTGRES_PASSWORD", self.POSTGRES_PASSWORD)
        self._check_default_secret(
            "FIRST_SUPERUSER_PASSWORD", self.FIRST_SUPERUSER_PASSWORD
        )

        return self


def database_url_for_psycopg(url: str) -> str:
    """The same connection string with the scheme SQLAlchemy needs for psycopg 3.

    Neon and most hosts hand out `postgres://` or `postgresql://`; query parameters
    such as `sslmode=require` and `channel_binding=require` are kept as they are.
    """
    scheme, sep, rest = url.partition("://")
    if not sep or scheme not in ("postgres", "postgresql", "postgresql+psycopg"):
        raise ValueError("DATABASE_URL must be a postgres:// or postgresql:// URL")
    return f"postgresql+psycopg://{rest}"


settings = Settings()  # type: ignore
