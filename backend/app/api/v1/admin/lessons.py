"""Admin: video lessons on services and confirming customers' lesson payments."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Query
from pydantic import Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session as DB

from app.api.deps import Auth, RequestCtx, get_ctx, get_db, require
from app.api.v1.admin.people import contact_fields, telegram_links
from app.core.errors import AppError, NotFound
from app.models import LessonPurchase, Service, User
from app.models.enums import ActorType as A
from app.schemas.inputs import Strict
from app.services import lessons as svc
from app.services.audit import audit

router = APIRouter(prefix="/admin", tags=["admin:lessons"])


class LessonIn(Strict):
    video_url: str | None = Field(None, max_length=300)  # empty / null removes the lesson
    price_minor: int | None = Field(None, gt=0, le=10_000_000_00)
    minutes: int | None = Field(None, ge=1, le=600)


@router.put("/services/{sid}/lesson")
def set_lesson(sid: int, body: LessonIn, db: DB = Depends(get_db), auth: Auth = Depends(require("services.manage")), ctx: RequestCtx = Depends(get_ctx)):
    s = db.get(Service, sid)
    if s is None:
        raise NotFound("Service not found")
    if body.video_url:
        s.lesson_video_id = svc.youtube_id(body.video_url)
        if not body.price_minor:
            raise AppError("Set a price for the lesson", code="INVALID_PRICING", details={"field": "price_minor"})
        s.lesson_price_minor, s.lesson_minutes = body.price_minor, body.minutes
    else:
        s.lesson_video_id = s.lesson_price_minor = s.lesson_minutes = None
    audit(db, "service.lesson_updated", actor_id=auth.user.id, actor_type=A.ADMIN, entity_type="service", entity_id=s.id, ip=ctx.ip,
          data={"has_lesson": svc.has_lesson(s), "price_minor": s.lesson_price_minor})
    db.commit()
    return {"video_id": s.lesson_video_id, "price_minor": s.lesson_price_minor, "minutes": s.lesson_minutes}


@router.get("/lessons")
def purchases(status: str | None = Query(None, pattern="^(PENDING|PAID|CANCELLED)$"), db: DB = Depends(get_db), auth: Auth = Depends(require("finance.view"))):
    stmt = select(LessonPurchase).order_by(LessonPurchase.id.desc()).limit(200)
    if status:
        stmt = stmt.where(LessonPurchase.status == status)
    rows = db.scalars(stmt).all()
    users = {u.id: u for u in db.scalars(select(User).where(User.id.in_({p.user_id for p in rows})))} if rows else {}
    tg = telegram_links(db, list(users))
    items = []
    for p in rows:
        u = users.get(p.user_id)
        out = svc.purchase_out(p, "uz", staff=True)
        out["customer"] = {"id": p.user_id, "email": u.email if u else "", "full_name": (u.profile.full_name if u and u.profile else "") or "",
                           **(contact_fields(u, tg) if u else {})}
        items.append(out)
    counts = dict(db.execute(select(LessonPurchase.status, func.count()).group_by(LessonPurchase.status)).all())
    return {"items": items, "counts": {k: counts.get(k, 0) for k in (svc.PENDING, svc.PAID, svc.CANCELLED)}}


def _get(db: DB, pid: int) -> LessonPurchase:
    p = db.get(LessonPurchase, pid)
    if p is None:
        raise NotFound("Lesson purchase not found")
    return p


@router.post("/lessons/{pid}/confirm")
def confirm(pid: int, db: DB = Depends(get_db), auth: Auth = Depends(require("finance.manage")), ctx: RequestCtx = Depends(get_ctx)):
    p = svc.confirm(db, _get(db, pid), auth.user, ip=ctx.ip)
    db.commit()
    return svc.purchase_out(p, "uz", staff=True)


@router.post("/lessons/{pid}/cancel")
def cancel(pid: int, db: DB = Depends(get_db), auth: Auth = Depends(require("finance.manage")), ctx: RequestCtx = Depends(get_ctx)):
    p = svc.cancel(db, _get(db, pid), auth.user, staff=True, ip=ctx.ip)
    db.commit()
    return svc.purchase_out(p, "uz", staff=True)
