"""Video lessons: a customer can buy a service's "do it yourself" video instead of ordering the work.

Payment is a manual transfer; staff confirm it, which unlocks the video. The video is the owner's own
unlisted YouTube upload: its id is only ever sent to staff and to customers with a PAID purchase.
"""

from __future__ import annotations

import re
import secrets
from urllib.parse import parse_qs, urlparse

from sqlalchemy import select
from sqlalchemy.orm import Session as DB

from app.core.db import utcnow
from app.core.errors import AppError, Conflict, NotFound
from app.core.i18n import pick
from app.models import LessonPurchase, Service, User
from app.models.enums import ActorType as A
from app.services.audit import audit
from app.services.notifications import notify_admins, notify_customer
from app.services.pricing import format_money

PENDING, PAID, CANCELLED = "PENDING", "PAID", "CANCELLED"
_ID = re.compile(r"^[A-Za-z0-9_-]{11}$")
_YT_HOSTS = {"youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be", "www.youtu.be", "youtube-nocookie.com", "www.youtube-nocookie.com"}


def youtube_id(url: str) -> str:
    """The 11-character video id from a YouTube link (watch, youtu.be, shorts, embed, live), or raise."""
    raw = (url or "").strip()
    if _ID.match(raw):
        return raw
    try:
        u = urlparse(raw if "://" in raw else f"https://{raw}")
    except ValueError:
        u = None
    vid = ""
    if u and u.scheme in ("http", "https") and (u.hostname or "").lower() in _YT_HOSTS:
        host = (u.hostname or "").lower()
        parts = [p for p in u.path.split("/") if p]
        if host.endswith("youtu.be"):
            vid = parts[0] if parts else ""
        elif parts[:1] == ["watch"]:
            vid = (parse_qs(u.query).get("v") or [""])[0]
        elif len(parts) >= 2 and parts[0] in ("shorts", "embed", "live", "v"):
            vid = parts[1]
    if not _ID.match(vid):
        raise AppError("Paste a YouTube video link", code="INVALID_VIDEO_URL", details={"field": "video_url"})
    return vid


def has_lesson(s: Service) -> bool:
    return bool(s.lesson_video_id and s.lesson_price_minor and s.lesson_price_minor > 0)


def lesson_currency(s: Service) -> str:
    return s.pricing.currency if s.pricing else "UZS"


def lesson_public(s: Service) -> dict | None:
    """What anyone may see about a service's lesson: never the video id."""
    if not has_lesson(s):
        return None
    return {"price_minor": s.lesson_price_minor, "currency": lesson_currency(s), "minutes": s.lesson_minutes}


def purchase_out(p: LessonPurchase, lang: str, *, staff: bool = False) -> dict:
    s = p.service
    out = {
        "id": p.id, "reference": p.reference, "status": p.status, "price_minor": p.price_minor, "currency": p.currency,
        "created_at": p.created_at.isoformat() if p.created_at else None, "paid_at": p.paid_at.isoformat() if p.paid_at else None,
        "service": {"slug": s.slug, "name": pick(s.name, lang), "minutes": s.lesson_minutes, "mode": s.service_mode or "ONLINE"},
        # the video is unlocked by a confirmed payment only
        "video_id": s.lesson_video_id if (p.status == PAID and s.lesson_video_id) else None,
    }
    if staff:
        out["user_id"] = p.user_id
    return out


def _new_reference(db: DB) -> str:
    for _ in range(10):
        ref = "L-" + "".join(secrets.choice("ABCDEFGHJKLMNPQRSTUVWXYZ23456789") for _ in range(6))
        if not db.scalar(select(LessonPurchase.id).where(LessonPurchase.reference == ref)):
            return ref
    raise Conflict("Please try again", code="LESSON_REFERENCE_BUSY")


def buy(db: DB, user: User, slug: str, *, ip: str | None) -> LessonPurchase:
    """Start (or return the existing) purchase of a service's lesson. Nothing is charged here: payment is a manual transfer."""
    s = db.scalar(select(Service).where(Service.slug == slug))
    if s is None or s.archived_at is not None or not s.is_active or not has_lesson(s):
        raise NotFound("This video lesson is not available", code="LESSON_NOT_AVAILABLE")
    if user.is_staff:
        raise Conflict("Staff accounts cannot buy lessons", code="FORBIDDEN_FOR_OWNER")
    existing = db.scalar(select(LessonPurchase).where(LessonPurchase.user_id == user.id, LessonPurchase.service_id == s.id,
                                                      LessonPurchase.status.in_((PENDING, PAID))).order_by(LessonPurchase.id.desc()))
    if existing:
        return existing
    p = LessonPurchase(reference=_new_reference(db), user_id=user.id, service_id=s.id, price_minor=s.lesson_price_minor,
                       currency=lesson_currency(s), status=PENDING)
    p.service = s
    db.add(p)
    db.flush()
    audit(db, "lesson.purchase_started", actor_id=user.id, actor_type=A.CUSTOMER, entity_type="lesson_purchase", entity_id=p.id, ip=ip,
          data={"service_id": s.id, "price_minor": p.price_minor})
    name = user.profile.full_name if user.profile and user.profile.full_name else f"#{user.id}"
    notify_admins(db, "lesson.purchase_started", key_suffix=str(p.id), title="NEW VIDEO LESSON PURCHASE",
                  lines=[("Lesson", pick(s.name, "uz")), ("Customer", name), ("Amount", format_money(p.price_minor, p.currency)), ("Reference", p.reference)])
    return p


def confirm(db: DB, p: LessonPurchase, admin: User, *, ip: str | None) -> LessonPurchase:
    if p.status == PAID:
        return p
    if p.status != PENDING:
        raise Conflict("Only a waiting purchase can be confirmed", code="INVALID_STATE")
    p.status, p.paid_at, p.confirmed_by_id = PAID, utcnow(), admin.id
    audit(db, "lesson.purchase_confirmed", actor_id=admin.id, actor_type=A.ADMIN, entity_type="lesson_purchase", entity_id=p.id, ip=ip,
          data={"price_minor": p.price_minor, "currency": p.currency})
    customer = db.get(User, p.user_id)
    if customer:
        lang = customer.profile.language if customer.profile else "uz"
        notify_customer(db, customer, "lesson.unlocked", key_suffix=str(p.id), title_key="n.lesson.unlocked.title", body_key="n.lesson.unlocked.body",
                        params={"lesson": pick(p.service.name, lang)}, link=f"/dashboard/lessons/{p.id}")
    return p


def cancel(db: DB, p: LessonPurchase, actor: User, *, staff: bool, ip: str | None) -> LessonPurchase:
    if p.status == CANCELLED:
        return p
    if p.status != PENDING:
        raise Conflict("A paid lesson cannot be cancelled here", code="INVALID_STATE")
    p.status, p.cancelled_at = CANCELLED, utcnow()
    audit(db, "lesson.purchase_cancelled", actor_id=actor.id, actor_type=A.ADMIN if staff else A.CUSTOMER, entity_type="lesson_purchase", entity_id=p.id, ip=ip)
    return p
