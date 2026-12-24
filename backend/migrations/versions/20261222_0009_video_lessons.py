"""services: optional video lesson; lesson_purchases

Revision ID: 0009
Revises: 0008
"""
import sqlalchemy as sa
from alembic import op

revision = "0009"
down_revision = "0008"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("services", sa.Column("lesson_video_id", sa.String(20), nullable=True))
    op.add_column("services", sa.Column("lesson_price_minor", sa.BigInteger(), nullable=True))
    op.add_column("services", sa.Column("lesson_minutes", sa.Integer(), nullable=True))
    op.create_table(
        "lesson_purchases",
        sa.Column("id", sa.BigInteger(), autoincrement=True, nullable=False),
        sa.Column("reference", sa.String(16), nullable=False),
        sa.Column("user_id", sa.BigInteger(), nullable=False),
        sa.Column("service_id", sa.BigInteger(), nullable=False),
        sa.Column("price_minor", sa.BigInteger(), nullable=False),
        sa.Column("currency", sa.String(3), nullable=False),
        sa.Column("status", sa.String(12), nullable=False),
        sa.Column("paid_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("cancelled_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("confirmed_by_id", sa.BigInteger(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.CheckConstraint("status IN ('PENDING','PAID','CANCELLED')", name=op.f("ck_lesson_purchases_lesson_status_valid")),
        sa.CheckConstraint("price_minor > 0", name=op.f("ck_lesson_purchases_lesson_price_positive")),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], name=op.f("fk_lesson_purchases_user_id_users"), ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["service_id"], ["services.id"], name=op.f("fk_lesson_purchases_service_id_services"), ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(["confirmed_by_id"], ["users.id"], name=op.f("fk_lesson_purchases_confirmed_by_id_users"), ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_lesson_purchases")),
        sa.UniqueConstraint("reference", name=op.f("uq_lesson_purchases_reference")),
    )
    op.create_index(op.f("ix_lesson_purchases_user_id"), "lesson_purchases", ["user_id"])
    op.create_index(op.f("ix_lesson_purchases_service_id"), "lesson_purchases", ["service_id"])
    op.create_index(op.f("ix_lesson_purchases_status"), "lesson_purchases", ["status"])


def downgrade() -> None:
    op.drop_table("lesson_purchases")
    op.drop_column("services", "lesson_minutes")
    op.drop_column("services", "lesson_price_minor")
    op.drop_column("services", "lesson_video_id")
