"""Contact-page AI helper: answers any question about VIMORA, and only about VIMORA.

* Knowledge comes from the live database (catalog, prices, FAQ, published policies, payment
  methods, local-area rules) plus a short list of fixed platform facts — never from guesses.
* Anything unrelated to the platform (homework, maths, general questions, essays, code for
  something else...) gets a fixed, polite "please ask about the platform" answer.
* Obvious off-topic input (a bare maths expression) is refused without calling the model.
* Private data (e.g. the owner's pickup address) is never part of the knowledge, so it cannot leak.
"""

from __future__ import annotations

import json
import re

from sqlalchemy import String, cast, or_, select
from sqlalchemy.orm import Session as DB

from app.ai import manager, prompts
from app.ai.assistant import _price_info, _service_card
from app.ai.providers.base import AIProviderError
from app.core.errors import ConfigurationRequired
from app.core.i18n import pick
from app.models import FAQItem, Service, ServiceArea, StaticPage
from app.services.settings_service import get_setting

LANG_NAME = {"uz": "Uzbek (Latin script)", "en": "English", "ru": "Russian"}

OFF_TOPIC = {
    "uz": "Kechirasiz, men faqat VIMORA platformasi haqidagi savollarga javob beraman: xizmatlar, narxlar, buyurtma berish, to'lov va natijani olish. "
          "Platforma haqida savolingiz bo'lsa, bemalol so'rang!",
    "en": "Sorry, I can only answer questions about the VIMORA platform: services, prices, ordering, payment and getting your result. "
          "Feel free to ask anything about the platform!",
    "ru": "Извините, я отвечаю только на вопросы о платформе VIMORA: услуги, цены, оформление заказа, оплата и получение результата. "
          "Спрашивайте о платформе — с радостью помогу!",
}
UNAVAILABLE = {
    "uz": "AI yordamchi hozir ishlamayapti. Savolingizni «Jamoaga yozish» orqali yuboring — odatda bir ish kuni ichida javob beramiz.",
    "en": "The AI helper is not available right now. Please send your question to the team — we usually reply within one working day.",
    "ru": "ИИ-помощник сейчас недоступен. Отправьте вопрос команде — обычно отвечаем в течение рабочего дня.",
}
FAILED = {
    "uz": "Javob tayyorlashda muammo bo'ldi. Iltimos, savolni boshqacharoq yozing yoki jamoaga yuboring.",
    "en": "Something went wrong while preparing the answer. Please rephrase the question or send it to the team.",
    "ru": "Не удалось подготовить ответ. Переформулируйте вопрос или отправьте его команде.",
}

# a message made only of numbers, letters-as-variables and maths symbols ("2x+5=17", "(3+4)*2 ?")
_MATH_ONLY = re.compile(r"^[\s\d.,+\-*/^=()<>%xXyYzZ√π:?!]+$")
_MATH_TASK = re.compile(r"\d\s*[+\-*/^=]\s*\d|\b(sin|cos|tg|log|integral|derivative|tenglama|misol|masala|yechib|уравнение|реши|задач)\w*", re.I)

LINKS = {"/services", "/custom-order", "/contact", "/faq", "/register", "/login", "/dashboard", "/terms", "/privacy", "/refund-policy", "/service-policy", "/ai-notice", "/#composer"}

FACTS = """
- VIMORA is an online platform in Uzbekistan for computer and digital services (documents, Excel, design, websites, Telegram bots, programming, remote computer help, lessons and more). A small professional team does the work; suitable tasks are prepared with AI, and EVERY result is checked by a person before delivery.
- Languages: Uzbek, English, Russian. Customers need a free account with a verified email to order (pages /register, /login). Orders, messages, payments and results are in the personal cabinet (/dashboard).
- How ordering works: 1) choose a service (/services) or describe a custom task (/custom-order) — a custom request is free; 2) price: fixed prices are shown on the service page, "from" prices and custom tasks get an exact quotation from the specialist (usually within one working day); 3) deposit: after accepting the quote the customer pays a deposit (its size is shown at checkout); work starts after the deposit is confirmed; 4) work; 5) human review; 6) the customer pays the remaining amount and downloads the files; revisions can be requested.
- Service modes: ONLINE = done over the internet for all of Uzbekistan; REMOTE = remote computer help through AnyDesk or similar, only with the customer's consent, the customer watches the screen and can stop any time; VIMORA never asks for passwords or bank card data; LOCAL = physical service only in the listed area.
- LOCAL services (printing, copying, scanning on an A4 printer) are available ONLY in the area listed for them. Handover: pickup or a meeting in the village; cash is allowed for LOCAL orders. The exact pickup place is shared privately in the order once the work is ready — never give an address.
- There is no courier/delivery service and no partner/franchise program. Do not promise discounts, deadlines or prices that are not in the catalog below.
- The AI helper on the home page (/#composer) suggests the right service for a task.
- To reach people: the contact form on /contact (the "Write to the team" tab); the reply comes by email.
"""

