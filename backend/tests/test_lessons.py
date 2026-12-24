"""Video lessons: the owner sets a lesson on a service, a customer buys it, staff confirm the transfer, the video unlocks."""

import pytest

from app.core.errors import AppError
from app.services.lessons import youtube_id

VID = "dQw4w9WgXcQ"
NOTES = "/api/v1/account/notifications"


def set_lesson(admin_api, sid, **body):
    return admin_api.c.put(f"/api/v1/admin/services/{sid}/lesson", json=body, headers={"X-CSRF-Token": admin_api.c.cookies.get("vimora_csrf")})


@pytest.mark.parametrize("url", [
    f"https://youtu.be/{VID}", f"https://www.youtube.com/watch?v={VID}&t=10s", f"https://youtube.com/shorts/{VID}?si=abc",
    f"https://m.youtube.com/watch?v={VID}", f"youtube.com/embed/{VID}", f"https://www.youtube.com/live/{VID}", VID,
])
def test_youtube_links_are_read(url):
    assert youtube_id(url) == VID


@pytest.mark.parametrize("url", ["https://vimeo.com/123", f"https://evil.example/watch?v={VID}", "javascript:alert(1)", "https://youtube.com/watch?v=short", ""])
def test_other_links_are_refused(url):
    with pytest.raises(AppError):
        youtube_id(url)


def test_buy_confirm_and_watch(db, customer, customer2, admin, catalog):
    _, alice = customer
    _, bob = customer2
    _, owner = admin
    sid = catalog["fixed"].id

    # no lesson yet: nothing to buy, nothing public
    assert alice.get("/api/v1/catalog/services/telegram-bot").json()["lesson"] is None
    assert alice.post("/api/v1/lessons", json={"service_slug": "telegram-bot"}).status_code == 404

    r = set_lesson(owner, sid, video_url=f"https://youtu.be/{VID}", price_minor=15_000_00, minutes=14)
    assert r.status_code == 200 and r.json()["video_id"] == VID
    public = alice.get("/api/v1/catalog/services/telegram-bot").json()
    assert public["lesson"] == {"price_minor": 15_000_00, "currency": "UZS", "minutes": 14}
    assert VID not in str(public)  # the video is never public

    from app.services.settings_service import set_setting

    set_setting(db, "payments.manual_enabled", True, actor_id=None)
    set_setting(db, "payments.manual_instructions", {"uz": "Karta: 8600 ****", "en": "Card: 8600 ****", "ru": "Карта: 8600 ****"}, actor_id=None)
    db.commit()
    p = alice.post("/api/v1/lessons", json={"service_slug": "telegram-bot"}).json()
    assert p["status"] == "PENDING" and p["video_id"] is None and p["reference"].startswith("L-")
    assert "8600" in p["instructions"]
    assert alice.post("/api/v1/lessons", json={"service_slug": "telegram-bot"}).json()["id"] == p["id"]  # no duplicates
    assert alice.get(f"/api/v1/lessons/{p['id']}").json()["video_id"] is None

    # another customer cannot see or cancel it
    assert bob.get(f"/api/v1/lessons/{p['id']}").status_code == 404
    assert bob.post(f"/api/v1/lessons/{p['id']}/cancel").status_code == 404
    assert bob.get("/api/v1/lessons").json()["items"] == []

    listed = owner.get("/api/v1/admin/lessons?status=PENDING").json()
    assert listed["counts"]["PENDING"] == 1 and listed["items"][0]["customer"]["full_name"] == "Alice"
    assert owner.post(f"/api/v1/admin/lessons/{p['id']}/confirm").json()["status"] == "PAID"

    mine = alice.get(f"/api/v1/lessons/{p['id']}").json()
    assert mine["status"] == "PAID" and mine["video_id"] == VID and mine["instructions"] is None
    assert alice.post(f"/api/v1/lessons/{p['id']}/cancel").status_code == 409  # paid: only support refunds
    notes = alice.get(NOTES).json()["items"]
    assert any(n["link"] == f"/dashboard/lessons/{p['id']}" for n in notes)


def test_customer_cancels_waiting_purchase_and_lesson_can_be_removed(customer, admin, catalog):
    _, alice = customer
    _, owner = admin
    set_lesson(owner, catalog["fixed"].id, video_url=VID, price_minor=15_000_00)
    p = alice.post("/api/v1/lessons", json={"service_slug": "telegram-bot"}).json()
    assert alice.post(f"/api/v1/lessons/{p['id']}/cancel").json()["status"] == "CANCELLED"
    assert alice.get("/api/v1/lessons").json()["items"] == []
    assert owner.post(f"/api/v1/admin/lessons/{p['id']}/confirm").status_code == 409

    assert set_lesson(owner, catalog["fixed"].id, video_url=None).json()["video_id"] is None
    assert alice.get("/api/v1/catalog/services/telegram-bot").json()["lesson"] is None


def test_lesson_rules(customer, admin, support, catalog):
    _, alice = customer
    _, owner = admin
    _, helper = support
    sid = catalog["fixed"].id
    assert set_lesson(owner, sid, video_url="https://vimeo.com/1", price_minor=100).json()["error"]["code"] == "INVALID_VIDEO_URL"
    assert set_lesson(owner, sid, video_url=VID).json()["error"]["code"] == "INVALID_PRICING"
    assert set_lesson(alice, sid, video_url=VID, price_minor=100).status_code == 403  # customers cannot set lessons
    set_lesson(owner, catalog["disabled"].id, video_url=VID, price_minor=100)
    assert alice.post("/api/v1/lessons", json={"service_slug": "old-service"}).status_code == 404  # inactive service
    set_lesson(owner, sid, video_url=VID, price_minor=100)
    assert owner.post("/api/v1/lessons", json={"service_slug": "telegram-bot"}).json()["error"]["code"] == "FORBIDDEN_FOR_OWNER"
    p = alice.post("/api/v1/lessons", json={"service_slug": "telegram-bot"}).json()
    if not helper.get("/api/v1/admin/lessons").status_code == 200:
        return
    # support may see lesson purchases only if it can view finance, and never confirm payments
    assert helper.post(f"/api/v1/admin/lessons/{p['id']}/confirm").status_code == 403


def test_saving_a_service_never_changes_its_lesson(admin, catalog):
    _, owner = admin
    sid = catalog["fixed"].id
    set_lesson(owner, sid, video_url=VID, price_minor=15_000_00)
    full = owner.get(f"/api/v1/admin/services/{sid}").json()
    body = {k: v for k, v in full.items() if k not in ("id", "category", "image_url", "image_credit", "archived_at", "order_count", "capabilities", "mode",
                                                       "availability_status", "service_area")}
    body["lesson_video_id"], body["lesson"] = "AAAAAAAAAAA", None  # echoed read-only fields are ignored
    r = owner.c.put(f"/api/v1/admin/services/{sid}", json=body, headers={"X-CSRF-Token": owner.c.cookies.get("vimora_csrf")})
    assert r.status_code == 200, r.text
    after = owner.get(f"/api/v1/admin/services/{sid}").json()
    assert after["lesson_video_id"] == VID and after["lesson"]["price_minor"] == 15_000_00
