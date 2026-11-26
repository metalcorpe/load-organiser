"""Skydiver sign out everywhere for provider sign-ins

Additive only: skydiver_account_state.sessions_not_before (timestamptz, nullable).
A provider sign-in that started before it is refused (design section 3.4). The
previous code never reads the column, so a rollover and a rollback keep working.

Revision ID: d2a7f4c9e1b3
Revises: c4e9a2d7f1b8
Create Date: 2026-11-26
"""

import sqlalchemy as sa
from alembic import op

revision = "d2a7f4c9e1b3"
down_revision = "c4e9a2d7f1b8"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "skydiver_account_state",
        sa.Column("sessions_not_before", sa.DateTime(timezone=True), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("skydiver_account_state", "sessions_not_before")
