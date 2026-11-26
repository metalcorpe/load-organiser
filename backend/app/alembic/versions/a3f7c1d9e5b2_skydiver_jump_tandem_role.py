"""Skydiver jump tandem role: instructor or passenger on a tandem jump

Additive only: one nullable column on skydiver_jump (`tandem_role`, 'instructor'
or 'passenger'), with no data; null means not recorded. A passenger tandem adds
no jump currency. The check constraint names the values only and does not tie
the role to the jump type: the previous code never reads or writes the column,
so it keeps working during a rollover even when it changes a tandem's type. A
downgrade drops the column (the roles are lost, nothing else). No new table and
no new deletions, so the erasure ledger is unchanged.

Revision ID: a3f7c1d9e5b2
Revises: b7d2f9e4c1a6
Create Date: 2026-11-26
"""

import sqlalchemy as sa
from alembic import op

revision = "a3f7c1d9e5b2"
down_revision = "b7d2f9e4c1a6"
branch_labels = None
depends_on = None

TABLE = "skydiver_jump"
CHECK = "ck_skydiver_jump_tandem_role"


def upgrade() -> None:
    op.add_column(TABLE, sa.Column("tandem_role", sa.String(length=12), nullable=True))
    op.create_check_constraint(
        CHECK,
        TABLE,
        "tandem_role IS NULL OR tandem_role IN ('instructor', 'passenger')",
    )


def downgrade() -> None:
    op.drop_constraint(CHECK, TABLE, type_="check")
    op.drop_column(TABLE, "tandem_role")
