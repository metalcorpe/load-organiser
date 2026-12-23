import logging
import threading
from pathlib import Path

import sentry_sdk
from fastapi import FastAPI
from fastapi.routing import APIRoute
from starlette.middleware.cors import CORSMiddleware

from app.api.main import api_router
from app.core.config import settings
from app.core.db import engine
from app.skydiver.access.http import AccessDependencies
from app.skydiver.adapters import (
    AppPasswordHasher,
    cached_probe,
    create_probe_engine,
    sql_database_probe,
)
from app.skydiver.api import create_router as create_skydiver_router
from app.skydiver.directory.api import create_router as create_directory_router
from app.skydiver.directory.service import DirectoryService
from app.skydiver.directory.store import sql_directory_store_factory
from app.skydiver.gear.api import create_router as create_gear_router
from app.skydiver.gear.service import GearService
from app.skydiver.gear.store import sql_gear_store_factory
from app.skydiver.health import utc_now
from app.skydiver.history.api import create_router as create_history_router
from app.skydiver.history.service import HistoryService
from app.skydiver.history.store import sql_history_store_factory
from app.skydiver.identity.accounts import AdminConfig, ProviderAccounts
from app.skydiver.identity.api import client_ip_resolver, signed_in_at_resolver
from app.skydiver.identity.api import create_router as create_identity_router
from app.skydiver.identity.federation import IntrospectionVerifier, ProviderConfig
from app.skydiver.identity.mail import FileOutboxMailer, SmtpMailer
from app.skydiver.identity.service import IdentityConfig, IdentityService, Mailer
from app.skydiver.identity.store import sql_store_factory
from app.skydiver.imports.api import create_router as create_import_router
from app.skydiver.imports.service import ImportService
from app.skydiver.imports.store import sql_import_store_factory
from app.skydiver.logbook.api import create_router as create_logbook_router
from app.skydiver.logbook.service import LogbookService
from app.skydiver.logbook.store import sql_logbook_store_factory
from app.skydiver.moderation.api import create_router as create_moderation_router
from app.skydiver.moderation.service import SubmissionService
from app.skydiver.moderation.store import sql_submission_store_factory
from app.skydiver.opportunities.api import create_router as create_opportunity_router
from app.skydiver.opportunities.service import OpportunityService
from app.skydiver.opportunities.store import sql_listing_store_factory
from app.skydiver.posts.api import create_router as create_posts_router
from app.skydiver.posts.service import PostService
from app.skydiver.posts.store import sql_post_store_factory
from app.skydiver.records.api import create_router as create_records_router
from app.skydiver.records.service import RecordsService
from app.skydiver.records.store import sql_records_store_factory
from app.skydiver.saves.api import create_router as create_saves_router
from app.skydiver.saves.service import SavesService
from app.skydiver.saves.store import sql_saves_store_factory
from app.skydiver.social.api import create_router as create_social_router
from app.skydiver.social.service import SocialService
from app.skydiver.social.store import sql_social_store_factory


def custom_generate_unique_id(route: APIRoute) -> str:
    return f"{route.tags[0]}-{route.name}"


if settings.SENTRY_DSN and settings.ENVIRONMENT != "local":
    sentry_sdk.init(dsn=str(settings.SENTRY_DSN), enable_tracing=True)

health_probe = cached_probe(
    sql_database_probe(create_probe_engine(str(settings.SQLALCHEMY_DATABASE_URI)))
)


def _identity_mailer() -> Mailer | None:
    if settings.SKYDIVER_MAIL_OUTBOX_DIR:
        return FileOutboxMailer(Path(settings.SKYDIVER_MAIL_OUTBOX_DIR))
    if settings.SMTP_HOST and settings.EMAILS_FROM_EMAIL:
        return SmtpMailer(
            host=settings.SMTP_HOST,
            port=settings.SMTP_PORT,
            use_tls=settings.SMTP_TLS,
            use_ssl=settings.SMTP_SSL,
            user=settings.SMTP_USER,
            password=settings.SMTP_PASSWORD,
            from_email=str(settings.EMAILS_FROM_EMAIL),
            from_name=settings.EMAILS_FROM_NAME,
        )
    return None


