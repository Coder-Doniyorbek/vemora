"""Office documents, file inputs, self-correction, auto-start and automatic delivery."""

import io
import json

from sqlalchemy import select

from app.ai import documents
from app.models import AIExecution, AIExecutionStep, Attachment, Deliverable, Order, Service
from app.services.settings_service import set_setting
from tests.conftest import accept_quote, place_fixed_order
from tests.test_ai_telegram_flow import GOOD_REVIEW, FakeAdapter, ai_on, queued_order  # noqa: F401  (fixture re-export)

MD = """# Business plan

Intro paragraph with **bold** text and `code`.

## Numbers

| Item | Price |
|---|---|
| Coffee | 12000 |
| Tea | 8000 |

- first point
- second point
  - nested point

1. step one
2. step two

> a quote
"""
XLSX = {"sheets": [{"name": "Budget", "columns": ["Item", "Qty", "Price", "Total"], "rows": [["Coffee", 2, 12000, "=B2*C2"], ["Tea", 3, 8000, "=B3*C3"]],
                    "number_formats": {"C": "#,##0"}, "charts": [{"type": "bar", "title": "Totals", "category_column": 1, "value_columns": [4]}]}]}
PPTX = {"title": "VEMORA pitch", "subtitle": "2026", "slides": [{"layout": "bullets", "title": "Problem", "bullets": ["Slow", {"text": "Expensive", "level": 1}], "notes": "say hi"},
                                                                {"layout": "two_column", "title": "Compare", "left": ["A"], "right": ["B"]},
                                                                {"layout": "table", "title": "Prices", "table": {"columns": ["Plan", "Price"], "rows": [["Basic", "10"]]}},
                                                                {"layout": "section", "title": "Thanks"}]}


# ------------------------------------------------------------------ renderers and readers
def test_markdown_parser_blocks():
    kinds = [b.kind for b in documents.parse_markdown(MD)]
    assert kinds == ["h", "p", "h", "table", "ul", "ol", "quote"]
    table = documents.parse_markdown(MD)[3]
    assert table.items[1] == ["Coffee", "12000"]


def test_docx_pdf_xlsx_pptx_roundtrip():
    docx = documents.render("plan.docx", MD)
    assert docx[:2] == b"PK"
    text = documents.extract_text("plan.docx", docx)
    assert "Business plan" in text and "Coffee | 12000" in text and "bold" in text and "**" not in text

    pdf = documents.render("plan.pdf", MD + "\nO‘zbekcha matn va Кириллица\n")
    assert pdf[:5] == b"%PDF-"
    assert "Business plan" in documents.extract_text("plan.pdf", pdf)

    xlsx = documents.render("budget.xlsx", json.dumps(XLSX))
    import openpyxl

    wb = openpyxl.load_workbook(io.BytesIO(xlsx))
    ws = wb["Budget"]
    assert ws["A1"].value == "Item" and ws["D2"].value == "=B2*C2" and ws["B3"].value == 3 and len(ws._charts) == 1

    pptx = documents.render("deck.pptx", "```json\n" + json.dumps(PPTX) + "\n```")
    t = documents.extract_text("deck.pptx", pptx)
    assert "VEMORA pitch" in t and "Problem" in t and "Expensive" in t


def test_render_errors_are_reported():
    import pytest

    with pytest.raises(documents.RenderError):
        documents.render("x.xlsx", "not json at all")
    with pytest.raises(documents.RenderError):
        documents.render("x.pptx", json.dumps({"slides": []}))


# ---------------------------------------------------------------------- pipeline: formats
def _upload(api, name, data):
    r = api.c.post("/api/v1/files", files={"file": (name, data)}, data={"purpose": "ORDER_INPUT"}, headers={"X-CSRF-Token": api.c.cookies.get("vimora_csrf")})
    assert r.status_code == 201, r.text
    return r.json()["id"]


def _paid_order_with_files(api, adm, attachment_ids):
    r = api.post("/api/v1/orders", json={"service_slug": "telegram-bot", "title": "Report", "description": "Make a report from my files.",
                                           "requirements": {"bot_name": "X"}, "preferred_language": "en", "attachment_ids": attachment_ids})
    assert r.status_code == 201, r.text
    o = accept_quote(api, r.json())
    adm.post(f"/api/v1/admin/orders/{o['id']}/manual-payment", json={"amount_minor": 30_000_00, "reference": "T-1"})
    return o


