"""Skydiver deletion intents: provider users to delete after their account

Additive only: skydiver_deletion_intent(id, issuer, subject, created_at, attempts,
last_error, last_attempt_at, provider_deleted_at), unique (issuer, subject), with no
foreign key so it outlives the account (design section 3.4). The previous code never
reads it. A downgrade drops it; pending provider deletions are then forgotten.

Revision ID: e5c1b8a4f2d6
Revises: d2a7f4c9e1b3
Create Date: 2026-11-26
"""

import sqlalchemy as sa
from alembic import op

revision = "e5c1b8a4f2d6"
down_revision = "d2a7f4c9e1b3"
branch_labels = None
depends_on = None

TABLE = "skydiver_deletion_intent"


def upgrade() -> None:
    op.create_table(
        TABLE,
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("issuer", sa.String(255), nullable=False),
        sa.Column("subject", sa.String(255), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("attempts", sa.Integer(), nullable=False),
        sa.Column("last_error", sa.String(64), nullable=True),
        sa.Column("last_attempt_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("provider_deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.UniqueConstraint("issuer", "subject", name="uq_skydiver_deletion_intent"),
    )


def downgrade() -> None:
    op.drop_table(TABLE)
