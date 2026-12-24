"""Log in with Telegram: deep link -> bot confirmation -> the starting browser gets the session once."""

import pytest
from sqlalchemy import select

from app.core.config import settings
from app.models import TelegramAccount, User
from tests.conftest import Api, login, make_user

SECRET = "hook-secret-0123456789"
ALICE = {"id": 5550001, "first_name": "Aziza", "last_name": "Karimova", "username": "aziza", "language_code": "uz"}
MALLORY = {"id": 5550002, "first_name": "M"}


@pytest.fixture
def bot(monkeypatch):
    monkeypatch.setattr(settings, "TELEGRAM_BOT_TOKEN", "123:test")
    monkeypatch.setattr(settings, "TELEGRAM_BOT_USERNAME", "vemora_test_bot")
    monkeypatch.setattr(settings, "TELEGRAM_WEBHOOK_SECRET", SECRET)
    sent = []
    monkeypatch.setattr("app.telegram.client.send_message", lambda chat, text, **kw: sent.append(("msg", chat, text)) or {})
    monkeypatch.setattr("app.telegram.client.send_confirm", lambda chat, text, buttons: sent.append(("confirm", chat, text, buttons)) or {})
    monkeypatch.setattr("app.telegram.client.edit_message", lambda chat, mid, text: sent.append(("edit", chat, text)) or {})
    monkeypatch.setattr("app.telegram.client.answer_callback", lambda cid, text="": {})
    return sent


def hook(update: dict):
    r = Api().c.post(f"/api/v1/webhooks/telegram/{SECRET}", json=update, headers={"X-Telegram-Bot-Api-Secret-Token": SECRET})
    assert r.status_code == 200


def open_link(url: str, who: dict):
    code = url.split("?start=")[1]
    hook({"update_id": 1, "message": {"message_id": 1, "text": f"/start {code}", "chat": {"id": who["id"], "type": "private"}, "from": who}})


def press(bot_sent: list, who: dict, ok: bool = True):
    buttons = [m for m in bot_sent if m[0] == "confirm"][-1][3]
    data = buttons[0 if ok else 1][1]
    hook({"update_id": 2, "callback_query": {"id": "cb1", "data": data, "from": who, "message": {"message_id": 9, "chat": {"id": who["id"]}}}})


def start(api: Api) -> dict:
    r = api.post("/api/v1/auth/telegram/start")
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["url"].startswith("https://t.me/vemora_test_bot?start=login_")
    return body


def test_unavailable_without_bot():
    assert Api().get("/api/v1/auth/telegram/available").json() == {"available": False}
    r = Api().post("/api/v1/auth/telegram/start")
    assert r.status_code == 503 and r.json()["error"]["code"] == "TELEGRAM_LOGIN_UNAVAILABLE"


def test_new_customer_logs_in_and_can_order_without_email(bot, db):
    api = Api()
    assert api.get("/api/v1/auth/telegram/available").json() == {"available": True}
    s = start(api)
    assert api.post("/api/v1/auth/telegram/poll", json={"token": s["poll_token"]}).json() == {"status": "pending"}

    open_link(s["url"], ALICE)
    assert bot[-1][0] == "confirm" and "Aziza Karimova" in bot[-1][2]
    assert api.post("/api/v1/auth/telegram/poll", json={"token": s["poll_token"]}).json() == {"status": "pending"}

    press(bot, ALICE)
    assert bot[-1][0] == "edit" and "✅" in bot[-1][2]
    r = api.post("/api/v1/auth/telegram/poll", json={"token": s["poll_token"]})
    body = r.json()
    assert body["status"] == "ok" and body["user"]["telegram_only"] is True and body["user"]["full_name"] == "Aziza Karimova"
    assert "vimora_session" in api.c.cookies
    me = api.get("/api/v1/auth/me").json()["user"]
    assert me["email_verified"] is True and me["is_staff"] is False

    # the verified-email gate does not block a Telegram account
    r = api.post("/api/v1/orders", json={"title": "x", "description": "a" * 40})
    assert r.status_code != 403 or r.json()["error"]["code"] != "EMAIL_NOT_VERIFIED"

    # the session is handed out once
    assert Api().post("/api/v1/auth/telegram/poll", json={"token": s["poll_token"]}).json() == {"status": "expired"}

    # Telegram notifications are linked
    acct = db.scalar(select(TelegramAccount).where(TelegramAccount.telegram_user_id == ALICE["id"]))
    assert acct is not None and acct.chat_id == ALICE["id"] and acct.username == "aziza"

    # logging in again reuses the same account
    api2 = Api()
    s2 = start(api2)
    open_link(s2["url"], ALICE)
    press(bot, ALICE)
    assert api2.post("/api/v1/auth/telegram/poll", json={"token": s2["poll_token"]}).json()["user"]["id"] == body["user"]["id"]
    assert db.scalar(select(User).where(User.email == f"tg{ALICE['id']}@telegram.invalid")) is not None


