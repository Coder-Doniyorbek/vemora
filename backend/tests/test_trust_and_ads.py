"""Work samples, guarantee / owner texts and the ad report."""

import io

from PIL import Image
from sqlalchemy import select

from app.models import AdVisit, Attachment, Order
from app.services import ads
from app.services.images import web_photo
from tests.conftest import Api, place_fixed_order

T = lambda s: {"uz": s, "en": s, "ru": s}  # noqa: E731


def _jpeg_with_gps(size=(2400, 1200)) -> bytes:
    exif = Image.Exif()
    exif[0x0110] = "SecretPhone"
    exif.get_ifd(0x8825)[1] = "N"
    exif.get_ifd(0x8825)[2] = (41.0, 18.0, 0.0)
    out = io.BytesIO()
    Image.new("RGB", size, "red").save(out, "JPEG", exif=exif)
    return out.getvalue()


def _photo(adm) -> int:
    r = adm.c.post("/api/v1/admin/images", files={"file": ("ish.jpg", _jpeg_with_gps(), "image/jpeg")}, headers={"X-CSRF-Token": adm.c.cookies.get("vimora_csrf")})
    assert r.status_code == 201, r.text
    return r.json()["attachment_id"]


def test_public_photo_loses_location_and_shrinks():
    raw = _jpeg_with_gps()
    assert b"SecretPhone" in raw
    data, name = web_photo(raw, "ish.jpg")
    im = Image.open(io.BytesIO(data))
    assert name == "ish.webp" and im.size == (1600, 800) and not im.getexif() and b"SecretPhone" not in data


def test_work_sample_is_public_only_when_published(admin, customer, catalog, db):
    _, adm = admin
    before, after = _photo(adm), _photo(adm)
    body = {"title": T("Tozalash"), "description": T("Toza"), "service_id": catalog["fixed"].id, "before_attachment_id": before, "after_attachment_id": after}
    r = adm.post("/api/v1/admin/works", json=body)
    assert r.status_code == 201, r.text
    wid = r.json()["id"]
    pub = Api()
    assert pub.get("/api/v1/works").json()["items"] == []
    assert adm.put(f"/api/v1/admin/works/{wid}", json={**body, "is_published": True}).status_code == 200
    [w] = pub.get(f"/api/v1/works?lang=uz&service={catalog['fixed'].slug}").json()["items"]
    assert w["title"] == "Tozalash" and w["before_url"].endswith(f"/{before}") and w["service"]["slug"] == catalog["fixed"].slug
    assert pub.get("/api/v1/works?service=nope").json()["items"] == []
    assert pub.get(f"/api/v1/public-files/{after}").headers["content-type"] == "image/webp"
    assert customer[1].post("/api/v1/admin/works", json=body).status_code == 403
    assert adm.delete(f"/api/v1/admin/works/{wid}").status_code == 200
    assert pub.get("/api/v1/works").json()["items"] == []


def test_private_customer_file_cannot_become_a_public_sample(admin, customer, db):
    _, adm = admin
    _, api = customer
    r = api.c.post("/api/v1/files", files={"file": ("p.jpg", _jpeg_with_gps((20, 20)), "image/jpeg")}, data={"purpose": "ORDER_INPUT"}, headers={"X-CSRF-Token": api.c.cookies.get("vimora_csrf")})
    assert r.status_code == 201, r.text
    private = r.json()["id"]
    assert db.get(Attachment, private).is_public is False
    assert adm.post("/api/v1/admin/works", json={"title": T("x"), "description": T(""), "after_attachment_id": private}).status_code == 404
    assert adm.patch("/api/v1/admin/settings", json={"values": {"trust.owner_photo_id": private}}).status_code == 404
    assert adm.patch("/api/v1/admin/settings", json={"values": {"trust.owner_photo_id": "1"}}).status_code == 400


def test_guarantee_and_owner_reach_the_site(admin):
    _, adm = admin
    site = Api().get("/api/v1/site").json()
    assert site["trust.guarantee_text"]["uz"] == "" and site["trust.owner_photo_url"] is None
    photo = _photo(adm)
    r = adm.patch("/api/v1/admin/settings", json={"values": {"trust.guarantee_text": T("Pul qaytadi"), "trust.owner_name": "Usta", "trust.owner_photo_id": photo}})
    assert r.status_code == 200, r.text
    site = Api().get("/api/v1/site").json()
    assert site["trust.guarantee_text"]["uz"] == "Pul qaytadi" and site["trust.owner_name"] == "Usta" and site["trust.owner_photo_url"].endswith(f"/{photo}")


def test_visits_orders_and_money_per_ad(customer, admin, catalog, db):
    _, api = customer
    _, adm = admin
    for _ in range(2):
        assert Api().post("/api/v1/visits", json={"source": "Instagram", "campaign": "Yangi yil!"}).status_code == 204
    assert Api().post("/api/v1/visits", json={}).status_code == 204
    api.c.cookies.set("vimora_src", "instagram%7Cyangi-yil")
    o = place_fixed_order(api)
    row = db.get(Order, o["id"])
    assert (row.ad_source, row.ad_campaign) == ("instagram", "yangi-yil")
    row.paid_minor, row.refunded_minor = 30_000_00, 10_000_00
    db.commit()
    items = adm.get("/api/v1/admin/ad-sources?currency=UZS").json()["items"]
    assert items == [
        {"source": "instagram", "campaign": "yangi-yil", "visits": 2, "orders": 1, "paid_orders": 1, "revenue_minor": 20_000_00},
        {"source": "direct", "campaign": "", "visits": 1, "orders": 0, "paid_orders": 0, "revenue_minor": 0},
    ]
    assert api.get("/api/v1/admin/ad-sources").status_code == 403


def test_bad_source_values_are_cleaned_and_limited(db, monkeypatch):
    assert ads.from_cookie("<script>alert(1)</script>|" + "x" * 500) == ("script-alert-1-script", "x" * 60)
    assert ads.from_cookie(None) == (None, None)
    monkeypatch.setattr(ads, "MAX_ROWS_PER_DAY", 2)
    for i in range(5):
        ads.record_visit(db, "spam", f"c{i}")
    db.commit()
    rows = {(v.source, v.campaign): v.visits for v in db.scalars(select(AdVisit))}
    assert rows == {("spam", "c0"): 1, ("spam", "c1"): 1, ("other", ""): 3}


def test_app_link_must_be_https(admin):
    _, adm = admin
    for bad in ("http://x.uz/a.apk", "javascript:alert(1)", "https://user@evil.uz/a.apk", "https://x.uz/a b", 5):
        assert adm.patch("/api/v1/admin/settings", json={"values": {"app.android_url": bad}}).status_code == 400, bad
    good = "https://github.com/x/y/releases/download/app-1.1.0/VEMORA.apk"
    assert adm.patch("/api/v1/admin/settings", json={"values": {"app.android_url": good, "app.android_version": "1.1.0"}}).status_code == 200
    assert Api().get("/api/v1/site").json()["app.android_url"] == good
    assert adm.patch("/api/v1/admin/settings", json={"values": {"app.android_url": ""}}).status_code == 200