SUPPORT = prompts.SECURITY_PREAMBLE + """

You are VIMORA's help assistant on the Contact page. Answer in {language}.
You ONLY answer questions about the VIMORA platform: its services, prices, ordering, payment, deadlines, delivery of results, accounts,
policies, local services and how to contact the team. Use ONLY the knowledge below. If something is not in the knowledge, say you are
not sure and suggest writing to the team. Never invent prices, phone numbers, addresses, discounts or guarantees. Never claim to be a human.

OFF-TOPIC: if the message is not about VIMORA — e.g. school/university homework, maths or physics problems, solving exercises,
writing an essay or code for the customer right here, general knowledge, news, jokes, personal advice, other companies — set
"on_topic": false and leave "reply" empty. (Asking whether VIMORA OFFERS a kind of service is on topic: answer from the catalog.)

PLATFORM FACTS:
{facts}
PAYMENT METHODS AVAILABLE NOW: {payments}
LOCAL AREAS: {areas}
SERVICE CATALOG (slug | name | category | mode | area | price):
{catalog}
FAQ:
{faq}
PUBLISHED POLICIES (excerpts):
{policies}

Return JSON:
{{"on_topic": bool,
  "reply": str (helpful, warm, concrete; max 120 words; plain text, short paragraphs or "- " bullet lines allowed; in {language}),
  "service_slugs": [str] (0-3 slugs from the catalog that fit the question),
  "links": [str] (0-2 of: {links}),
  "handoff": bool (true if a person must answer: order-specific problems, complaints, refunds for a concrete order, partnership offers, or you are not sure)}}"""


def _catalog(db: DB) -> tuple[list[Service], str]:
    rows = list(db.scalars(select(Service).where(Service.is_active.is_(True), Service.archived_at.is_(None)).order_by(Service.sort_order).limit(200)).unique())
    lines = []
    for s in rows:
        p = _price_info(s, "en") or {}
        price = "individual quote" if p.get("type") == "CUSTOM_QUOTE" else f"{'from ' if p.get('type') == 'STARTING_FROM' else ''}{p.get('label')}{' per ' + p['unit'] if p.get('unit') else ''}"
        lines.append(f"{s.slug} | {pick(s.name, 'en')} / {pick(s.name, 'uz')} | {s.category.slug} | {s.service_mode or 'ONLINE'} | "
                     f"{s.service_area.slug if s.service_area else 'all Uzbekistan'} | {price}")
    return rows, "\n".join(lines)


def _faq(db: DB, lang: str) -> str:
    items = db.scalars(select(FAQItem).where(FAQItem.is_published.is_(True)).order_by(FAQItem.sort_order).limit(40)).all()
    return "\n".join(f"Q: {pick(f.question, lang)}\nA: {pick(f.answer, lang)[:600]}" for f in items) or "(none)"


def _policies(db: DB, lang: str) -> str:
    pages = db.scalars(select(StaticPage).where(StaticPage.is_published.is_(True), StaticPage.slug.in_(["refund-policy", "terms", "service-policy", "ai-notice", "about"]))).all()
    return "\n".join(f"[{p.slug}] {re.sub(r'\s+', ' ', pick(p.body, lang))[:1200]}" for p in pages) or "(none published)"


