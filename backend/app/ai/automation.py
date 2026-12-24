"""AI automation around the pipeline: auto-start, automatic delivery and recommended service setup.

Settings (Admin -> AI):
  ai.auto_start          start the AI as soon as an AI-eligible order is queued (paid)
  ai.auto_start_custom   also for custom orders without a catalog service (the router decides)
  ai.delivery_mode       REVIEW      every result is approved by a person (default)
                         AUTO        results that pass every check are delivered automatically
                         PER_SERVICE only services with "auto deliver" switched on
  ai.self_fix_rounds     how many times the AI may correct its own result after a failed check

Automatic delivery never skips payment rules: unpaid balances are requested first and the
files are released by the verified payment path (release_if_auto).
"""

from __future__ import annotations

from sqlalchemy import event, select
from sqlalchemy.orm import Session as DB

from app.ai.capabilities import CAPABILITIES, RECOMMENDED
from app.core.db import utcnow
from app.core.errors import AppError
from app.core.logging import get_logger
from app.models import AIExecution, AIExecutionStep, Attachment, Deliverable, Order, Service
from app.models.enums import ActorType as A
from app.models.enums import AIExecutionStatus as X
from app.models.enums import AttachmentPurpose
from app.models.enums import OrderStatus as S
from app.services.audit import audit
from app.services.notifications import notify_admins
from app.services.settings_service import get_setting

log = get_logger("ai.automation")
DELIVERY_MODES = ("REVIEW", "AUTO", "PER_SERVICE")


# ----------------------------------------------------------------------------- auto start
def _enqueue_after_commit(db: DB, execution_id: int) -> None:
    def _go(_session):
        from app.tasks.jobs import run_ai_execution

        try:
            run_ai_execution.delay(execution_id)
        except Exception:  # the recover_stuck_ai job re-enqueues PENDING executions
            log.exception("could not enqueue AI execution %s", execution_id)

    event.listen(db, "after_commit", _go, once=True)


def maybe_auto_start(db: DB, order: Order) -> AIExecution | None:
    """Called right after an order becomes QUEUED. Never raises: on any problem the order simply stays queued for a person."""
    if order.status != S.QUEUED or order.is_local:
        return None
    if not get_setting(db, "ai.enabled") or not get_setting(db, "ai.auto_start"):
        return None
    svc = db.get(Service, order.service_id) if order.service_id else None
    if svc is not None and not svc.ai_eligible:
        return None
    if svc is None and not get_setting(db, "ai.auto_start_custom"):
        return None
    from app.ai.pipeline import start_execution

    try:
        with db.begin_nested():
            ex = start_execution(db, order, None)
    except AppError as e:
        log.info("auto-start skipped for order %s: %s", order.id, e)
        return None
    _enqueue_after_commit(db, ex.id)
    return ex


# ------------------------------------------------------------------------ auto delivery
def _output_attachments(db: DB, ex: AIExecution) -> list[Attachment]:
    ids = [f["attachment_id"] for s in db.scalars(select(AIExecutionStep).where(AIExecutionStep.execution_id == ex.id, AIExecutionStep.stage.in_(["EXECUTOR", "FIX"])))
           for f in (s.detail or {}).get("files", [])]
    if not ids:
        return []
    return list(db.scalars(select(Attachment).where(Attachment.id.in_(ids), Attachment.deleted_at.is_(None), Attachment.purpose == AttachmentPurpose.AI_OUTPUT)))


def auto_delivery_allowed(db: DB, order: Order) -> bool:
    mode = get_setting(db, "ai.delivery_mode")
    if mode == "AUTO":
        return True
    if mode == "PER_SERVICE" and order.service_id:
        svc = db.get(Service, order.service_id)
        return bool(svc and svc.ai_auto_deliver)
    return False


def try_auto_deliver(db: DB, ex: AIExecution, order: Order, report: dict) -> bool:
    from app.ai.pipeline import passed
    from app.services import orders as order_service

    if order.is_local or order.status != S.AI_REVIEW_REQUIRED or not auto_delivery_allowed(db, order):
        return False
    if order.refunded_minor > 0:  # money went back (e.g. the provider reversed the deposit): a person decides
        report["auto_delivery"] = "skipped: a payment for this order was refunded or reversed"
        ex.validation_report = dict(report)
        return False
    if not passed(report):
        # a new dict, not an in-place change: the session keeps `report` as the saved value and would see no difference
        ex.validation_report = {**report, "auto_delivery": "skipped: checks did not pass, a person must review"}
        return False
    atts = _output_attachments(db, ex)
    if not atts:
        return False
    now = utcnow()
    for att in atts:
        att.purpose = AttachmentPurpose.DELIVERABLE
        db.add(Deliverable(order_id=order.id, attachment_id=att.id, title=att.original_name, source="AI", ai_execution_id=ex.id, approved_by_id=None,
                           approved_at=now, revision_round=order.revision_count))
    ex.status = X.APPROVED
    order.ai_status = X.APPROVED
    ex.validation_report = {**report, "auto_delivery": "approved automatically (all checks passed)"}
    db.flush()
    audit(db, "ai.auto_approved", actor_type=A.AI, entity_type="ai_execution", entity_id=ex.id, data={"order_id": order.id, "files": len(atts)})
    order_service.complete_work(db, order, None, ip=None)
    released = 0
    if order.status == S.READY_FOR_DELIVERY:
        released = order_service.release_delivery(db, order, None, ip=None)
    notify_admins(db, "ai.auto_delivered", key_suffix=str(ex.id), title="AI RESULT DELIVERED AUTOMATICALLY",
                  lines=[("Order", f"#{order.order_number}"), ("Files", str(len(atts))), ("Status", order.status)], order=order)
    log.info("order %s auto-approved (%s files, %s released)", order.id, len(atts), released)
    return True


def release_if_auto(db: DB, order: Order) -> int:
    """After the final payment: release automatically approved AI deliverables without waiting for a person."""
    from app.services import orders as order_service

    if order.status != S.READY_FOR_DELIVERY or order.is_local or order.refunded_minor > 0:
        return 0
    pending = db.scalars(select(Deliverable).where(Deliverable.order_id == order.id, Deliverable.approved_at.is_not(None), Deliverable.released_at.is_(None))).all()
    if not pending or any(d.source != "AI" or d.approved_by_id is not None for d in pending):
        return 0
    try:
        with db.begin_nested():
            return order_service.release_delivery(db, order, None, ip=None)
    except AppError as e:
        log.info("auto release skipped for order %s: %s", order.id, e)
        return 0


# --------------------------------------------------------------- recommended services
def enable_recommended(db: DB) -> list[dict]:
    """Switch AI on for catalog services the AI can genuinely deliver (online, file-based work)."""
    changed = []
    for svc in db.scalars(select(Service).where(Service.slug.in_(list(RECOMMENDED)), Service.archived_at.is_(None))):
        if svc.service_mode not in (None, "ONLINE"):
            continue
        cap = RECOMMENDED[svc.slug]
        if cap not in CAPABILITIES or (svc.ai_eligible and svc.ai_capability == cap):
            continue
        svc.ai_eligible, svc.ai_capability = True, cap
        changed.append({"slug": svc.slug, "capability": cap})
    return changed