def test_office_outputs_and_document_inputs(ai_on, customer, admin, catalog, db):
    _, api = customer
    _, adm = admin
    png = bytes.fromhex("89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082")
    ids = [_upload(api, "brief.docx", documents.render("brief.docx", "# Brief\n\nSecret number 4242")), _upload(api, "photo.png", png)]
    o = _paid_order_with_files(api, adm, ids)
    ai_on({"planner": {"feasible": True, "steps": [], "deliverables": [{"filename": "report.docx", "description": "report"}, {"filename": "budget.xlsx", "description": "budget"},
                                                                       {"filename": "deck.pptx", "description": "deck"}]},
           "executor": {"report.docx": MD, "budget.xlsx": json.dumps(XLSX), "deck.pptx": json.dumps(PPTX)}})
    r = adm.post(f"/api/v1/admin/orders/{o['id']}/ai/start", json={"capability": "general"})
    assert r.status_code == 200, r.text
    eid = r.json()["execution_id"]
    db.expire_all()
    assert db.get(AIExecution, eid).status == "REVIEW_REQUIRED", db.get(AIExecution, eid).failure_reason
    # inputs: DOCX text extracted, image sent to the vision model
    first = FakeAdapter.calls[0]
    assert "Secret number 4242" in first["user"] and len(first["images"]) == 1 and first["json_mode"] is True
    detail = adm.get(f"/api/v1/admin/ai/executions/{eid}").json()
    by_name = {f["name"]: f for f in detail["files"]}
    assert set(by_name) == {"report.docx", "budget.xlsx", "deck.pptx"}
    att = db.get(Attachment, by_name["report.docx"]["id"])
    assert att.mime_type.endswith("wordprocessingml.document")
    prev = adm.get(f"/api/v1/admin/ai/outputs/{att.id}/preview").json()
    assert prev["converted"] is True and "Business plan" in prev["content"]


def test_invalid_spec_is_retried_then_fails_to_manual(ai_on, customer, admin, catalog, db):
    _, api = customer
    _, adm = admin
    o = queued_order(api, adm, db)
    ai_on({"planner": {"feasible": True, "steps": [], "deliverables": [{"filename": "t.xlsx", "description": "table"}]}, "executor": {"t.xlsx": "this is not json"}})
    eid = adm.post(f"/api/v1/admin/orders/{o['id']}/ai/start", json={"capability": "spreadsheet"}).json()["execution_id"]
    db.expire_all()
    ex = db.get(AIExecution, eid)
    assert ex.status == "FAILED" and "Could not build t.xlsx" in ex.failure_reason
    writes = [c for c in FakeAdapter.calls if "write ONE deliverable file" in c["system"]]
    assert len(writes) == 2 and "could not be converted" in writes[1]["user"]
    assert db.get(Order, o["id"]).status == "MANUAL_PROCESSING"


# ------------------------------------------------------------------------- self-correction
def test_self_fix_round_replaces_files(ai_on, customer, admin, catalog, db):
    _, api = customer
    _, adm = admin
    o = queued_order(api, adm, db)
    bad = {"overall_pass": False, "requirements": [{"requirement": "bot", "met": False}], "issues": [{"file": "bot.py", "problem": "main() is never called"}]}
    ai_on({"executor": {"bot.py": "def main():\n    pass\n", ("fix", "bot.py"): "def main():\n    pass\n\nmain()\n", "README.md": "# Bot"},
           "validator": [bad, GOOD_REVIEW]})
    eid = adm.post(f"/api/v1/admin/orders/{o['id']}/ai/start", json={}).json()["execution_id"]
    db.expire_all()
    ex = db.get(AIExecution, eid)
    assert ex.status == "REVIEW_REQUIRED" and ex.validation_report["ai_overall_pass"] is True and ex.validation_report["self_fix_rounds_used"] == 1
    stages = [s.stage for s in db.scalars(select(AIExecutionStep).where(AIExecutionStep.execution_id == eid).order_by(AIExecutionStep.seq))]
    assert stages == ["ROUTER", "PLANNER", "EXECUTOR", "VALIDATOR", "FIX", "VALIDATOR"]
    fix_call = [c for c in FakeAdapter.calls if "found problems" in c["system"]]
    assert len(fix_call) == 1 and "main() is never called" in fix_call[0]["user"]  # only the file with problems is redone
    files = adm.get(f"/api/v1/admin/ai/executions/{eid}").json()["files"]
    assert sorted(f["name"] for f in files) == ["README.md", "bot.py"]  # superseded draft hidden
    bot = next(f for f in files if f["name"] == "bot.py")
    assert "main()\n" in adm.get(f"/api/v1/admin/ai/outputs/{bot['id']}/preview").json()["content"].split("pass", 1)[1]


# ------------------------------------------------------------------------- automation
def test_auto_start_when_order_is_paid(ai_on, customer, admin, catalog, db):
    _, api = customer
    _, adm = admin
    set_setting(db, "ai.auto_start", True, actor_id=None)
    db.commit()
    o = accept_quote(api, place_fixed_order(api))
    r = adm.post(f"/api/v1/admin/orders/{o['id']}/manual-payment", json={"amount_minor": 30_000_00, "reference": "T-1"})
    assert r.status_code == 201, r.text
    db.expire_all()
    order = db.get(Order, o["id"])
    assert order.status == "AI_REVIEW_REQUIRED"  # eager Celery: started and finished right after the payment commit
    ex = db.scalar(select(AIExecution).where(AIExecution.order_id == o["id"]))
    assert ex.triggered_by_id is None and ex.status == "REVIEW_REQUIRED"


def test_auto_start_skipped_for_non_ai_service(ai_on, customer, admin, catalog, db):
    _, api = customer
    _, adm = admin
    set_setting(db, "ai.auto_start", True, actor_id=None)
    db.get(Service, catalog["fixed"].id).ai_eligible = False
    db.commit()
    o = queued_order(api, adm, db)
    db.expire_all()
    assert db.get(Order, o["id"]).status == "QUEUED"


