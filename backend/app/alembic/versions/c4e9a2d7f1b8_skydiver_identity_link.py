"""Skydiver identity links: provider identities signing in as accounts

Additive only, with no data:

- skydiver_identity_link(id, account_id -> user.id ON DELETE CASCADE, issuer, subject,
  email_at_link, linked_at), unique (issuer, subject).

The previous code never reads the table, so it keeps working during a rollover and
after a rollback (design section 12, migration part a). A downgrade drops the table
(links are recreated by signing in again).

Revision ID: c4e9a2d7f1b8
Revises: b7d2f9e4c1a6
Create Date: 2026-11-26
"""

import sqlalchemy as sa
from alembic import op

revision = "c4e9a2d7f1b8"
down_revision = "b7d2f9e4c1a6"
branch_labels = None
depends_on = None

TABLE = "skydiver_identity_link"


def upgrade() -> None:
    op.create_table(
        TABLE,
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "account_id",
            sa.Uuid(),
            sa.ForeignKey("user.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("issuer", sa.String(255), nullable=False),
        sa.Column("subject", sa.String(255), nullable=False),
        sa.Column("email_at_link", sa.String(255), nullable=False),
        sa.Column("linked_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("issuer", "subject", name="uq_skydiver_identity_link"),
    )
    op.create_index("ix_skydiver_identity_link_account_id", TABLE, ["account_id"])


def downgrade() -> None:
    op.drop_index("ix_skydiver_identity_link_account_id", table_name=TABLE)
    op.drop_table(TABLE)
