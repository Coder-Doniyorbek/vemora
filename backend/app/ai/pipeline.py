"""AI task execution pipeline: Router -> Planner -> Executor -> Validator -> (Fix -> Validator)* -> review / delivery, or Fallback.

Runs in the background worker. Each stage commits an AIExecutionStep so the admin can follow
real progress. Any failure transfers the order to MANUAL_PROCESSING with the reason preserved
(rule 10: failed AI jobs never silently disappear).

* Inputs: order text, service answers, text files, PDF/DOCX/XLSX/PPTX (text extracted), images
  (sent to the vision model) and audio/video (transcribed) supplied by the customer.
* The executor writes ONE deliverable per model call (long outputs are continued automatically),
  so large documents and multi-file projects are not squeezed into a single answer.
* Office files are rendered by the platform from Markdown/JSON (app.ai.documents).
* If the checks fail, the model gets the problems back and fixes the files (ai.self_fix_rounds).
* The run ends at REVIEW_REQUIRED. Only if the administrator enabled automatic delivery
  (Admin -> AI) and every check passed is the result released without a person (app.ai.automation).
"""

from __future__ import annotations

import csv
import io
import json
import re
from decimal import Decimal

from sqlalchemy import func, select
from sqlalchemy.orm import Session as DB

from app.ai import documents, manager, prompts, sandbox
from app.ai.capabilities import (AUDIO_INPUT_EXT, CAPABILITIES, IMAGE_INPUT_MIME, MAX_IMAGE_BYTES, MAX_INPUT_CHARS, MAX_INPUT_IMAGES, TEXT_INPUT_EXT,
                                 TEXT_INPUT_MIME, Capability, get_capability)
from app.ai.providers.base import AIProviderError, ImagePart
from app.core.db import utcnow
from app.core.errors import AppError, ConfigurationRequired, Conflict
from app.core.i18n import pick
from app.core.logging import get_logger
from app.models import AIExecution, AIExecutionStep, Attachment, Order, OrderEvent, Service, User
from app.models.enums import ActorType as A
from app.models.enums import AIExecutionStatus as X
from app.models.enums import AttachmentPurpose, ExecutionMethod
from app.models.enums import OrderStatus as S
from app.services import order_state
from app.services.audit import audit
from app.services.notifications import notify_admins
from app.services.settings_service import get_setting
from app.storage.backends import get_storage

log = get_logger("ai.pipeline")
SAFE_NAME = re.compile(r"^[A-Za-z0-9_\-]+(/[A-Za-z0-9_\-]+)?\.[A-Za-z0-9]{1,8}$")
LANG_NAME = {"uz": "Uzbek (Latin script)", "en": "English", "ru": "Russian"}


class StageFailure(Exception):
    def __init__(self, stage: str, reason: str):
        super().__init__(reason)
        self.stage = stage
        self.reason = reason


class Cancelled(Exception):
    pass


