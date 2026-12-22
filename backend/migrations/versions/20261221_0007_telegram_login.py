"""telegram_login_requests: "Log in with Telegram" (no email or password needed)

Additive only.

Revision ID: 0007
Revises: 0006
"""
import sqlalchemy as sa
from alembic import op

revision = "0007"
down_revision = "0006"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "telegram_login_requests",
        sa.Column("id", sa.BigInteger(), autoincrement=True, nullable=False),
        sa.Column("code_hash", sa.String(length=64), nullable=False),
        sa.Column("poll_hash", sa.String(length=64), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("telegram_user_id", sa.BigInteger(), nullable=True),
        sa.Column("user_id", sa.BigInteger(), nullable=True),
        sa.Column("confirmed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("cancelled_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("used_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("ip_address", sa.String(length=64), nullable=True),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], name=op.f("fk_telegram_login_requests_user_id_users"), ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_telegram_login_requests")),
        sa.UniqueConstraint("code_hash", name=op.f("uq_telegram_login_requests_code_hash")),
        sa.UniqueConstraint("poll_hash", name=op.f("uq_telegram_login_requests_poll_hash")),
    )
    op.create_index(op.f("ix_telegram_login_requests_expires_at"), "telegram_login_requests", ["expires_at"], unique=False)


def downgrade() -> None:
    op.drop_index(op.f("ix_telegram_login_requests_expires_at"), table_name="telegram_login_requests")
    op.drop_table("telegram_login_requests")
