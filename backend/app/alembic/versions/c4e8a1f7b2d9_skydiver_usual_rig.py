"""Skydiver usual rig: the rig a jumper marks as the one they usually jump

Additive only, with no data:

- skydiver_rig.usual: boolean, not null, default false.
- uq_skydiver_rig_usual: a partial unique index on (owner_person_id) WHERE usual, so
  an owner has at most one usual rig.

The previous code never reads or writes the column (inserts take the default), so it
keeps working during a rollover; a rig it archives may keep the mark, and reads treat
an archived rig as never usual. A downgrade drops the index and the column (only the
marks are lost).

Revision ID: c4e8a1f7b2d9
Revises: c5e2a8f4b1d7 (re-chained after the auth, tandem-role and profile-link migrations)
Create Date: 2026-11-26
"""

import sqlalchemy as sa
from alembic import op

revision = "c4e8a1f7b2d9"
down_revision = "c5e2a8f4b1d7"
branch_labels = None
depends_on = None

TABLE = "skydiver_rig"
INDEX = "uq_skydiver_rig_usual"


def upgrade() -> None:
    op.add_column(
        TABLE,
        sa.Column("usual", sa.Boolean(), nullable=False, server_default=sa.false()),
    )
    op.create_index(
        INDEX,
        TABLE,
        ["owner_person_id"],
        unique=True,
        postgresql_where=sa.text("usual"),
    )


def downgrade() -> None:
    op.drop_index(INDEX, table_name=TABLE)
    op.drop_column(TABLE, "usual")