# ---------------------------------------------------------------------------------- start
def start_execution(db: DB, order: Order, admin: User | None, *, capability: str | None = None, instructions: str | None = None, ip: str | None = None) -> AIExecution:
    if not get_setting(db, "ai.enabled"):
        raise ConfigurationRequired("AI processing is disabled in the AI Control Center")
    manager.resolve_model(db, "executor")
    if order.status not in (S.QUEUED, S.MANUAL_PROCESSING, S.REVISION_REQUESTED, S.AI_REVIEW_REQUIRED):
        raise Conflict("AI can only be started for queued or in-progress orders", code="INVALID_STATE")
    svc = db.get(Service, order.service_id) if order.service_id else None
    cap = capability or (svc.ai_capability if svc and svc.ai_eligible else None)
    if cap is not None and cap not in CAPABILITIES:
        raise AppError("Unknown AI capability", code="UNKNOWN_CAPABILITY")
    if svc and not svc.ai_eligible and not capability:
        raise Conflict("This service is not enabled for AI processing", code="AI_NOT_ELIGIBLE")
    previous = db.scalar(select(func.count()).select_from(AIExecution).where(AIExecution.order_id == order.id)) or 0
    max_retries = int(get_setting(db, "ai.max_retries"))
    if previous > max_retries + 3:  # hard ceiling on attempts per order (initial + retries + revisions)
        raise Conflict("Maximum number of AI attempts for this order reached", code="AI_ATTEMPTS_EXCEEDED")
    if manager.executions_today(db) >= int(get_setting(db, "ai.max_executions_per_day")):
        raise Conflict("Daily AI execution limit reached", code="AI_DAILY_LIMIT")
    try:
        manager.check_budget(db)
    except manager.BudgetExceeded as e:
        raise Conflict(str(e), code="AI_BUDGET_EXCEEDED") from None

    ex = AIExecution(order_id=order.id, attempt=previous + 1, status=X.PENDING, capability=cap, revision_instructions=(instructions or "")[:8000] or None,
                     triggered_by_id=admin.id if admin else None)
    db.add(ex)
    db.flush()
    order_state.transition(db, order, S.AI_PROCESSING, actor_type=A.ADMIN if admin else A.SYSTEM, actor_id=admin.id if admin else None, ip=ip,
                           data={"execution_id": ex.id}, message="Processing started")
    order.execution_method = ExecutionMethod.AI
    order.ai_status = X.PENDING
    audit(db, "ai.execution_started", actor_id=admin.id if admin else None, actor_type=A.ADMIN if admin else A.SYSTEM, entity_type="ai_execution", entity_id=ex.id, ip=ip, data={"order_id": order.id, "capability": cap})
    notify_admins(db, "ai.started", key_suffix=str(ex.id), title="AI EXECUTION STARTED", lines=[("Order", f"#{order.order_number}"), ("Attempt", str(ex.attempt)), ("Capability", cap or "auto")], order=order)
    return ex


# ------------------------------------------------------------------------------- helpers
def _step(db: DB, ex: AIExecution, stage: str, status: str, summary: str, detail: dict | None = None) -> None:
    seq = (db.scalar(select(func.max(AIExecutionStep.seq)).where(AIExecutionStep.execution_id == ex.id)) or 0) + 1
    db.add(AIExecutionStep(execution_id=ex.id, seq=seq, stage=stage, status=status, summary=summary[:2000], detail=detail or {}, created_at=utcnow()))


def _check_cancel(db: DB, ex: AIExecution) -> None:
    db.refresh(ex, ["cancel_requested"])
    order = db.get(Order, ex.order_id)
    db.refresh(order, ["status"])
    if ex.cancel_requested or order.status != S.AI_PROCESSING:
        raise Cancelled()


