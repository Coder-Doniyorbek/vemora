"""Log in with Telegram: no email, password or typed code.

1. The site calls ``start``: it gets a t.me deep link and a poll token (kept by that browser only).
2. The person opens the link; the bot (``on_start``) shows who is logging in and asks to confirm,
   with a warning not to confirm a login they did not start themselves.
3. Pressing "Confirm" (``on_callback``) finds the VEMORA account linked to this Telegram account,
   or creates a customer account for it, and marks the request confirmed.
4. The starting browser's ``poll`` then receives a normal session, exactly once.

Staff accounts never log in this way: admins keep password + MFA. A request lives 10 minutes,
both tokens are stored only as SHA-256 hashes, and only the Telegram user who opened the link
can confirm it.
"""

from __future__ import annotations

from datetime import timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session as DB

from app.core.config import settings
from app.core.db import utcnow
from app.models import Role, TelegramAccount, TelegramLoginRequest, User, UserProfile, UserRole
from app.models.enums import ActorType as A
from app.models.enums import RoleName
from app.security.crypto import hash_password, new_token, sha256_hex
from app.services.audit import audit
from app.services.settings_service import get_setting

TTL_MINUTES = 10
START_PREFIX = "login_"
CALLBACK_OK = "tgl:ok:"
CALLBACK_NO = "tgl:no:"
# Accounts made by Telegram login have no mailbox. This reserved domain (RFC 2606) never receives mail.
PLACEHOLDER_DOMAIN = "telegram.invalid"

TEXT = {
    "uz": {
        "ask": "🔐 <b>VEMORA saytiga kirish</b>\n\nHisob: <b>{name}</b>\n\nHozir VEMORA saytida «Telegram orqali kirish» tugmasini o'zingiz bosgan bo'lsangiz, «Tasdiqlash»ni bosing.\n\n⚠️ Agar bosmagan bo'lsangiz yoki havolani sizga kimdir yuborgan bo'lsa, TASDIQLAMANG.",
        "ok": "✅ Tasdiqlash", "no": "✖️ Bekor qilish",
        "done": "✅ Kirish tasdiqlandi. Saytga qayting — u o'zi ochiladi.",
        "cancelled": "Kirish bekor qilindi.",
        "expired": "Bu havola eskirgan. Saytda «Telegram orqali kirish» tugmasini qayta bosing.",
        "staff": "Administrator hisobi Telegram orqali kira olmaydi. Saytda email va parol bilan kiring.",
        "inactive": "Bu hisob o'chirilgan. Yordam uchun saytdagi «Aloqa» sahifasiga yozing.",
        "closed": "Hozir yangi ro'yxatdan o'tish yopiq.",
    },
    "ru": {
        "ask": "🔐 <b>Вход на сайт VEMORA</b>\n\nАккаунт: <b>{name}</b>\n\nЕсли вы только что сами нажали «Войти через Telegram» на сайте VEMORA, нажмите «Подтвердить».\n\n⚠️ Если не нажимали или ссылку вам кто-то прислал — НЕ ПОДТВЕРЖДАЙТЕ.",
        "ok": "✅ Подтвердить", "no": "✖️ Отмена",
        "done": "✅ Вход подтверждён. Вернитесь на сайт — он откроется сам.",
        "cancelled": "Вход отменён.",
        "expired": "Ссылка устарела. Нажмите «Войти через Telegram» на сайте ещё раз.",
        "staff": "Аккаунт администратора не может входить через Telegram. Войдите по email и паролю.",
        "inactive": "Этот аккаунт отключён. Напишите нам через страницу «Контакты».",
        "closed": "Регистрация сейчас закрыта.",
    },
    "en": {
        "ask": "🔐 <b>Log in to VEMORA</b>\n\nAccount: <b>{name}</b>\n\nIf you just pressed “Log in with Telegram” on the VEMORA site yourself, press “Confirm”.\n\n⚠️ If you did not, or someone sent you this link, DO NOT confirm.",
        "ok": "✅ Confirm", "no": "✖️ Cancel",
        "done": "✅ Login confirmed. Go back to the site — it continues by itself.",
        "cancelled": "Login cancelled.",
        "expired": "This link has expired. Press “Log in with Telegram” on the site again.",
        "staff": "Administrator accounts cannot log in with Telegram. Use email and password.",
        "inactive": "This account is disabled. Please contact us via the Contact page.",
        "closed": "Registration is currently closed.",
    },
}