def test_existing_linked_customer_gets_their_account(bot, db):
    u = make_user(db, "old@example.com")
    db.add(TelegramAccount(user_id=u.id, telegram_user_id=ALICE["id"], chat_id=ALICE["id"], linked_at=u.created_at))
    db.commit()
    api = Api()
    s = start(api)
    open_link(s["url"], ALICE)
    press(bot, ALICE)
    body = api.post("/api/v1/auth/telegram/poll", json={"token": s["poll_token"]}).json()
    assert body["status"] == "ok" and body["user"]["email"] == "old@example.com" and body["user"]["telegram_only"] is False


def test_staff_cannot_log_in_with_telegram(bot, db):
    admin = make_user(db, "boss@example.com", roles=("ADMIN",))
    db.add(TelegramAccount(user_id=admin.id, telegram_user_id=ALICE["id"], chat_id=ALICE["id"], linked_at=admin.created_at))
    db.commit()
    api = Api()
    s = start(api)
    open_link(s["url"], ALICE)
    press(bot, ALICE)
    assert "Administrator" in bot[-1][2]
    assert api.post("/api/v1/auth/telegram/poll", json={"token": s["poll_token"]}).json() == {"status": "expired"}
    assert "vimora_session" not in api.c.cookies


def test_only_the_person_who_opened_the_link_can_confirm(bot, db):
    api = Api()
    s = start(api)
    open_link(s["url"], ALICE)
    press(bot, MALLORY)  # someone else presses the button (e.g. a forwarded message)
    assert api.post("/api/v1/auth/telegram/poll", json={"token": s["poll_token"]}).json() == {"status": "pending"}
    open_link(s["url"], MALLORY)  # nor can they claim the link once Alice opened it
    assert bot[-1][0] == "msg"
    press(bot, ALICE)
    assert api.post("/api/v1/auth/telegram/poll", json={"token": s["poll_token"]}).json()["status"] == "ok"


def test_cancel_and_bad_tokens(bot, db):
    api = Api()
    s = start(api)
    open_link(s["url"], ALICE)
    press(bot, ALICE, ok=False)
    assert api.post("/api/v1/auth/telegram/poll", json={"token": s["poll_token"]}).json() == {"status": "expired"}
    assert db.scalar(select(User).where(User.email == f"tg{ALICE['id']}@telegram.invalid")) is None
    assert api.post("/api/v1/auth/telegram/poll", json={"token": "x" * 40}).json() == {"status": "expired"}
    # the deep-link code is not a poll token
    s2 = start(api)
    code = s2["url"].split("login_")[1]
    assert api.post("/api/v1/auth/telegram/poll", json={"token": code}).json() == {"status": "expired"}


def test_webhook_is_set_on_start_without_dropping_updates(monkeypatch, capsys):
    from app import cli

    calls = []
    monkeypatch.setattr(settings, "TELEGRAM_BOT_TOKEN", "123:test")
    monkeypatch.setattr(settings, "TELEGRAM_WEBHOOK_SECRET", SECRET)
    monkeypatch.setattr(settings, "API_URL", "https://api.example.uz")
    monkeypatch.setattr("app.telegram.client.set_webhook", lambda url, secret, drop_pending=True: calls.append((url, secret, drop_pending)) or {})
    monkeypatch.setattr("app.telegram.client.set_commands", lambda: {})
    assert cli.telegram_webhook() == 0
    assert calls == [(f"https://api.example.uz/api/v1/webhooks/telegram/{SECRET}", SECRET, False)]
    assert SECRET not in capsys.readouterr().out  # the address holds the secret: never printed

    monkeypatch.setattr(settings, "API_URL", "http://localhost:8000")
    assert cli.telegram_webhook() == 1  # Telegram only accepts https
    monkeypatch.setattr(settings, "TELEGRAM_BOT_TOKEN", "")
    assert cli.telegram_webhook() == 0  # no bot: nothing to do


def test_admin_sees_how_to_reach_a_telegram_customer(bot, db):
    api = Api()
    s = start(api)
    open_link(s["url"], ALICE)
    press(bot, ALICE)
    uid = api.post("/api/v1/auth/telegram/poll", json={"token": s["poll_token"]}).json()["user"]["id"]
    make_user(db, "boss@example.com", roles=("ADMIN",))
    admin = login("boss@example.com")
    row = next(c for c in admin.get("/api/v1/admin/customers").json()["items"] if c["id"] == uid)
    assert row["telegram_only"] is True and row["telegram_username"] == "aziza" and row["telegram_linked"] is True
    detail = admin.get(f"/api/v1/admin/customers/{uid}").json()
    assert detail["telegram_username"] == "aziza"
    boss = next(c for c in admin.get("/api/v1/admin/customers").json()["items"] if c["email"] == "boss@example.com")
    assert boss["telegram_only"] is False and boss["telegram_username"] is None and boss["telegram_linked"] is False