def _gather_inputs(db: DB, order: Order, ex: AIExecution, *, transcribe: bool = False) -> tuple[str, list[ImagePart], bool]:
    """Returns (task text wrapped as untrusted data, images for the vision model, whether audio was transcribed)."""
    parts = [f"Title: {order.title}", f"Description:\n{order.description}"]
    if order.requirements:
        parts.append("Answers to service questions:\n" + "\n".join(f"- {k}: {v}" for k, v in order.requirements.items()))
    budget = MAX_INPUT_CHARS - sum(len(p) for p in parts)
    images: list[ImagePart] = []
    transcribed = False
    atts = db.scalars(select(Attachment).where(Attachment.order_id == order.id, Attachment.purpose.in_([AttachmentPurpose.ORDER_INPUT, AttachmentPurpose.MESSAGE]),
                                               Attachment.deleted_at.is_(None)).order_by(Attachment.id))
    storage = get_storage()
    for a in atts:
        ext = documents.ext_of(a.original_name)
        label = f"File {a.original_name}"
        try:
            if (a.mime_type in TEXT_INPUT_MIME or ext in TEXT_INPUT_EXT) and budget > 500:
                with storage.open(a.storage_key) as fh:
                    text = fh.read(min(budget, 300_000)).decode("utf-8", errors="replace")
                parts.append(f"{label}:\n{text[:budget]}")
                budget -= len(text)
            elif ext in documents.READABLE_EXTENSIONS and budget > 500:
                with storage.open(a.storage_key) as fh:
                    data = fh.read(30 * 1024 * 1024)
                text = documents.extract_text(a.original_name, data, limit=budget)
                parts.append(f"{label} (text extracted from {ext.upper()}):\n{text}")
                budget -= len(text)
            elif a.mime_type in IMAGE_INPUT_MIME and len(images) < MAX_INPUT_IMAGES and a.size_bytes <= MAX_IMAGE_BYTES:
                with storage.open(a.storage_key) as fh:
                    images.append(ImagePart(a.mime_type, fh.read(MAX_IMAGE_BYTES + 1), a.original_name))
                parts.append(f"{label} is an image; it is attached for you to look at (image #{len(images)}).")
            elif ext in AUDIO_INPUT_EXT and transcribe:
                with storage.open(a.storage_key) as fh:
                    data = fh.read(26 * 1024 * 1024)
                tr = manager.transcribe(db, data=data, filename=a.original_name, language=None, execution=ex, order_id=order.id)
                srt = documents.segments_to_srt(tr.segments) if tr.segments else ""
                parts.append(f"{label} (audio transcribed automatically):\nTranscript:\n{tr.text}\n\nTimed transcript (SRT):\n{srt[:max(budget - len(tr.text), 0)]}")
                budget -= len(tr.text) + len(srt)
                transcribed = True
            elif ext in AUDIO_INPUT_EXT:
                parts.append(f"{label} is an audio/video recording ({a.mime_type}); it will be transcribed if the task needs it.")
            else:
                parts.append(f"{label} ({a.mime_type}) is attached but cannot be read by the AI.")
        except (ValueError, AIProviderError) as exc:
            parts.append(f"{label} could not be read automatically: {exc}")
    revision_notes = db.scalars(select(OrderEvent.message).where(OrderEvent.order_id == order.id, OrderEvent.to_status == S.REVISION_REQUESTED).order_by(OrderEvent.id.desc()).limit(1)).first()
    body = prompts.wrap_untrusted("customer_order", "\n\n".join(parts))
    if revision_notes:
        body += "\n\n" + prompts.wrap_untrusted("customer_revision_request", revision_notes)
    if ex.revision_instructions:
        body += f"\n\nAdministrator instructions (trusted):\n{ex.revision_instructions}"
    return body, images, transcribed


def _catalog(db: DB) -> str:
    rows = db.scalars(select(Service).where(Service.is_active.is_(True), Service.archived_at.is_(None)).limit(200))
    return "; ".join(f"{s.slug}: {pick(s.name, 'en')}" for s in rows)


def _check_name(cap: Capability, name: str, stage: str) -> str:
    name = str(name or "").strip()
    if not SAFE_NAME.match(name) or ".." in name:
        raise StageFailure(stage, f"Unsafe file name rejected: {name[:80]}")
    if documents.ext_of(name) not in cap.output_extensions:
        raise StageFailure(stage, f"File type not allowed for this capability: {name}")
    return name


def _deliverables(cap: Capability, plan: dict) -> list[dict]:
    items = plan.get("deliverables")
    if not isinstance(items, list) or not items:
        raise StageFailure("PLANNER", "The plan lists no deliverable files")
    if len(items) > cap.max_files:
        raise StageFailure("PLANNER", f"Too many files ({len(items)} > {cap.max_files})")
    out, seen = [], set()
    for d in items:
        if not isinstance(d, dict):
            raise StageFailure("PLANNER", "Malformed deliverable entry")
        name = _check_name(cap, d.get("filename"), "PLANNER")
        if name.lower() in seen:
            continue
        seen.add(name.lower())
        out.append({"filename": name, "description": str(d.get("description") or "")[:2000]})
    return out