class LoginNotAvailable(Exception):
    pass


def available() -> bool:
    return bool(settings.TELEGRAM_BOT_TOKEN and settings.TELEGRAM_BOT_USERNAME and settings.TELEGRAM_WEBHOOK_SECRET)


def lang_of(tg_user: dict) -> str:
    code = (tg_user.get("language_code") or "")[:2].lower()
    return code if code in ("ru", "en") else "uz"


def tr(tg_user: dict, key: str) -> str:
    return TEXT[lang_of(tg_user)][key]


def is_placeholder_email(email: str | None) -> bool:
    return bool(email) and email.lower().endswith("@" + PLACEHOLDER_DOMAIN)


def _display_name(tg_user: dict) -> str:
    name = " ".join(p for p in (tg_user.get("first_name"), tg_user.get("last_name")) if p).strip()
    return (name or (tg_user.get("username") or "") or "Telegram")[:200]


def start(db: DB, *, ip: str | None) -> dict:
    if not available():
        raise LoginNotAvailable()
    code, poll = new_token(18), new_token(32)
    now = utcnow()
    db.add(TelegramLoginRequest(code_hash=sha256_hex(code), poll_hash=sha256_hex(poll), created_at=now,
                                expires_at=now + timedelta(minutes=TTL_MINUTES), ip_address=ip))
    db.commit()
    bot = settings.TELEGRAM_BOT_USERNAME.lstrip("@")
    return {"url": f"https://t.me/{bot}?start={START_PREFIX}{code}", "poll_token": poll, "expires_in": TTL_MINUTES * 60}


def _live(row: TelegramLoginRequest | None) -> bool:
    return row is not None and row.expires_at > utcnow() and row.confirmed_at is None and row.cancelled_at is None and row.used_at is None


def on_start(db: DB, code: str, tg_user: dict, chat_id: int) -> None:
    """Bot side of step 2: replies with the confirmation question (or why it cannot)."""
    from app.telegram.client import esc, send_confirm, send_message

    row = db.scalar(select(TelegramLoginRequest).where(TelegramLoginRequest.code_hash == sha256_hex(code)).with_for_update())
    if not _live(row) or (row.telegram_user_id is not None and row.telegram_user_id != int(tg_user["id"])):
        db.rollback()
        send_message(chat_id, tr(tg_user, "expired"))
        return
    row.telegram_user_id = int(tg_user["id"])
    db.commit()
    acct = db.scalar(select(TelegramAccount).where(TelegramAccount.telegram_user_id == int(tg_user["id"])))
    user = db.get(User, acct.user_id) if acct else None
    name = (user.profile.full_name if user and user.profile and user.profile.full_name else "") or _display_name(tg_user)
    send_confirm(chat_id, tr(tg_user, "ask").format(name=esc(name)),
                 [(tr(tg_user, "ok"), f"{CALLBACK_OK}{row.id}"), (tr(tg_user, "no"), f"{CALLBACK_NO}{row.id}")])


