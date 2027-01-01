import asyncio
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.automation import Draft, Issue, Plan, prepare, TOOLS
from app.config import Settings
from app.errors import ServiceError
from app.main import create_app
from evaluate_triage import metrics

fields = dict(title="VPN outage", description="VPN stopped working after login.",
              category="Network and Connectivity", priority="Medium",
              categoryReason="VPN", priorityReason="One user", impact="Three sites offline",
              attemptedSteps=["Restarted laptop", "Changed router"], missingInformation=["Error code"],
              needsClarification=True, nextAction="Check details", intent="technical_issue")


def test_summary_keeps_only_reported_actions():
    service = SimpleNamespace(settings=Settings(_env_file=None),
                              structured=AsyncMock(return_value=(Draft(**fields), None, 13)))
    issue = Issue(reports=["My VPN stopped working.", "Restarted laptop but still offline."],
                  mode="conversation")
    result = asyncio.run(prepare(service, issue))
    assert result["draft"].attemptedSteps == ["Restarted laptop"]
    assert result["draft"].impact is None
    assert result["latencyMs"] == 13
    assert service.structured.await_count == 1


@pytest.mark.parametrize("bad", [dict(category="Payroll"), dict(priority="Critical"),
                                 dict(confirmed=True), dict(attemptedSteps=[1])])
def test_draft_rejects_invalid_fields(bad):
    with pytest.raises(ValidationError):
        Draft(**{**fields, **bad})


def test_native_declarations_and_intents():
    cfg = Plan.config("Instructions")
    assert cfg.automatic_function_calling.disable
    assert {f.name for f in cfg.tools[0].function_declarations} == set(TOOLS)
    valid = SimpleNamespace(name="get_ticket_status", args={"number": "RES-1001"})
    assert Plan.parse_calls([valid])["args"] == valid.args
    follow = SimpleNamespace(name="search_knowledge_base", args={"intent": "follow_up"})
    assert Plan.parse_calls([follow])["args"]["intent"] == "follow_up"
    with pytest.raises(ServiceError):
        Plan.parse_calls([valid, valid])


@pytest.mark.parametrize("name,args", [
    ("approve", {}), ("delete_ticket", {}), ("prepare_ticket_draft", {"confirmed": True}),
    ("get_ticket_status", {"number": {"$gt": 0}}), ("get_ticket_status", {"number": "123"}),
    ("list_my_tickets", {"owner": "other"}), ("list_my_tickets", {"limit": 500})])
def test_invalid_tool(name, args):
    with pytest.raises(ServiceError):
        Plan.parse_calls([SimpleNamespace(name=name, args=args)])


def test_internal_routes_require_service_auth():
    with TestClient(create_app(Settings(_env_file=None, ai_service_token="a"*40))) as client:
        for path in ("agent", "prepare-ticket"):
            assert client.post("/api/v1/ai/"+path, json={}).status_code == 401


def test_metrics_include_invalid_output():
    rows = [dict(category="Software", expected="Software", priority="Low",
                 referencePriority="High", ms=100), {"error": "invalid_output"}]
    scores = metrics(rows)
    assert scores["categoryAccuracy"] == scores["macroF1"] == 1
    assert scores["invalidRate"] == 0.5 and scores["priorityAgreement"] == 0
