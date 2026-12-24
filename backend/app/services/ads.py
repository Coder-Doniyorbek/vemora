"""Which advertisement brings visitors and orders. Counts only: no IP address, no visitor id, no third-party tracker."""

from __future__ import annotations

import re
from datetime import date, datetime
from urllib.parse import unquote

from sqlalchemy import case, func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session as DB

from app.core.db import utcnow
from app.models import AdVisit, Order

COOKIE = "vimora_src"  # "source|campaign", set by the site for 30 days when a visitor arrives from an ad or another site
DIRECT = "direct"
MAX_ROWS_PER_DAY = 200  # made-up campaign names cannot fill the table
_BAD = re.compile(r"[^\w.\-]+", re.UNICODE)


def clean(value: str | None, limit: int) -> str:
    return _BAD.sub("-", (value or "").strip().lower()).strip("-")[:limit]


def record_visit(db: DB, source: str | None, campaign: str | None) -> None:
    src, camp, day = clean(source, 40) or DIRECT, clean(campaign, 60), utcnow().date()
    if db.get(AdVisit, (day, src, camp)) is None and (db.scalar(select(func.count()).select_from(AdVisit).where(AdVisit.day == day)) or 0) >= MAX_ROWS_PER_DAY:
        src, camp = "other", ""
    stmt = insert(AdVisit).values(day=day, source=src, campaign=camp, visits=1)
    db.execute(stmt.on_conflict_do_update(index_elements=["day", "source", "campaign"], set_={"visits": AdVisit.visits + 1}))


def from_cookie(raw: str | None) -> tuple[str | None, str | None]:
    """The cookie comes from the browser, so it is cleaned like any other input."""
    src, _, camp = unquote((raw or "")[:300]).partition("|")
    return clean(src, 40) or None, clean(camp, 60) or None


def report(db: DB, start: datetime, end: datetime, currency: str) -> list[dict]:
    rows: dict[tuple[str, str], dict] = {}

    def row(src: str, camp: str) -> dict:
        return rows.setdefault((src, camp), {"source": src, "campaign": camp, "visits": 0, "orders": 0, "paid_orders": 0, "revenue_minor": 0})

    first: date = start.date()
    for src, camp, n in db.execute(select(AdVisit.source, AdVisit.campaign, func.sum(AdVisit.visits)).where(AdVisit.day.between(first, end.date())).group_by(AdVisit.source, AdVisit.campaign)):
        row(src, camp)["visits"] = int(n)
    src_col, camp_col = func.coalesce(Order.ad_source, DIRECT), func.coalesce(Order.ad_campaign, "")
    net = case((Order.currency == currency, Order.paid_minor - Order.refunded_minor), else_=0)
    for src, camp, n, paid, money in db.execute(
        select(src_col, camp_col, func.count(), func.count().filter(Order.paid_minor > Order.refunded_minor), func.sum(net)).where(Order.created_at.between(start, end)).group_by(src_col, camp_col)
    ):
        row(src, camp).update(orders=n, paid_orders=paid, revenue_minor=int(money or 0))
    return sorted(rows.values(), key=lambda r: (-r["revenue_minor"], -r["orders"], -r["visits"], r["source"], r["campaign"]))
