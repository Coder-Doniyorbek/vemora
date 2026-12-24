"""work_samples, ad_visits, orders.ad_source / ad_campaign

Revision ID: 0011
Revises: 0010
"""
import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0011"
down_revision = "0010"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "work_samples",
        sa.Column("id", sa.BigInteger(), autoincrement=True, nullable=False),
        sa.Column("title", postgresql.JSONB(), nullable=False),
        sa.Column("description", postgresql.JSONB(), nullable=False),
        sa.Column("service_id", sa.BigInteger(), nullable=True),
        sa.Column("before_attachment_id", sa.BigInteger(), nullable=True),
        sa.Column("after_attachment_id", sa.BigInteger(), nullable=False),
        sa.Column("sort_order", sa.Integer(), nullable=False),
        sa.Column("is_published", sa.Boolean(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["service_id"], ["services.id"], name=op.f("fk_work_samples_service_id_services"), ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["before_attachment_id"], ["attachments.id"], name=op.f("fk_work_samples_before_attachment_id_attachments"), ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["after_attachment_id"], ["attachments.id"], name=op.f("fk_work_samples_after_attachment_id_attachments"), ondelete="RESTRICT"),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_work_samples")),
    )
    op.create_table(
        "ad_visits",
        sa.Column("day", sa.Date(), nullable=False),
        sa.Column("source", sa.String(40), nullable=False),
        sa.Column("campaign", sa.String(60), nullable=False),
        sa.Column("visits", sa.Integer(), nullable=False),
        sa.PrimaryKeyConstraint("day", "source", "campaign", name=op.f("pk_ad_visits")),
    )
    op.add_column("orders", sa.Column("ad_source", sa.String(40), nullable=True))
    op.add_column("orders", sa.Column("ad_campaign", sa.String(60), nullable=True))


def downgrade() -> None:
    op.drop_column("orders", "ad_campaign")
    op.drop_column("orders", "ad_source")
    op.drop_table("ad_visits")
    op.drop_table("work_samples")