def _sanitize_files(cap: Capability, files: object) -> dict[str, str]:
    """Validation of a {filename: content} list (kept for callers that hand over whole file sets)."""
    if not isinstance(files, list) or not files:
        raise StageFailure("EXECUTOR", "The model returned no files")
    if len(files) > cap.max_files:
        raise StageFailure("EXECUTOR", f"Too many files ({len(files)} > {cap.max_files})")
    out: dict[str, str] = {}
    for f in files:
        if not isinstance(f, dict):
            raise StageFailure("EXECUTOR", "Malformed file entry")
        name, content = _check_name(cap, f.get("filename"), "EXECUTOR"), f.get("content")
        if not isinstance(content, str) or len(content.encode()) > cap.max_file_bytes:
            raise StageFailure("EXECUTOR", f"File too large or invalid: {name}")
        out[name] = content
    return out


def _strip_fences(text: str) -> str:
    t = text.strip("\n")
    s = t.strip()
    if s.startswith("```") and s.endswith("```") and s.count("\n") >= 1:
        s = s[s.index("\n") + 1:]
        s = s[: s.rstrip().rfind("```")].rstrip("\n")
        return s + "\n"
    return t + ("\n" if not t.endswith("\n") else "")


def _format_rule(ext: str) -> str:
    return prompts.FORMAT_RULES.get(ext, "Write the complete content of this source file, ready to run.")


def _context_of(cap: Capability, produced: dict[str, str]) -> str:
    """Already written files, so later files stay consistent (imports, names, numbers)."""
    if not produced:
        return ""
    code_like = cap.key in ("code_generation", "web_development")
    budget, out = 40_000 if code_like else 8_000, []
    for n, c in produced.items():
        take = c if code_like else c[:1500]
        if budget <= 0:
            out.append(f"=== {n} === (written; omitted for length)")
            continue
        out.append(f"=== {n} ===\n{take[:budget]}")
        budget -= len(take)
    return "\n\nFiles already written for this order (keep everything consistent with them):\n" + prompts.wrap_untrusted("generated_output", "\n\n".join(out))


def _write_file(db: DB, ex: AIExecution, order: Order, cap: Capability, d: dict, *, task_input: str, plan: dict, produced: dict[str, str], language: str,
                images: list[ImagePart], issues: list[str] | None = None, previous: str | None = None) -> tuple[str, bytes]:
    name = d["filename"]
    ext = documents.ext_of(name)
    tmpl = prompts.FIXER if issues else prompts.FILE_WRITER
    system = tmpl.format(capability=cap.key, filename=name, description=d.get("description") or name, format_rule=_format_rule(ext), language=language)
    user = task_input + "\n\nApproved plan (trusted, produced by the planner):\n" + json.dumps(plan, ensure_ascii=False)[:20000] + _context_of(cap, {k: v for k, v in produced.items() if k != name})
    if issues:
        user += ("\n\nYour previous version of " + name + ":\n" + prompts.wrap_untrusted("generated_output", (previous or "")[:60_000])
                 + "\n\nProblems found by the quality check (fix all of them):\n" + "\n".join(f"- {i}" for i in issues[:30]))
    error = None
    for attempt in range(2):
        prompt = user if error is None else user + f"\n\nYour last output could not be converted into a {ext.upper()} file: {error}\nReturn a corrected, valid version."
        res = manager.call_long(db, purpose="executor", system=system, user=prompt, execution=ex, order_id=order.id, images=images or None)
        content = _strip_fences(res.text)
        if not content.strip():
            raise StageFailure("EXECUTOR", f"The model returned an empty file: {name}")
        if len(content.encode()) > cap.max_file_bytes:
            raise StageFailure("EXECUTOR", f"File too large: {name}")
        try:
            return content, documents.render(name, content)
        except documents.RenderError as e:
            error = str(e)
            log.warning("render failed for %s (attempt %s): %s", name, attempt + 1, error)
    raise StageFailure("EXECUTOR", f"Could not build {name}: {error}")


