"""SQL adapter for `IdentityStore`. Composition-root only; policy never imports it."""

import uuid
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import datetime, timedelta

from sqlalchemy import Engine, delete, func, or_, select, text, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.exc import DBAPIError, IntegrityError
from sqlmodel import Session, col

from app.models import User
from app.skydiver.identity.service import (
    Account,
    CommitThen,
    ConsumedToken,
    Contended,
    IdentityStore,
    Profile,
    StoredSession,
    StoreFactory,
)
from app.skydiver.identity.tables import (
    SkydiverAccountState,
    SkydiverAccountToken,
    SkydiverDeletionIntent,
    SkydiverIdentityLink,
    SkydiverPerson,
    SkydiverRegistrationGate,
    SkydiverRoleGrant,
    SkydiverSession,
    SkydiverThrottleEvent,
)

_UNIQUE_VIOLATION = "23505"


def _account(user: User) -> Account:
    return Account(
        id=user.id,
        email=user.email,
        password_hash=user.hashed_password,
        is_active=user.is_active,
    )


class SqlIdentityStore:
    def __init__(self, session: Session) -> None:
        self._s = session

    # accounts -----------------------------------------------------------------

    def _matches(self, email: str) -> list[User]:
        # Legacy rows may hold mixed-case emails; compare case-insensitively.
        return list(
            self._s.execute(select(User).where(func.lower(col(User.email)) == email))
            .scalars()
            .all()
        )

    def find_account_by_email(self, email: str) -> Account | None:
        users = self._matches(email)
        if len(users) == 1:
            return _account(users[0])
        # Case-only legacy duplicates: only an exact match, otherwise none.
        exact = [user for user in users if user.email == email]
        return _account(exact[0]) if len(exact) == 1 else None

    def email_in_use(self, email: str) -> bool:
        return bool(self._matches(email))

    def get_account(self, account_id: uuid.UUID) -> Account | None:
        user = self._s.get(User, account_id)
        return _account(user) if user else None

    def count_accounts(self) -> int:
        return int(self._s.execute(select(func.count()).select_from(User)).scalar_one())

    def create_account(
        self, *, email: str, password_hash: str, display_name: str | None, now: datetime
    ) -> Account:
        user = User(email=email, hashed_password=password_hash, full_name=display_name)
        self._s.add(user)
        self._s.flush()
        self._ensure_identity(user.id, now, display_name)
        return _account(user)

    def _ensure_identity(
        self, account_id: uuid.UUID, now: datetime, display_name: str | None = None
    ) -> None:
        self._s.execute(
            insert(SkydiverPerson)
            .values(
                id=uuid.uuid4(),
                account_id=account_id,
                display_name=display_name,
                created_at=now,
            )
            .on_conflict_do_nothing(index_elements=["account_id"])
        )
        self._s.execute(
            insert(SkydiverAccountState)
            .values(account_id=account_id, created_at=now)
            .on_conflict_do_nothing(index_elements=["account_id"])
        )

    def _profile(self, account_id: uuid.UUID, now: datetime, *, lock: bool) -> Profile:
        state_query = select(SkydiverAccountState).where(
            col(SkydiverAccountState.account_id) == account_id
        )
        if lock:
            state_query = state_query.with_for_update()
        state = self._s.execute(state_query).scalars().first()
        if state is None:
            self._ensure_identity(account_id, now)
            state = self._s.execute(state_query).scalars().one()
        person = (
            self._s.execute(
                select(SkydiverPerson).where(
                    col(SkydiverPerson.account_id) == account_id
                )
            )
            .scalars()
            .one()
        )
        email = self._s.execute(
            select(col(User.email)).where(col(User.id) == account_id)
        ).scalar_one()
        # Verification covers the address that was verified, not later changes.
        verified = (
            state.email_verified_at
            if state.email_verified_for is not None
            and state.email_verified_for.lower() == email.lower()
            else None
        )
        return Profile(
            person_id=person.id,
            display_name=person.display_name,
            email_verified_at=verified,
            sessions_not_before=state.sessions_not_before,
        )

    def profile(self, account_id: uuid.UUID, now: datetime) -> Profile:
        return self._profile(account_id, now, lock=False)

    def lock_account(self, account_id: uuid.UUID, now: datetime) -> Profile:
        return self._profile(account_id, now, lock=True)

    def set_password_hash(
        self, account_id: uuid.UUID, password_hash: str, *, replaced: bool
    ) -> None:
        self._s.execute(
            update(User)
            .where(col(User.id) == account_id)
            .values(hashed_password=password_hash)
        )
        if replaced:
            # A restore must not bring back the password this one replaced (A9).
            self._s.execute(
                text(
                    "INSERT INTO skydiver_erasure_ledger (action, table_name, row_key) "
                    "VALUES ('password', 'user', jsonb_build_object('id', CAST(:id AS uuid)))"
                ),
                {"id": str(account_id)},
            )

    def roles_for(self, account_id: uuid.UUID) -> frozenset[str]:
        rows = self._s.execute(
            select(col(SkydiverRoleGrant.role)).where(
                col(SkydiverRoleGrant.account_id) == account_id
            )
        ).all()
        return frozenset(row[0] for row in rows)

    def mark_email_verified(
        self, account_id: uuid.UUID, address: str, now: datetime
    ) -> bool:
        current = self._s.execute(
            select(col(User.email)).where(col(User.id) == account_id)
        ).scalar_one()
        if current.lower() != address.lower():
            return False
        self._s.execute(
            update(SkydiverAccountState)
            .where(col(SkydiverAccountState.account_id) == account_id)
            .values(email_verified_at=now, email_verified_for=current)
        )
        return True

    # provider identities (design section 8) ---------------------------------------

    def find_link(self, issuer: str, subject: str) -> uuid.UUID | None:
        return self._s.execute(
            select(col(SkydiverIdentityLink.account_id)).where(
                col(SkydiverIdentityLink.issuer) == issuer,
                col(SkydiverIdentityLink.subject) == subject,
            )
        ).scalar_one_or_none()

    def linked_email(self, issuer: str, subject: str) -> str | None:
        return self._s.execute(
            select(col(SkydiverIdentityLink.email_at_link)).where(
                col(SkydiverIdentityLink.issuer) == issuer,
                col(SkydiverIdentityLink.subject) == subject,
            )
        ).scalar_one_or_none()

    # deletion intents (design section 3.4) ----------------------------------------

    def record_deletion_intent(
        self, *, issuer: str, subject: str, now: datetime
    ) -> None:
        """Pending again if the identity was deleted before (e.g. brought back by a restore)."""
        self._s.execute(
            insert(SkydiverDeletionIntent)
            .values(
                id=uuid.uuid4(),
                issuer=issuer,
                subject=subject,
                created_at=now,
                attempts=0,
            )
            .on_conflict_do_update(
                constraint="uq_skydiver_deletion_intent",
                set_={"provider_deleted_at": None, "last_attempt_at": None},
            )
        )

    def deletion_intended(self, issuer: str, subject: str) -> bool:
        return (
            self._s.execute(
                select(col(SkydiverDeletionIntent.id)).where(
                    col(SkydiverDeletionIntent.issuer) == issuer,
                    col(SkydiverDeletionIntent.subject) == subject,
                )
            ).first()
            is not None
        )

    def claim_deletion(
        self, *, issuer: str, subject: str, now: datetime, retry_after: timedelta
    ) -> bool:
        """Compare-and-swap: take this attempt unless done or tried within `retry_after`."""
        claimed = self._s.execute(
            update(SkydiverDeletionIntent)
            .where(
                col(SkydiverDeletionIntent.issuer) == issuer,
                col(SkydiverDeletionIntent.subject) == subject,
                col(SkydiverDeletionIntent.provider_deleted_at).is_(None),
                or_(
                    col(SkydiverDeletionIntent.last_attempt_at).is_(None),
                    col(SkydiverDeletionIntent.last_attempt_at) <= now - retry_after,
                ),
            )
            .values(
                last_attempt_at=now, attempts=col(SkydiverDeletionIntent.attempts) + 1
            )
            .returning(col(SkydiverDeletionIntent.id))
        ).first()
        return claimed is not None

    def finish_deletion(
        self, *, issuer: str, subject: str, now: datetime, error: str | None
    ) -> None:
        values: dict[str, object] = (
            {"provider_deleted_at": now, "last_error": None}
            if error is None
            else {"last_error": error}
        )
        self._s.execute(
            update(SkydiverDeletionIntent)
            .where(
                col(SkydiverDeletionIntent.issuer) == issuer,
                col(SkydiverDeletionIntent.subject) == subject,
            )
            .values(**values)
        )

    def pending_deletions(self, issuer: str, limit: int) -> list[str]:
        rows = self._s.execute(
            select(col(SkydiverDeletionIntent.subject))
            .where(
                col(SkydiverDeletionIntent.issuer) == issuer,
                col(SkydiverDeletionIntent.provider_deleted_at).is_(None),
            )
            .order_by(col(SkydiverDeletionIntent.created_at))
            .limit(limit)
        ).all()
        return [row[0] for row in rows]

    def set_sessions_not_before(self, account_id: uuid.UUID, cutoff: datetime) -> None:
        self._s.execute(
            update(SkydiverAccountState)
            .where(col(SkydiverAccountState.account_id) == account_id)
            .values(sessions_not_before=cutoff)
        )

    def create_link(
        self,
        *,
        account_id: uuid.UUID,
        issuer: str,
        subject: str,
        email: str,
        now: datetime,
    ) -> bool:
        """Insert the link; False if this identity was linked concurrently (re-read it)."""
        attempt = self._s.begin_nested()
        try:
            self._s.add(
                SkydiverIdentityLink(
                    account_id=account_id,
                    issuer=issuer,
                    subject=subject,
                    email_at_link=email,
                    linked_at=now,
                )
            )
            self._s.flush()
        except IntegrityError as error:
            attempt.rollback()
            if getattr(error.orig, "sqlstate", None) != _UNIQUE_VIOLATION:
                raise
            return False
        attempt.commit()
        return True

    # sessions -------------------------------------------------------------------

    def active_session_ids(
        self, account_id: uuid.UUID, now: datetime
    ) -> list[uuid.UUID]:
        rows = self._s.execute(
            select(col(SkydiverSession.id))
            .where(col(SkydiverSession.account_id) == account_id)
            .where(col(SkydiverSession.revoked_at).is_(None))
            .where(col(SkydiverSession.expires_at) > now)
            .order_by(col(SkydiverSession.created_at), col(SkydiverSession.id))
        ).all()
        return [row[0] for row in rows]

    def create_session(
        self,
        *,
        account_id: uuid.UUID,
        secret_hash: str,
        credential_marker: str,
        now: datetime,
        expires_at: datetime,
    ) -> uuid.UUID:
        row = SkydiverSession(
            account_id=account_id,
            secret_hash=secret_hash,
            credential_marker=credential_marker,
            created_at=now,
            expires_at=expires_at,
        )
        self._s.add(row)
        self._s.flush()
        return row.id

    def set_session_marker(self, session_id: uuid.UUID, marker: str) -> None:
        self._s.execute(
            update(SkydiverSession)
            .where(col(SkydiverSession.id) == session_id)
            .values(credential_marker=marker)
        )

    def carry_session_markers(
        self, *, account_id: uuid.UUID, old_marker: str, new_marker: str, now: datetime
    ) -> None:
        self._s.execute(
            update(SkydiverSession)
            .where(col(SkydiverSession.account_id) == account_id)
            .where(col(SkydiverSession.credential_marker) == old_marker)
            .where(col(SkydiverSession.revoked_at).is_(None))
            .where(col(SkydiverSession.expires_at) > now)
            .values(credential_marker=new_marker)
        )

    def registration_version(self) -> int:
        return int(
            self._s.execute(
                select(col(SkydiverRegistrationGate.version)).where(
                    col(SkydiverRegistrationGate.id) == 1
                )
            ).scalar_one()
        )

    def create_account_if_unchanged(
        self,
        *,
        expected_version: int,
        email: str,
        password_hash: str,
        display_name: str | None,
        now: datetime,
    ) -> Account | None:
        """Create the account only if no registration committed since the read.

        Runs in a savepoint: a moved gate or a concurrent same-email insert undoes
        this attempt (and its row locks) and returns None so the caller re-reads.
        """
        attempt = self._s.begin_nested()
        try:
            account = self.create_account(
                email=email,
                password_hash=password_hash,
                display_name=display_name,
                now=now,
            )
        except IntegrityError as error:
            attempt.rollback()
            # Only a concurrent same-email insert is a lost race; anything else is a bug.
            if getattr(error.orig, "sqlstate", None) != _UNIQUE_VIOLATION:
                raise
            return None
        moved = self._s.execute(
            update(SkydiverRegistrationGate)
            .where(col(SkydiverRegistrationGate.id) == 1)
            .where(col(SkydiverRegistrationGate.version) == expected_version)
            .values(version=expected_version + 1)
        )
        if moved.rowcount != 1:  # type: ignore[attr-defined]
            attempt.rollback()
            return None
        attempt.commit()
        return account

    def find_session(self, secret_hash: str) -> StoredSession | None:
        s = (
            self._s.execute(
                select(SkydiverSession).where(
                    col(SkydiverSession.secret_hash) == secret_hash
                )
            )
            .scalars()
            .first()
        )
        if s is None:
            return None
        return StoredSession(
            id=s.id,
            account_id=s.account_id,
            expires_at=s.expires_at,
            revoked_at=s.revoked_at,
            credential_marker=s.credential_marker,
        )

    def delete_account(self, account_id: uuid.UUID) -> None:
        self._s.execute(delete(User).where(col(User.id) == account_id))

    def revoke_sessions(
        self,
        *,
        now: datetime,
        reason: str,
        ids: list[uuid.UUID] | None = None,
        account_id: uuid.UUID | None = None,
        keep: uuid.UUID | None = None,
    ) -> None:
        if ids is None and account_id is None:
            raise ValueError("revoke_sessions needs ids or account_id")
        statement = (
            update(SkydiverSession)
            .where(col(SkydiverSession.revoked_at).is_(None))
            .values(revoked_at=now, revoke_reason=reason)
        )
        if ids is not None:
            statement = statement.where(col(SkydiverSession.id).in_(ids))
        if account_id is not None:
            statement = statement.where(col(SkydiverSession.account_id) == account_id)
        if keep is not None:
            statement = statement.where(col(SkydiverSession.id) != keep)
        self._s.execute(statement)

    # tokens ---------------------------------------------------------------------

    def create_token(
        self,
        *,
        account_id: uuid.UUID,
        purpose: str,
        token_hash: str,
        sent_to: str,
        now: datetime,
        expires_at: datetime,
    ) -> None:
        self._s.add(
            SkydiverAccountToken(
                account_id=account_id,
                purpose=purpose,
                token_hash=token_hash,
                sent_to=sent_to,
                created_at=now,
                expires_at=expires_at,
            )
        )
        self._s.flush()

    def retire_tokens(
        self, *, account_id: uuid.UUID, purpose: str, now: datetime
    ) -> None:
        self._s.execute(
            update(SkydiverAccountToken)
            .where(col(SkydiverAccountToken.account_id) == account_id)
            .where(col(SkydiverAccountToken.purpose) == purpose)
            .where(col(SkydiverAccountToken.used_at).is_(None))
            .values(used_at=now)
        )

    def consume_token(
        self, *, token_hash: str, purpose: str, now: datetime
    ) -> ConsumedToken | None:
        # Single statement: concurrent consumers cannot both succeed.
        row = self._s.execute(
            update(SkydiverAccountToken)
            .where(col(SkydiverAccountToken.token_hash) == token_hash)
            .where(col(SkydiverAccountToken.purpose) == purpose)
            .where(col(SkydiverAccountToken.used_at).is_(None))
            .where(col(SkydiverAccountToken.expires_at) > now)
            .values(used_at=now)
            .returning(
                col(SkydiverAccountToken.account_id), col(SkydiverAccountToken.sent_to)
            )
        ).first()
        return ConsumedToken(account_id=row[0], sent_to=row[1]) if row else None

    # throttling -----------------------------------------------------------------

    def throttle_count(self, *, bucket: str, key_hash: str, since: datetime) -> int:
        return int(
            self._s.execute(
                select(func.count())
                .select_from(SkydiverThrottleEvent)
                .where(col(SkydiverThrottleEvent.bucket) == bucket)
                .where(col(SkydiverThrottleEvent.key_hash) == key_hash)
                .where(col(SkydiverThrottleEvent.created_at) > since)
            ).scalar_one()
        )

    def throttle_record(
        self, *, bucket: str, key_hash: str, now: datetime
    ) -> uuid.UUID:
        row = SkydiverThrottleEvent(bucket=bucket, key_hash=key_hash, created_at=now)
        self._s.add(row)
        self._s.flush()
        return row.id

    def throttle_forget(self, *, hit_id: uuid.UUID) -> None:
        self._s.execute(
            delete(SkydiverThrottleEvent).where(col(SkydiverThrottleEvent.id) == hit_id)
        )

    def serializable(self) -> None:
        # Must precede every query of the unit of work.
        self._s.connection(execution_options={"isolation_level": "SERIALIZABLE"})


_SERIALIZATION_FAILURE = "40001"


def _contended(error: BaseException) -> bool:
    return (
        isinstance(error, DBAPIError)
        and getattr(error.orig, "sqlstate", None) == _SERIALIZATION_FAILURE
    )


def sql_store_factory(engine: Engine) -> StoreFactory:
    """Unit of work: commit on success or `CommitThen`, roll back on anything else."""

    @contextmanager
    def stores() -> Iterator[IdentityStore]:
        with Session(engine) as session:
            try:
                yield SqlIdentityStore(session)
            except CommitThen as pending:
                session.commit()
                raise pending.error from None
            except BaseException as error:
                session.rollback()
                if _contended(error):
                    raise Contended() from error
                raise
            try:
                session.commit()
            except DBAPIError as error:
                session.rollback()
                if _contended(error):
                    raise Contended() from error
                raise

    return stores
