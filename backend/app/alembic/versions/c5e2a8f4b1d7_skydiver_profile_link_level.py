"""Skydiver profile visibility: the "people with my link" level

Additive only:

- skydiver_profile.link_access (boolean, NOT NULL, server default false): with
  discoverable false, the profile opens for signed-in people holding its invite
  link, who can ask to follow. Every existing row gets false, so every existing
  profile keeps its visibility (discoverable stays public, the rest stay private);
- skydiver_profile.invite_code (varchar(32), nullable): the secret in the invite
  link. Existing rows get none until their owner chooses the link level;
- skydiver_profile.invite_renewed_at (timestamptz, nullable): when the owner last
  replaced the code, revoking the old link.

The previous release never reads either column: it inserts link_access false (its
profiles stay private) and, when it switches discoverable off on a profile the new
release made public, the new release has already cleared link_access, so the
profile lands on private. The erasure ledger's profile trigger (migration
d4f9b6a2e8c1) also watches link_access and invite_renewed_at, so a restore plus a
ledger replay keeps a narrowed profile narrowed and a revoked invite link revoked:
the code itself is a secret and never recorded; replaying a renewal gives the
profile a fresh code (app/skydiver/recovery/ledger.py, REPLAY "reissue").
A downgrade restores the previous trigger and drops the columns (link-level
profiles become private).

Revision ID: c5e2a8f4b1d7
Revises: a3f7c1d9e5b2
Create Date: 2026-11-26
"""

import sqlalchemy as sa
from alembic import op

revision = "c5e2a8f4b1d7"
down_revision = "a3f7c1d9e5b2"
branch_labels = None
depends_on = None

TABLE = "skydiver_profile"
FUNCTION = "skydiver_erasure_record"
# Same naming as migration d4f9b6a2e8c1; the ledger tests check the triggers
# against REPLAY in app/skydiver/recovery/ledger.py.
TRIGGER = f"skydiver_erasure_update_{TABLE}"[:63]
BEFORE = ("discoverable", "hidden_at", "publishing_restricted_at")
AFTER = (*BEFORE, "link_access", "invite_renewed_at")


def _trigger(watched: tuple[str, ...]) -> str:
    columns = ", ".join(f'"{c}"' for c in watched)
    return (
        f'CREATE TRIGGER {TRIGGER} AFTER UPDATE OF {columns} ON "{TABLE}" '
        f"FOR EACH ROW EXECUTE FUNCTION {FUNCTION}('person_id', '{','.join(watched)}')"
    )


def upgrade() -> None:
    op.add_column(
        TABLE,
        sa.Column(
            "link_access", sa.Boolean(), nullable=False, server_default=sa.false()
        ),
    )
    op.add_column(TABLE, sa.Column("invite_code", sa.String(32), nullable=True))
    op.add_column(
        TABLE,
        sa.Column("invite_renewed_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.execute(f'DROP TRIGGER {TRIGGER} ON "{TABLE}"')
    op.execute(_trigger(AFTER))


def downgrade() -> None:
    op.execute(f'DROP TRIGGER {TRIGGER} ON "{TABLE}"')
    op.execute(_trigger(BEFORE))
    op.drop_column(TABLE, "invite_renewed_at")
    op.drop_column(TABLE, "invite_code")
    op.drop_column(TABLE, "link_access")
