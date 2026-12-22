"""faq_items: fill the launch FAQ once if it is still empty

Data only, additive: nothing is changed when the FAQ already has items, so an admin's own
FAQ is never touched. Same texts as `python -m app.cli seed-content`.

Revision ID: 0008
Revises: 0007
"""
import json

import sqlalchemy as sa
from alembic import op

revision = "0008"
down_revision = "0007"
branch_labels = None
depends_on = None


def upgrade() -> None:
    from app.cli import FAQ

    bind = op.get_bind()
    if bind.execute(sa.text("SELECT 1 FROM faq_items LIMIT 1")).first():
        return
    for i, (q, a) in enumerate(FAQ):
        bind.execute(
            sa.text("INSERT INTO faq_items (question, answer, sort_order, is_published) VALUES (CAST(:q AS JSONB), CAST(:a AS JSONB), :i, true)"),
            {"q": json.dumps(q, ensure_ascii=False), "a": json.dumps(a, ensure_ascii=False), "i": i},
        )


def downgrade() -> None:
    pass  # data only: leave the FAQ as it is