def deterministic_checks(cap: Capability, files: dict[str, str]) -> list[dict]:
    results: list[dict] = []
    for v in cap.validators:
        if v == "non_empty":
            empty = [n for n, c in files.items() if not c.strip()]
            results.append({"check": "non_empty", "passed": not empty, "detail": f"Empty files: {empty}" if empty else "All files have content"})
        elif v == "min_length":
            total = sum(len(c) for c in files.values())
            results.append({"check": "min_length", "passed": total >= 50, "detail": f"{total} characters"})
        elif v == "python_syntax":
            import ast

            bad = []
            for n, c in files.items():
                if n.endswith(".py"):
                    try:
                        ast.parse(c)  # parse only; never executed here
                    except SyntaxError as e:
                        bad.append(f"{n}:{e.lineno}: {e.msg}")
            results.append({"check": "python_syntax", "passed": not bad, "detail": "; ".join(bad) or "OK"})
        elif v == "json_parses":
            bad = []
            for n, c in files.items():
                if n.endswith(".json"):
                    try:
                        json.loads(c)
                    except json.JSONDecodeError as e:
                        bad.append(f"{n}: {e.msg}")
            results.append({"check": "json_parses", "passed": not bad, "detail": "; ".join(bad) or "OK"})
        elif v == "csv_or_json_parses":
            bad = []
            for n, c in files.items():
                try:
                    if n.endswith(".json"):
                        json.loads(c)
                    elif n.endswith(".csv"):
                        rows = list(csv.reader(io.StringIO(c)))
                        if not rows:
                            raise ValueError("no rows")
                except (ValueError, csv.Error) as e:
                    bad.append(f"{n}: {e}")
            results.append({"check": "csv_or_json_parses", "passed": not bad, "detail": "; ".join(bad) or "OK"})
        elif v == "sandbox_python":
            py = {n: c for n, c in files.items() if n.endswith(".py")}
            if py:
                r = sandbox.run_python_compile_check(py)
                results.append({"check": "sandbox_python", "passed": r["status"] in ("PASSED", "SKIPPED"), "skipped": r["status"] == "SKIPPED", "detail": r})
    return results


def _validate(db: DB, ex: AIExecution, order: Order, cap: Capability, task_input: str, files: dict[str, str], images: list[ImagePart]) -> tuple[dict, dict[str, list[str]]]:
    """Deterministic checks + strict AI review. Returns (report, problems per file)."""
    checks = deterministic_checks(cap, files)
    file_dump = "\n\n".join(f"=== {n} ===\n{c[:15000]}" for n, c in files.items())
    res = manager.call(db, purpose="validator", system=prompts.VALIDATOR, user=task_input + "\n\nProduced files:\n" + prompts.wrap_untrusted("generated_output", file_dump),
                       execution=ex, order_id=order.id, max_tokens=3000, images=images or None, json_mode=True)
    try:
        review = manager.parse_json(res.text)
    except (ValueError, json.JSONDecodeError):
        review = {"overall_pass": False, "issues": ["Validator output unparseable"], "requirements": []}
    per_file: dict[str, list[str]] = {}
    flat: list[str] = []
    for it in review.get("issues") or []:
        if isinstance(it, dict):
            f, p = str(it.get("file") or ""), str(it.get("problem") or "")
            flat.append(f"{f}: {p}" if f else p)
            per_file.setdefault(f if f in files else "*", []).append(p)
        else:
            flat.append(str(it))
            per_file.setdefault("*", []).append(str(it))
    for c in checks:
        if not c["passed"]:
            detail = c["detail"] if isinstance(c["detail"], str) else json.dumps(c["detail"])[:500]
            hit = [n for n in files if n in detail]
            for n in hit or ["*"]:
                per_file.setdefault(n, []).append(f"{c['check']} failed: {detail}")
    review["issues"] = flat
    reqs = review.get("requirements") or []
    met = sum(1 for r in reqs if isinstance(r, dict) and r.get("met"))
    report = {
        "deterministic_checks": checks,
        "deterministic_passed": all(c["passed"] for c in checks),
        "ai_requirement_review": review,
        "ai_overall_pass": review.get("overall_pass") is True,
        "requirements_met": f"{met}/{len(reqs)}" if reqs else "n/a",
        # an AI self-assessment, not a calibrated confidence score
        "note": "Requirement coverage is the model's own assessment and must be verified by the administrator.",
        "sandbox": "enabled" if sandbox.enabled() else "not configured (code was not executed)",
    }
    return report, per_file