def test_auto_delivery_waits_for_final_payment_then_releases(ai_on, customer, admin, catalog, db):
    _, api = customer
    _, adm = admin
    set_setting(db, "ai.auto_start", True, actor_id=None)
    set_setting(db, "ai.delivery_mode", "AUTO", actor_id=None)
    db.commit()
    o = accept_quote(api, place_fixed_order(api))
    adm.post(f"/api/v1/admin/orders/{o['id']}/manual-payment", json={"amount_minor": 30_000_00, "reference": "T-1"})
    d = api.get(f"/api/v1/orders/{o['id']}").json()
    assert d["status"] == "FINAL_PAYMENT_PENDING" and d["deliverables"] == [] and d["payment_due"]["amount_minor"] == 70_000_00
    db.expire_all()
    dels = db.scalars(select(Deliverable).where(Deliverable.order_id == o["id"])).all()
    assert len(dels) == 2 and all(x.approved_by_id is None and x.source == "AI" and x.released_at is None for x in dels)
    adm.post(f"/api/v1/admin/orders/{o['id']}/manual-payment", json={"amount_minor": 70_000_00, "reference": "T-2"})
    d = api.get(f"/api/v1/orders/{o['id']}").json()
    assert d["status"] == "DELIVERED" and len(d["deliverables"]) == 2


def test_auto_delivery_never_when_checks_fail(ai_on, customer, admin, catalog, db):
    _, api = customer
    _, adm = admin
    set_setting(db, "ai.delivery_mode", "AUTO", actor_id=None)
    set_setting(db, "ai.self_fix_rounds", 0, actor_id=None)
    db.commit()
    o = queued_order(api, adm, db)
    ai_on({"validator": {"overall_pass": False, "issues": ["wrong"], "requirements": []}})
    eid = adm.post(f"/api/v1/admin/orders/{o['id']}/ai/start", json={}).json()["execution_id"]
    db.expire_all()
    assert db.get(AIExecution, eid).status == "REVIEW_REQUIRED"
    assert db.get(Order, o["id"]).status == "AI_REVIEW_REQUIRED"
    assert "skipped" in db.get(AIExecution, eid).validation_report["auto_delivery"]


def test_per_service_delivery_mode(ai_on, customer, admin, catalog, db):
    _, api = customer
    _, adm = admin
    set_setting(db, "ai.delivery_mode", "PER_SERVICE", actor_id=None)
    db.commit()
    o = queued_order(api, adm, db)
    eid = adm.post(f"/api/v1/admin/orders/{o['id']}/ai/start", json={}).json()["execution_id"]
    db.expire_all()
    assert db.get(AIExecution, eid).status == "REVIEW_REQUIRED"  # service not marked for auto delivery
    db.get(Service, catalog["fixed"].id).ai_auto_deliver = True
    db.commit()
    o2 = queued_order(api, adm, db)
    eid2 = adm.post(f"/api/v1/admin/orders/{o2['id']}/ai/start", json={}).json()["execution_id"]
    db.expire_all()
    assert "approved automatically" in db.get(AIExecution, eid2).validation_report["auto_delivery"]
    assert db.get(AIExecution, eid2).status == "APPROVED" and db.get(Order, o2["id"]).status == "FINAL_PAYMENT_PENDING"


def test_settings_validation_and_enable_recommended(admin, db):
    from app.models import ServiceCategory, ServicePricing

    _, adm = admin
    assert adm.patch("/api/v1/admin/settings", json={"values": {"ai.delivery_mode": "YOLO"}}).status_code in (400, 422)
    assert adm.patch("/api/v1/admin/settings", json={"values": {"ai.self_fix_rounds": 9}}).status_code in (400, 422)
    assert adm.patch("/api/v1/admin/settings", json={"values": {"ai.delivery_mode": "AUTO"}}).status_code == 200
    cat = ServiceCategory(slug="excel-office", name={"en": "Office"}, description={})
    db.add(cat)
    db.flush()
    for slug, mode in (("excel-tables", "ONLINE"), ("powerpoint-presentation", "ONLINE"), ("logo-design", "ONLINE"), ("translation", "REMOTE")):
        s = Service(slug=slug, category_id=cat.id, name={"en": slug}, is_active=True, service_mode=mode)
        s.pricing = ServicePricing(pricing_type="CUSTOM_QUOTE", currency="UZS")
        db.add(s)
    db.commit()
    r = adm.post("/api/v1/admin/ai/enable-recommended")
    assert r.status_code == 200, r.text
    assert sorted(c["slug"] for c in r.json()["changed"]) == ["excel-tables", "powerpoint-presentation"]  # no logos, no REMOTE services
    db.expire_all()
    assert db.scalar(select(Service).where(Service.slug == "excel-tables")).ai_capability == "spreadsheet"
    ov = adm.get("/api/v1/admin/ai/overview").json()
    assert ov["delivery_mode"] == "AUTO" and ov["ai_services"]["eligible"] == 2
