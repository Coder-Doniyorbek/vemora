"""Migration 0008 fills the launch FAQ once, and never touches an FAQ the admin already has."""

import importlib.util
import pathlib

from alembic.migration import MigrationContext
from alembic.operations import Operations
from sqlalchemy import text

from app.core.db import engine


def _run_0008():
    path = next(pathlib.Path("migrations/versions").glob("*_0008_seed_faq.py"))
    spec = importlib.util.spec_from_file_location("m0008", path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    with engine.begin() as conn, Operations.context(MigrationContext.configure(conn)):
        mod.upgrade()


def test_fills_empty_faq_once_and_keeps_existing():
    from app.cli import FAQ

    _run_0008()
    with engine.connect() as c:
        rows = c.execute(text("SELECT answer->>'uz', is_published FROM faq_items ORDER BY sort_order")).all()
    assert len(rows) == len(FAQ) >= 10 and all(p for _, p in rows)
    assert any("Telegram" in a for a, _ in rows)

    with engine.begin() as c:
        c.execute(text("DELETE FROM faq_items WHERE sort_order > 0"))
    _run_0008()  # FAQ not empty: nothing added
    with engine.connect() as c:
        assert c.execute(text("SELECT count(*) FROM faq_items")).scalar() == 1
