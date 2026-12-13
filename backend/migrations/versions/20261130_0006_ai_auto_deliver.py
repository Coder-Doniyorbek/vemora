"""services.ai_auto_deliver: per-service switch for automatic AI delivery (ai.delivery_mode = PER_SERVICE)

Additive only.

Revision ID: 0006
Revises: 0005
"""
import sqlalchemy as sa
from alembic import op

revision = "0006"
down_revision = "0005"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("services", sa.Column("ai_auto_deliver", sa.Boolean(), server_default=sa.false(), nullable=False))


def downgrade() -> None:
    op.drop_column("services", "ai_auto_deliver")
