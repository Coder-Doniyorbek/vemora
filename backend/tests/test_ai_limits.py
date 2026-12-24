"""The AI must degrade politely and must not spend or deliver when it should not."""

from decimal import Decimal

import pytest

from app.ai import automation, manager
from app.ai.providers.base import AIProviderError, AIResult
from app.core.config import settings
from app.models import AIExecution, Order
from app.models.enums import OrderStatus as S
from app.services.settings_service import set_setting
from tests.conftest import Api, place_fixed_order


@pytest.fixture
def ai_on(db, monkeypatch):
    monkeypatch.setattr(settings, "AI_PROVIDER", "anthropic")
    monkeypatch.setattr(settings, "AI_API_KEY", "test-key-xxxxxxxx")
    monkeypatch.setattr(settings, "AI_MODEL", "test-model")
    set_setting(db, "ai.enabled", True, actor_id=None)
    db.commit()


@pytest.mark.parametrize("problem", [AIProviderError("invalid api key"), manager.BudgetExceeded("spent"), manager.AIDisabled("off")])
def test_home_page_assistant_survives_ai_problems(ai_on, catalog, monkeypatch, problem):
    def broken(*a, **k):
        raise problem

    monkeypatch.setattr(manager, "call", broken)
    r = Api().post("/api/v1/ai/assist", json={"message": "I need a telegram bot for my shop", "language": "en"})
    assert r.status_code == 200, r.text
    assert r.json()["ai_available"] is False
    assert [s["slug"] for s in r.json()["suggestions"]] == ["telegram-bot"]


def test_model_without_a_price_still_counts_against_the_budget():
    res = AIResult(text="", input_tokens=1_000_000, output_tokens=1_000_000, model="m", latency_ms=1)
    choice = manager.ModelChoice("openai", "k", None, "m", Decimal(0), Decimal(0), 100, 0)
    assert manager.cost_of(choice, res) == manager.UNPRICED_INPUT + manager.UNPRICED_OUTPUT
    choice.input_cost, choice.output_cost = Decimal(1), Decimal(2)
    assert manager.cost_of(choice, res) == 3


def test_nothing_is_delivered_automatically_after_money_went_back(customer, catalog, db):
    _, api = customer
    set_setting(db, "ai.delivery_mode", "AUTO", actor_id=None)
    db.commit()
    order = db.get(Order, place_fixed_order(api)["id"])
    order.paid_minor = order.total_minor = 100_000_00
    order.refunded_minor = 30_000_00
    order.status = S.AI_REVIEW_REQUIRED
    report: dict = {}
    assert automation.try_auto_deliver(db, AIExecution(order_id=order.id), order, report) is False
    assert "refunded" in report["auto_delivery"]
    order.status = S.READY_FOR_DELIVERY
    assert automation.release_if_auto(db, order) == 0
    db.rollback()