def _federation() -> IntrospectionVerifier | None:
    issuer = settings.SKYDIVER_AUTH_ISSUER
    client_id = settings.SKYDIVER_AUTH_CLIENT_ID
    secret = settings.SKYDIVER_AUTH_CLIENT_SECRET
    resource = settings.SKYDIVER_AUTH_RESOURCE
    if not (issuer and client_id and secret and resource):
        return None
    return IntrospectionVerifier(
        ProviderConfig(
            issuer=issuer.rstrip("/"),
            client_id=client_id,
            client_secret=secret,
            resource=resource.rstrip("/"),
        ),
        clock=utc_now,
    )


def _provider_accounts() -> ProviderAccounts | None:
    """The provider's code, session and user calls; only with sign-in configured."""
    issuer = settings.SKYDIVER_AUTH_ISSUER
    if not issuer or _federation() is None:
        return None
    key = settings.SKYDIVER_AUTH_ADMIN_KEY
    project = settings.SKYDIVER_AUTH_PROJECT_ID
    branch = settings.SKYDIVER_AUTH_BRANCH_ID
    admin = (
        AdminConfig(
            base_url=settings.SKYDIVER_AUTH_ADMIN_URL,
            api_key=key,
            project_id=project,
            branch_id=branch,
        )
        if key and project and branch
        else None
    )
    return ProviderAccounts(
        issuer=issuer.rstrip("/"),
        origin=settings.SKYDIVER_WEB_ORIGIN.rstrip("/"),
        admin=admin,
    )


identity_service = IdentityService(
    federation=_federation(),
    accounts=_provider_accounts(),
    stores=sql_store_factory(engine),
    hasher=AppPasswordHasher(),
    mailer=_identity_mailer(),
    clock=utc_now,
    config=IdentityConfig(
        web_origin=settings.SKYDIVER_WEB_ORIGIN.rstrip("/"),
        registration_open=settings.SKYDIVER_REGISTRATION_OPEN,
        max_accounts=settings.SKYDIVER_MAX_ACCOUNTS,
        product_name=settings.PROJECT_NAME,
    ),
)
directory_service = DirectoryService(
    stores=sql_directory_store_factory(engine), clock=utc_now
)
opportunity_service = OpportunityService(
    stores=sql_listing_store_factory(engine),
    clock=utc_now,
)
saves_service = SavesService(
    stores=sql_saves_store_factory(engine),
    clock=utc_now,
    opportunities=opportunity_service,
    directory=directory_service,
)

submission_service = SubmissionService(
    stores=sql_submission_store_factory(engine),
    clock=utc_now,
    directory=directory_service,
    opportunities=opportunity_service,
    is_open=lambda: settings.SKYDIVER_SUBMISSIONS_OPEN,
)

gear_service = GearService(stores=sql_gear_store_factory(engine), clock=utc_now)

logbook_service = LogbookService(
    stores=sql_logbook_store_factory(engine),
    clock=utc_now,
    directory=directory_service,
)

import_service = ImportService(stores=sql_import_store_factory(engine), clock=utc_now)

history_service = HistoryService(
    stores=sql_history_store_factory(engine),
    clock=utc_now,
    directory=directory_service,
)

social_service = SocialService(
    stores=sql_social_store_factory(engine),
    clock=utc_now,
    directory=directory_service,
)

post_service = PostService(
    stores=sql_post_store_factory(engine),
    clock=utc_now,
    directory=directory_service,
    social=social_service,
    is_open=lambda: settings.SKYDIVER_PUBLISHING_OPEN,
)

records_service = RecordsService(
    stores=sql_records_store_factory(engine),
    clock=utc_now,
    directory=directory_service,
    opportunities=opportunity_service,
)