def _payments(db: DB) -> str:
    from app.payments.providers import adapters

    disabled = get_setting(db, "payments.disabled_providers") or []
    manual = adapters(bool(get_setting(db, "payments.manual_enabled")), "x")
    names = [str(k) for k, a in manual.items() if k not in disabled and a.configured()]
    return ", ".join(names) if names else "online payment methods are shown at checkout (none configured yet)"


def _areas(db: DB) -> str:
    rows = db.scalars(select(ServiceArea).where(ServiceArea.is_active.is_(True), ServiceArea.local_services_enabled.is_(True))).all()
    return ", ".join(f"{a.slug} ({pick(a.name, 'en')}, {a.district} district, {a.region})" for a in rows) or "(none)"


def _fallback(db: DB, message: str, lang: str) -> dict:
    """No AI: best FAQ match + keyword service suggestions."""
    from app.ai.assistant import keyword_suggestions

    words = [w for w in re.findall(r"\w{4,}", message.lower())[:10]]
    faq = None
    if words:
        conds = [cast(FAQItem.question, String).ilike(f"%{w}%") for w in words] + [cast(FAQItem.answer, String).ilike(f"%{w}%") for w in words]
        faq = db.scalar(select(FAQItem).where(FAQItem.is_published.is_(True), or_(*conds)).order_by(FAQItem.sort_order).limit(1))
    reply = f"{pick(faq.question, lang)}\n{pick(faq.answer, lang)}" if faq else UNAVAILABLE.get(lang, UNAVAILABLE["uz"])
    return {"ai_available": False, "on_topic": True, "reply": reply, "services": keyword_suggestions(db, message, lang, 3), "links": ["/faq"], "handoff": faq is None}


def obviously_off_topic(message: str) -> bool:
    m = message.strip()
    return bool(m) and (_MATH_ONLY.match(m) is not None or (len(m) < 300 and len(_MATH_TASK.findall(m)) >= 2))


def support_answer(db: DB, *, message: str, history: list[dict], lang: str, user_id: int | None) -> dict:
    lang = lang if lang in LANG_NAME else "uz"
    if obviously_off_topic(message):
        return {"ai_available": True, "on_topic": False, "reply": OFF_TOPIC[lang], "services": [], "links": [], "handoff": False}
    if not (get_setting(db, "ai.enabled") and get_setting(db, "ai.support_enabled") is not False and manager.ai_available(db)):
        return _fallback(db, message, lang)
    services, catalog = _catalog(db)
    system = SUPPORT.format(language=LANG_NAME[lang], facts=FACTS.strip(), payments=_payments(db), areas=_areas(db), catalog=catalog,
                            faq=_faq(db, lang), policies=_policies(db, lang), links=", ".join(sorted(LINKS)))
    convo = "\n".join(f"{'assistant' if h.get('role') == 'assistant' else 'user'}: {str(h.get('content', ''))[:1500]}" for h in history[-8:])
    user = prompts.wrap_untrusted("contact_chat", (convo + "\nuser: " if convo else "user: ") + message[:2000])
    try:
        res = manager.call(db, purpose="support", system=system, user=user, user_id=user_id, max_tokens=700, retries=1)
        data = manager.parse_json(res.text)
    except (ValueError, json.JSONDecodeError, AIProviderError):
        db.commit()
        return {"ai_available": True, "on_topic": True, "reply": FAILED[lang], "services": [], "links": ["/contact"], "handoff": True, "error": "AI_OUTPUT_INVALID"}
    except (ConfigurationRequired, manager.BudgetExceeded, manager.AIDisabled):
        return _fallback(db, message, lang)
    db.commit()
    if not data.get("on_topic", True):
        return {"ai_available": True, "on_topic": False, "reply": OFF_TOPIC[lang], "services": [], "links": [], "handoff": False}
    by_slug = {s.slug: s for s in services}
    picked = [by_slug[s] for s in (data.get("service_slugs") or []) if isinstance(s, str) and s in by_slug][:3]
    links = [x for x in (data.get("links") or []) if x in LINKS][:2]
    reply = str(data.get("reply") or "").strip()[:1500] or FAILED[lang]
    return {"ai_available": True, "on_topic": True, "reply": reply, "services": [_service_card(s, lang) for s in picked], "links": links, "handoff": bool(data.get("handoff"))}
