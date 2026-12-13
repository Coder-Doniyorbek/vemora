"""Contact-page AI helper: platform questions only, safe fallbacks, no private data in the prompt."""

import json

import pytest

from app.ai import manager as ai_manager
from app.ai.support import OFF_TOPIC, obviously_off_topic
from app.cli import seed_catalog
from app.core.config import settings
from app.models import ServiceArea
from app.services.settings_service import set_setting
from sqlalchemy import select
from tests.conftest import Api


@pytest.fixture
def catalog(db):
    seed_catalog()
    area = db.scalar(select(ServiceArea).where(ServiceArea.slug == "qarapchi"))
    area.pickup_address = "SECRET-STREET 7"
    db.commit()


@pytest.fixture
def ai(db, monkeypatch):
    monkeypatch.setattr(settings, "AI_PROVIDER", "anthropic")
    monkeypatch.setattr(settings, "AI_API_KEY", "test-key-xxxxxxxx")
    monkeypatch.setattr(settings, "AI_MODEL", "test-model")
    set_setting(db, "ai.enabled", True, actor_id=None)
    db.commit()
    calls = []

    def answer(data):
        class Res:
            text = json.dumps(data)

        def fake(db_, **kw):
            calls.append(kw)
            return Res()

        monkeypatch.setattr(ai_manager, "call", fake)

    return answer, calls


def ask(msg, lang="uz", history=None):
    return Api().post("/api/v1/support/chat", json={"message": msg, "language": lang, "history": history or []}).json()


def test_maths_homework_is_refused_without_calling_the_model(db, catalog, ai):
    answer, calls = ai
    answer({"on_topic": True, "reply": "x = 6"})
    for msg in ("2x+5=17", "(3+4)*2 = ?", "12/4+7*2"):
        r = ask(msg)
        assert r["on_topic"] is False and r["reply"] == OFF_TOPIC["uz"]
    assert calls == []
    assert obviously_off_topic("3x + 4 = 10 tenglamani yechib ber")
    assert not obviously_off_topic("Logotip narxi qancha?")


def test_off_topic_answer_from_model_is_replaced_by_the_fixed_message(db, catalog, ai):
    answer, _ = ai
    answer({"on_topic": False, "reply": "Fotosintez — bu ..."})
    r = ask("Fotosintez nima? Uyga vazifa", lang="ru")
    assert r["on_topic"] is False and r["reply"] == OFF_TOPIC["ru"] and r["services"] == []


def test_platform_question_gets_catalog_cards_and_only_known_links(db, catalog, ai):
    answer, calls = ai
    answer({"on_topic": True, "reply": "Logotip 400 000 so'mdan.", "service_slugs": ["logo-design", "made-up-service"], "links": ["/services", "https://evil.example"], "handoff": False})
    r = ask("Logotip qancha turadi?", history=[{"role": "user", "content": "salom"}, {"role": "assistant", "content": "Salom!"}])
    assert r["on_topic"] and r["reply"].startswith("Logotip")
    assert [s["slug"] for s in r["services"]] == ["logo-design"]
    assert r["links"] == ["/services"]
    system = calls[0]["system"]
    assert "logo-design" in system and "from 400" in system  # live catalog prices are part of the knowledge
    assert "SECRET-STREET" not in system and "SECRET-STREET" not in calls[0]["user"]  # private pickup address never reaches the model
    assert "<untrusted_content" in calls[0]["user"] and calls[0]["purpose"] == "support"


def test_without_ai_a_faq_or_team_hint_is_returned(db, catalog):
    r = ask("Buyurtma qancha vaqtda tayyor bo'ladi?")
    assert r["ai_available"] is False and r["reply"]