def _account_for(db: DB, tg_user: dict, chat_id: int) -> tuple[User | None, str | None]:
    """The VEMORA account for this Telegram user, created if needed. Returns (user, refusal key)."""
    tg_id = int(tg_user["id"])
    acct = db.scalar(select(TelegramAccount).where(TelegramAccount.telegram_user_id == tg_id))
    user = db.get(User, acct.user_id) if acct else None
    if user is None:
        email = f"tg{tg_id}@{PLACEHOLDER_DOMAIN}"
        user = db.scalar(select(User).where(User.email == email))
    if user is not None:
        if user.is_staff:
            return None, "staff"
        if not user.is_active or user.deleted_at is not None:
            return None, "inactive"
    else:
        if not get_setting(db, "auth.registration_enabled"):
            return None, "closed"
        # Telegram has proven who this is; the account has no mailbox and no usable password
        # (a random one nobody knows), so the email step does not apply to it.
        user = User(email=f"tg{tg_id}@{PLACEHOLDER_DOMAIN}", password_hash=hash_password(new_token(32)), email_verified_at=utcnow())
        user.profile = UserProfile(full_name=_display_name(tg_user), language=lang_of(tg_user))
        db.add(user)
        db.flush()
        role = db.scalar(select(Role).where(Role.name == RoleName.CUSTOMER))
        if role:
            db.add(UserRole(user_id=user.id, role_id=role.id, created_at=utcnow()))
        audit(db, "auth.registered", actor_id=user.id, actor_type=A.CUSTOMER, entity_type="user", entity_id=user.id, data={"via": "telegram"})
    if acct is None:
        acct = db.scalar(select(TelegramAccount).where(TelegramAccount.user_id == user.id))
        if acct is None:
            acct = TelegramAccount(user_id=user.id, telegram_user_id=tg_id, chat_id=chat_id, linked_at=utcnow())
            db.add(acct)
        acct.telegram_user_id = tg_id
    acct.chat_id = chat_id
    acct.username = (tg_user.get("username") or "")[:64] or None
    return user, None


def on_callback(db: DB, cq: dict) -> None:
    """Bot side of step 3: the Confirm / Cancel buttons."""
    from app.telegram.client import answer_callback, edit_message

    data = cq.get("data") or ""
    tg_user = cq.get("from") or {}
    msg = cq.get("message") or {}
    chat_id = (msg.get("chat") or {}).get("id")
    confirm = data.startswith(CALLBACK_OK)
    try:
        req_id = int(data.split(":")[2])
    except (IndexError, ValueError):
        return
    row = db.scalar(select(TelegramLoginRequest).where(TelegramLoginRequest.id == req_id).with_for_update())
    # only the Telegram user who opened the link may answer it
    if not _live(row) or row.telegram_user_id != int(tg_user.get("id") or 0) or not chat_id:
        db.rollback()
        reply = tr(tg_user, "expired")
    elif not confirm:
        row.cancelled_at = utcnow()
        db.commit()
        reply = tr(tg_user, "cancelled")
    else:
        user, refusal = _account_for(db, tg_user, int(chat_id))
        if user is None:
            row.cancelled_at = utcnow()
            reply = tr(tg_user, refusal or "expired")
        else:
            row.user_id = user.id
            row.confirmed_at = utcnow()
            reply = tr(tg_user, "done")
        db.commit()
    try:
        answer_callback(cq.get("id", ""))
        if chat_id and msg.get("message_id"):
            edit_message(chat_id, msg["message_id"], reply)
    except Exception:
        pass


def poll(db: DB, poll_token: str) -> tuple[str, User | None]:
    """Step 4. Returns ("pending" | "expired" | "ok", user). "ok" is returned once."""
    row = db.scalar(select(TelegramLoginRequest).where(TelegramLoginRequest.poll_hash == sha256_hex(poll_token)).with_for_update())
    if row is None or row.used_at is not None or row.cancelled_at is not None or row.expires_at <= utcnow():
        db.rollback()
        return "expired", None
    if row.confirmed_at is None or row.user_id is None:
        db.rollback()
        return "pending", None
    user = db.get(User, row.user_id)
    row.used_at = utcnow()
    if user is None or not user.is_active or user.deleted_at is not None or user.is_staff:
        db.commit()
        return "expired", None
    return "ok", user
