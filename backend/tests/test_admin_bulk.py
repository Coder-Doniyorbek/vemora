from app.models import Service


def test_bulk_and_badges(admin, catalog, db):
    api = admin[1]
    ids = [s.id for s in db.query(Service).filter(Service.archived_at.is_(None)).all()]
    r = api.post("/api/v1/admin/services/bulk", json={"ids": ids, "action": "deactivate"})
    assert r.status_code == 200, r.text
    assert r.json()["updated"] == len(ids)
    db.expire_all()
    assert all(not db.get(Service, i).is_active for i in ids)

    r = api.post("/api/v1/admin/services/bulk", json={"ids": ids, "action": "feature"})
    assert r.json()["updated"] == len(ids)

    priced = [i for i in ids if db.get(Service, i).pricing and db.get(Service, i).pricing.base_price_minor > 0 and db.get(Service, i).pricing.pricing_type != "CUSTOM_QUOTE"]
    assert priced
    before = {i: db.get(Service, i).pricing.base_price_minor for i in priced}
    r = api.post("/api/v1/admin/services/bulk", json={"ids": priced, "action": "price_percent", "percent": 10})
    assert r.status_code == 200, r.text
    db.expire_all()
    for i in priced:
        assert db.get(Service, i).pricing.base_price_minor >= before[i]

    assert api.post("/api/v1/admin/services/bulk", json={"ids": ids, "action": "move", "category_id": 999999}).status_code == 404
    assert api.post("/api/v1/admin/services/bulk", json={"ids": ids, "action": "price_percent"}).status_code == 400

    b = api.get("/api/v1/admin/badges").json()
    assert set(b) >= {"orders", "local", "ai", "inbox", "unpriced"}


def test_bulk_activate_covers_every_orderable_mode(admin, catalog, db):
    svc = db.query(Service).filter(Service.archived_at.is_(None)).first()
    for mode, expected in (("ONLINE", True), ("REMOTE", True), ("FUTURE", False)):
        svc.service_mode, svc.is_active = mode, False
        db.commit()
        r = admin[1].post("/api/v1/admin/services/bulk", json={"ids": [svc.id], "action": "activate"})
        body = r.json()
        assert (body["updated"], body["skipped"]) == ((1, 0) if expected else (0, 1)), (mode, r.text)
        db.refresh(svc)
        assert svc.is_active is expected


def test_contact_message_reaches_admin_inbox(admin, db):
    from tests.conftest import Api
    anon = Api()
    r = anon.post("/api/v1/contact", json={"name": "Ali", "email": "ali@example.com", "subject": "Savol", "message": "Salom, narx haqida savolim bor"})
    assert r.status_code == 201, r.text
    api = admin[1]
    items = api.get("/api/v1/admin/contact-requests").json()["items"]
    assert items and items[0]["subject"] == "Savol" and items[0]["handled_at"] is None
    assert api.get("/api/v1/admin/badges").json()["inbox"] == 1
    cid = items[0]["id"]
    assert api.post(f"/api/v1/admin/contact-requests/{cid}/handled").status_code == 200
    assert api.get("/api/v1/admin/badges").json()["inbox"] == 0
    assert api.post(f"/api/v1/admin/contact-requests/{cid}/reopen").status_code == 200
    assert api.get("/api/v1/admin/badges").json()["inbox"] == 1


def test_zero_quote_is_rejected():
    import pytest

    from app.core.errors import AppError
    from app.services.pricing import build_manual_quote

    with pytest.raises(AppError) as e:
        build_manual_quote([{"description": "Bot", "quantity": 1, "unit_price_minor": 0}], currency="UZS")
    assert e.value.code == "ZERO_QUOTE"


def test_complete_from_queued_goes_through_manual_work(customer, admin, catalog, db):
    import io

    from app.models import Order
    from tests.conftest import accept_quote, place_fixed_order

    o = place_fixed_order(customer[1])
    accept_quote(customer[1], o)
    order = db.get(Order, o["id"])
    order.status, order.paid_minor = "QUEUED", order.total_minor
    db.commit()
    api = admin[1]
    r = api.c.post(f"/api/v1/admin/orders/{o['id']}/files", data={"title": "Result", "note": ""}, files={"file": ("r.txt", io.BytesIO(b"done"), "text/plain")},
                   headers=api._h())
    assert r.status_code == 201, r.text
    r = api.post(f"/api/v1/admin/orders/{o['id']}/complete")
    assert r.status_code == 200, r.text
    assert r.json()["status"] == "READY_FOR_DELIVERY"


def test_quick_setup_reports_provider_error_without_crashing(admin, monkeypatch):
    from app.ai.providers import adapters
    from app.ai.providers.base import AIProviderError

    class Bad:
        def complete(self, **kw):
            raise AIProviderError("401 invalid x-api-key")

    monkeypatch.setattr("app.api.v1.admin.ai.build_adapter", lambda *a, **k: Bad())
    api = admin[1]
    r = api.post("/api/v1/admin/ai/quick-setup", json={"key": "anthropic", "api_key": "sk-test-12345678", "model_identifier": "claude-sonnet-5-5"})
    assert r.status_code == 200, r.text
    assert r.json()["ok"] is False and "401" in r.json()["error"]
    prov = api.get("/api/v1/admin/ai/providers").json()
    assert prov["providers"][0]["has_api_key"] is True and prov["models"][0]["purpose"] == "default"
    assert adapters  # imported


def test_bad_encryption_key_setting_does_not_crash(monkeypatch):
    from app.core.config import settings
    from app.security.crypto import decrypt_secret, encrypt_secret

    monkeypatch.setattr(settings, "SETTINGS_ENCRYPTION_KEY", "my-own-password-not-fernet")
    assert decrypt_secret(encrypt_secret("hello-key")) == "hello-key"