def passed(report: dict) -> bool:
    return bool(report.get("deterministic_passed")) and bool(report.get("ai_overall_pass"))


def _fallback(db: DB, ex: AIExecution, order: Order, stage: str, reason: str) -> None:
    manager.sync_execution_totals(db, ex)
    ex.status = X.FAILED
    ex.failure_reason = f"[{stage}] {reason}"[:4000]
    ex.fallback_reason = reason[:4000]
    ex.finished_at = utcnow()
    _step(db, ex, "FALLBACK", "OK", f"Transferred to manual processing: {reason}")
    db.refresh(order, ["status"])
    if order.status == S.AI_PROCESSING:
        order_state.transition(db, order, S.MANUAL_PROCESSING, actor_type=A.AI, message="Transferred to specialist", customer_visible=True,
                               data={"execution_id": ex.id, "reason": reason[:500]})
    order.execution_method = ExecutionMethod.MANUAL
    order.ai_status = X.FAILED
    audit(db, "ai.execution_failed", actor_type=A.AI, entity_type="ai_execution", entity_id=ex.id, success=False, data={"stage": stage, "reason": reason[:500]})
    notify_admins(db, "ai.failed", key_suffix=str(ex.id), title="AI EXECUTION FAILED — MANUAL HANDLING REQUIRED",
                  lines=[("Order", f"#{order.order_number}"), ("Stage", stage), ("Reason", reason[:150])], order=order)
    db.commit()


