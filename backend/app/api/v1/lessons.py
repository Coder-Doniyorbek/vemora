"""Customer video lessons. Every query is scoped to the signed-in customer (IDOR-safe)."""

from __future__ import annotations

from fastapi import APIRouter, Depends
from pydantic import Field
from sqlalchemy import select
from sqlalchemy.orm import Session as DB

from app.api.deps import Auth, RequestCtx, get_auth, get_ctx, get_db
from app.core.errors import NotFound
from app.core.i18n import pick
from app.models import LessonPurchase
from app.schemas.inputs import Strict
from app.security.rate_limit import enforce
from app.services import lessons as svc
from app.services.settings_service import get_setting

router = APIRouter(prefix="/lessons", tags=["lessons"])


class BuyIn(Strict):
    service_slug: str = Field(pattern=r"^[a-z0-9-]{2,120}$")


def _lang(auth: Auth) -> str:
    return auth.user.profile.language if auth.user.profile else "uz"


def _out(db: DB, auth: Auth, p: LessonPurchase) -> dict:
    """Purchase as the customer sees it; while it waits for payment, with the owner's transfer instructions."""
    out = svc.purchase_out(p, _lang(auth))
    out["instructions"] = None
    if p.status == svc.PENDING and get_setting(db, "payments.manual_enabled"):
        out["instructions"] = pick(get_setting(db, "payments.manual_instructions") or {}, _lang(auth)) or None
    return out


def _mine(db: DB, auth: Auth, pid: int) -> LessonPurchase:
    p = db.get(LessonPurchase, pid)
    if p is None or p.user_id != auth.user.id:
        raise NotFound("Lesson not found")
    return p


@router.get("")
def my_lessons(db: DB = Depends(get_db), auth: Auth = Depends(get_auth)):
    rows = db.scalars(select(LessonPurchase).where(LessonPurchase.user_id == auth.user.id, LessonPurchase.status != svc.CANCELLED)
                      .order_by(LessonPurchase.id.desc()).limit(100)).all()
    return {"items": [svc.purchase_out(p, _lang(auth)) for p in rows]}


@router.post("", status_code=201)
def buy(body: BuyIn, db: DB = Depends(get_db), auth: Auth = Depends(get_auth), ctx: RequestCtx = Depends(get_ctx)):
    enforce(f"lesson-buy:{auth.user.id}", 20, 3600)
    p = svc.buy(db, auth.user, body.service_slug, ip=ctx.ip)
    db.commit()
    return _out(db, auth, p)


@router.get("/{pid}")
def lesson(pid: int, db: DB = Depends(get_db), auth: Auth = Depends(get_auth)):
    return _out(db, auth, _mine(db, auth, pid))


@router.post("/{pid}/cancel")
def cancel(pid: int, db: DB = Depends(get_db), auth: Auth = Depends(get_auth), ctx: RequestCtx = Depends(get_ctx)):
    p = svc.cancel(db, _mine(db, auth, pid), auth.user, staff=False, ip=ctx.ip)
    db.commit()
    return _out(db, auth, p)