def create_app(*, include_legacy: bool) -> FastAPI:
    """Compose the API. The beta namespace is always mounted; legacy only on request.

    `include_legacy` must come from `settings.LEGACY_API_ENABLED`, which settings
    refuse outside ENVIRONMENT=local, or from tests of the legacy prototype (#146).
    """
    local = settings.ENVIRONMENT == "local"
    signed_in_at = signed_in_at_resolver(settings.SKYDIVER_WEB_PROXY_KEY)
    access = AccessDependencies(lambda: identity_service, signed_in_at=signed_in_at)
    application = FastAPI(
        title=settings.PROJECT_NAME,
        generate_unique_id_function=custom_generate_unique_id,
        # Outside local nothing but the beta allowlist is served, not even docs.
        openapi_url=f"{settings.API_V1_STR}/openapi.json" if local else None,
        docs_url="/docs" if local else None,
        redoc_url="/redoc" if local else None,
    )
    application.include_router(create_skydiver_router(database_probe=health_probe))
    application.include_router(
        create_identity_router(
            service=lambda: identity_service,
            client_ip=client_ip_resolver(settings.SKYDIVER_WEB_PROXY_KEY),
            signed_in_at=signed_in_at,
        )
    )
    application.include_router(
        create_directory_router(
            service=lambda: directory_service,
            access=access,
        )
    )
    application.include_router(
        create_opportunity_router(
            service=lambda: opportunity_service,
            access=access,
        )
    )
    application.include_router(
        create_gear_router(
            service=lambda: gear_service,
            access=access,
        )
    )
    # Before the logbook: `/jumps/imports` must not be read as `/jumps/{jump_id}`.
    application.include_router(
        create_import_router(
            service=lambda: import_service,
            identity=lambda: identity_service,
            access=access,
        )
    )
    application.include_router(
        create_logbook_router(
            service=lambda: logbook_service,
            access=access,
        )
    )
    application.include_router(
        create_history_router(
            service=lambda: history_service,
            access=access,
        )
    )
    application.include_router(
        create_records_router(
            service=lambda: records_service,
            identity=lambda: identity_service,
            access=access,
            client_ip=client_ip_resolver(settings.SKYDIVER_WEB_PROXY_KEY),
        )
    )
    application.include_router(
        create_moderation_router(
            service=lambda: submission_service,
            access=access,
        )
    )
    application.include_router(
        create_social_router(
            service=lambda: social_service,
            identity=lambda: identity_service,
            access=access,
        )
    )
    application.include_router(
        create_posts_router(
            service=lambda: post_service,
            identity=lambda: identity_service,
            access=access,
        )
    )
    application.include_router(
        create_saves_router(
            service=lambda: saves_service,
            access=access,
        )
    )
    if settings.SKYDIVER_REQUIRE_PROXY_KEY and settings.SKYDIVER_WEB_PROXY_KEY:
        from app.skydiver.web_only import WebOnly

        application.add_middleware(WebOnly, proxy_key=settings.SKYDIVER_WEB_PROXY_KEY)
    if include_legacy:
        # The beta API is called server-to-server by the web app and needs no CORS;
        # only the legacy React client calls the API from a browser.
        if settings.all_cors_origins:
            application.add_middleware(
                CORSMiddleware,
                allow_origins=settings.all_cors_origins,
                allow_credentials=True,
                allow_methods=["*"],
                allow_headers=["*"],
            )
        application.include_router(api_router, prefix=settings.API_V1_STR)
    return application


def _retry_provider_deletions() -> None:
    try:
        identity_service.retry_provider_deletions()
    except Exception:  # never block start-up; requests presenting the subject retry too
        logging.getLogger(__name__).warning("Pending provider deletions not retried")


if settings.SKYDIVER_MIGRATE_ON_START:
    # Hosted deploys only; see app/skydiver/migrate.py. Runs once per process start.
    from app.skydiver.migrate import migrate

    migrate(str(settings.SQLALCHEMY_DATABASE_URI))

if settings.SKYDIVER_BOOTSTRAP_REVIEWER:
    # The owner's maintainer role without a terminal session, only for a confirmed
    # address (registration may be open); see access.grant.bootstrap_reviewer.
    from app.core.db import engine as _engine
    from app.skydiver.access.grant import bootstrap_reviewer

    _granted = bootstrap_reviewer(
        _engine, email=str(settings.SKYDIVER_BOOTSTRAP_REVIEWER)
    )
    logging.getLogger(__name__).info("Reviewer bootstrap: %s", _granted)

if identity_service.has_provider_accounts:
    # Provider users still to delete (design 3.4), off the start-up path.
    threading.Thread(
        target=_retry_provider_deletions, name="provider-deletions", daemon=True
    ).start()

app = create_app(include_legacy=settings.LEGACY_API_ENABLED)