# --------------------------------------------------------------------------------- main
def run(db: DB, execution_id: int) -> str:
    ex = db.scalar(select(AIExecution).where(AIExecution.id == execution_id).with_for_update(skip_locked=True))
    if ex is None or ex.status != X.PENDING:
        return "SKIPPED"
    order = db.get(Order, ex.order_id)
    lang = order.preferred_language
    language = LANG_NAME.get(lang, "Uzbek (Latin script)")
    ex.started_at = utcnow()
    db.commit()
    stage = "ROUTER"
    try:
        _check_cancel(db, ex)
        task_input, images, transcribed = _gather_inputs(db, order, ex, transcribe=ex.capability == "transcription")

        # ---- ROUTER
        ex.status = X.PLANNING
        order.ai_status = X.PLANNING
        caps_desc = ", ".join(f"{k} ({c.description})" for k, c in CAPABILITIES.items())
        res = manager.call(db, purpose="router", system=prompts.ROUTER.format(capabilities=caps_desc, catalog=_catalog(db)), user=task_input, execution=ex, order_id=order.id,
                           max_tokens=1500, images=images or None, json_mode=True)
        try:
            cls = manager.parse_json(res.text)
        except (ValueError, json.JSONDecodeError):
            raise StageFailure("ROUTER", "Router returned unparseable output") from None
        ex.classification = cls
        order.ai_classification = cls
        if cls.get("policy_flag"):
            raise StageFailure("ROUTER", f"Flagged for human review: {cls.get('automation_reason', '')}")
        cap = get_capability(ex.capability or cls.get("capability"))
        if cap is None or not cls.get("automatable", False) and ex.capability is None:
            raise StageFailure("ROUTER", f"Not automatable: {cls.get('automation_reason') or 'no matching capability'}")
        ex.capability = cap.key
        _step(db, ex, "ROUTER", "OK", f"Capability: {cap.key}; complexity {cls.get('complexity')}", {"classification": cls})
        db.commit()
        _check_cancel(db, ex)
        if cap.key == "transcription" and not transcribed:
            task_input, images, transcribed = _gather_inputs(db, order, ex, transcribe=True)
            if not transcribed:
                raise StageFailure("ROUTER", "Transcription requested but no audio/video file could be transcribed")

        # ---- PLANNER
        stage = "PLANNER"
        res = manager.call(db, purpose="planner", system=prompts.PLANNER.format(capability=cap.key, capability_description=cap.description, extensions=", ".join(cap.output_extensions),
                                                                                 max_files=cap.max_files, preferred=cap.preferred or "any allowed"),
                           user=task_input, execution=ex, order_id=order.id, max_tokens=4000, images=images or None, json_mode=True)
        try:
            plan = manager.parse_json(res.text)
        except (ValueError, json.JSONDecodeError):
            raise StageFailure("PLANNER", "Planner returned unparseable output") from None
        if not plan.get("feasible", False):
            raise StageFailure("PLANNER", f"Planner judged task infeasible: {plan.get('infeasible_reason')}")
        deliverables = _deliverables(cap, plan)
        plan["deliverables"] = deliverables
        ex.plan = plan
        _step(db, ex, "PLANNER", "OK", f"{len(plan.get('steps', []))} steps, {len(deliverables)} deliverables", {"plan": plan})
        db.commit()
        _check_cancel(db, ex)

        # ---- EXECUTOR: one model call per deliverable
        stage = "EXECUTOR"
        ex.status = X.RUNNING
        order.ai_status = X.RUNNING
        db.commit()
        sources: dict[str, str] = {}
        rendered: dict[str, bytes] = {}
        for d in deliverables:
            sources[d["filename"]], rendered[d["filename"]] = _write_file(db, ex, order, cap, d, task_input=task_input, plan=plan, produced=sources, language=language, images=images)
            db.commit()
            _check_cancel(db, ex)
        stored = {n: _store_generated(db, order, n, rendered[n]) for n in sources}
        _step(db, ex, "EXECUTOR", "OK", f"Generated {len(stored)} file(s)",
              {"files": [{"attachment_id": a.id, "filename": n, "bytes": a.size_bytes} for n, a in stored.items()], "notes": ""})
        db.commit()
        _check_cancel(db, ex)

        # ---- VALIDATOR (+ self-correction rounds)
        stage = "VALIDATOR"
        ex.status = X.VALIDATING
        order.ai_status = X.VALIDATING
        report, problems = _validate(db, ex, order, cap, task_input, sources, images)
        _step(db, ex, "VALIDATOR", "OK" if report["deterministic_passed"] else "ERROR",
              f"Deterministic checks {'passed' if report['deterministic_passed'] else 'FAILED'}; requirements {report['requirements_met']}", report)
        db.commit()
        _check_cancel(db, ex)
        rounds = max(0, min(int(get_setting(db, "ai.self_fix_rounds") or 0), 3))
        for rnd in range(1, rounds + 1):
            if passed(report) or not problems:
                break
            stage = "FIX"
            general = problems.get("*", [])
            targets = [n for n in sources if n in problems] or list(sources)
            fixed = {}
            for n in targets:
                d = next(x for x in deliverables if x["filename"] == n)
                sources[n], rendered[n] = _write_file(db, ex, order, cap, d, task_input=task_input, plan=plan, produced=sources, language=language, images=images,
                                                      issues=problems.get(n, []) + general, previous=sources[n])
                old = stored[n]
                old.deleted_at = utcnow()  # superseded draft: hidden from review, kept for the audit trail
                stored[n] = fixed[n] = _store_generated(db, order, n, rendered[n])
                db.commit()
                _check_cancel(db, ex)
            _step(db, ex, "FIX", "OK", f"Round {rnd}: corrected {len(fixed)} file(s)",
                  {"round": rnd, "files": [{"attachment_id": a.id, "filename": n, "bytes": a.size_bytes} for n, a in fixed.items()]})
            stage = "VALIDATOR"
            report, problems = _validate(db, ex, order, cap, task_input, sources, images)
            _step(db, ex, "VALIDATOR", "OK" if report["deterministic_passed"] else "ERROR",
                  f"After fix round {rnd}: checks {'passed' if report['deterministic_passed'] else 'FAILED'}; requirements {report['requirements_met']}", report)
            db.commit()
            _check_cancel(db, ex)
        report["self_fix_rounds_used"] = sum(1 for s in db.scalars(select(AIExecutionStep.stage).where(AIExecutionStep.execution_id == ex.id)) if s == "FIX")
        ex.validation_report = dict(report)  # a copy: later additions to `report` must count as a change
        db.commit()

        # ---- hand over: administrator review, or automatic delivery when enabled and every check passed
        manager.sync_execution_totals(db, ex)
        ex.status = X.REVIEW_REQUIRED
        ex.finished_at = utcnow()
        order.ai_status = X.REVIEW_REQUIRED
        order_state.transition(db, order, S.AI_REVIEW_REQUIRED, actor_type=A.AI, data={"execution_id": ex.id}, message="Quality review")
        notify_admins(db, "ai.completed", key_suffix=str(ex.id), title="AI EXECUTION COMPLETED",
                      lines=[("Order", f"#{order.order_number}"), ("Files", str(len(stored))), ("Checks", "passed" if passed(report) else "FAILED"), ("Cost", f"${Decimal(str(ex.cost_usd)):.4f}")], order=order)
        db.flush()
        from app.ai import automation

        if automation.try_auto_deliver(db, ex, order, report):
            db.commit()
            return X.APPROVED
        notify_admins(db, "review.required", key_suffix=str(ex.id), title="MANUAL REVIEW REQUIRED", lines=[("Order", f"#{order.order_number}")], order=order)
        db.commit()
        return X.REVIEW_REQUIRED
    except Cancelled:
        db.rollback()
        ex = db.get(AIExecution, execution_id)
        ex.status = X.CANCELLED
        ex.finished_at = utcnow()
        _step(db, ex, stage, "SKIPPED", "Execution cancelled")
        db.commit()
        return X.CANCELLED
    except StageFailure as e:
        db.rollback()
        _step(db, db.get(AIExecution, execution_id), e.stage, "ERROR", e.reason)
        _fallback(db, db.get(AIExecution, execution_id), db.get(Order, order.id), e.stage, e.reason)
        return X.FAILED
    except (AIProviderError, manager.BudgetExceeded, manager.AIDisabled, ConfigurationRequired) as e:
        db.rollback()
        _step(db, db.get(AIExecution, execution_id), stage, "ERROR", str(e))
        _fallback(db, db.get(AIExecution, execution_id), db.get(Order, order.id), stage, str(e))
        return X.FAILED
    except Exception as e:  # unexpected: still fall back, never lose the job
        log.exception("AI pipeline crashed")
        db.rollback()
        _step(db, db.get(AIExecution, execution_id), stage, "ERROR", f"Internal error: {type(e).__name__}")
        _fallback(db, db.get(AIExecution, execution_id), db.get(Order, order.id), stage, f"Internal error: {type(e).__name__}")
        return X.FAILED


def _store_generated(db: DB, order: Order, name: str, data: bytes) -> Attachment:
    """AI output is stored privately (staff-only) without the user upload validator's MIME sniffing."""
    import hashlib

    from app.security.crypto import new_token

    key = f"ai_output/{utcnow():%Y/%m}/{new_token(24)}"
    get_storage().put(key, data, "application/octet-stream")
    att = Attachment(owner_id=None, order_id=order.id, purpose=AttachmentPurpose.AI_OUTPUT, storage_key=key, original_name=name.replace("/", "__"),
                     mime_type=documents.mime_for(name), size_bytes=len(data), sha256=hashlib.sha256(data).hexdigest(), scan_status="NOT_SCANNED", created_at=utcnow())
    db.add(att)
    db.flush()
    return att
