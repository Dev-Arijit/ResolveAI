from secrets import token_hex
from unittest.mock import AsyncMock, patch

import httpx
import pytest
from fastapi.testclient import TestClient
from google.genai import errors, types
from pydantic import ValidationError

from app.config import Settings
from app.main import create_app

TOKEN = token_hex(32)
HEADERS = {"Authorization": "Bearer " + TOKEN}
PATH = "/api/v1/ai/troubleshoot"
ISSUE = {"message": "My laptop loses Wi-Fi."}


def settings(**kwargs):
    return Settings(_env_file=None, ai_service_token=TOKEN, gemini_api_key=token_hex(20),
                    ai_env="test", **kwargs)


def response(text, finish="STOP"):
    return types.GenerateContentResponse(
        candidates=[types.Candidate(finish_reason=finish, content=types.Content(
            parts=[types.Part(text=text)]))],
        usage_metadata=types.GenerateContentResponseUsageMetadata(total_token_count=22),
    )


@pytest.fixture
def service():
    with TestClient(create_app(settings())) as client:
        yield client


def test_health_and_pairing(service):
    assert service.get("/health").json()["data"]["lastSuccess"] is None
    assert service.app.state.service.client is None
    assert service.get("/api/v1/status", headers=HEADERS).status_code == 200
    assert service.get("/api/v1/status").status_code == 401
    assert service.post(PATH, json=ISSUE, headers={"Authorization": "Bearer wrong"}).status_code == 401
    assert TOKEN not in service.get("/health").text


def test_configuration():
    with pytest.raises(ValidationError):
        settings(ai_request_timeout_seconds=-1)
    with pytest.raises(ValidationError):
        settings(gemini_model="../bad")
    config = Settings(_env_file=None, ai_service_token=TOKEN, gemini_api_key="", ai_env="production")
    with TestClient(create_app(config)) as client:
        assert client.get("/docs").status_code == 404
        assert not client.get("/health").json()["data"]["ready"]
        assert client.post(PATH, json=ISSUE, headers=HEADERS).status_code == 503


@pytest.mark.parametrize("data", [{}, {"message": "  "}, {"message": "a" * 1501},
                                 {**ISSUE, "ticketId": "hidden"}])
def test_validation(service, data):
    result = service.post(PATH, headers=HEADERS, json=data)
    assert result.status_code == 422
    assert "hidden" not in result.text
    assert service.app.state.service.client is None


def test_success_and_quota(service):
    reply = response('{"answer":"Check connectivity.","troubleshootingSteps":["Check Wi-Fi."],'
                     '"followUpQuestion":null,"suggestEscalation":false}')
    with patch("google.genai.models.AsyncModels.generate_content", new_callable=AsyncMock,
               return_value=reply) as generate:
        result = service.post(PATH, json=ISSUE, headers=HEADERS)
        assert result.status_code == 200, result.text
        data = result.json()["data"]
        assert data["usage"]["total"] == 22
        assert data["grounding"] == "general_knowledge"
        assert service.get("/health").json()["data"]["lastSuccess"]
        assert generate.call_args.kwargs["config"].response_json_schema
        assert generate.call_args.kwargs["contents"] == ISSUE["message"]
        for _ in range(6):
            result = service.post(PATH, json=ISSUE, headers=HEADERS)
        assert result.status_code == 429
        assert generate.await_count == 6


@pytest.mark.parametrize("value,code,status", [
    (types.GenerateContentResponse(), "empty", 502),
    (response("private provider response"), "invalid_output", 502),
    (response("{}"), "invalid_output", 502),
    (response("", "SAFETY"), "blocked", 422),
    (response("{}", "MAX_TOKENS"), "invalid_output", 502),
    (httpx.ReadTimeout("private"), "timeout", 504),
    (httpx.ConnectError("private"), "network", 503),
    (errors.ClientError(429, {"message": "private"}), "quota", 429),
    (errors.ClientError(403, {"message": "private"}), "credentials", 502),
    (errors.ClientError(404, {"message": "private"}), "model", 502),
    (errors.ServerError(503, {"message": "private"}), "provider", 502),
])
def test_failures(service, value, code, status):
    with patch("google.genai.models.AsyncModels.generate_content", new_callable=AsyncMock) as mock:
        if isinstance(value, Exception):
            mock.side_effect = value
        else:
            mock.return_value = value
        res = service.post(PATH, headers=HEADERS, json=ISSUE)
        assert res.status_code == status, res.text
        assert res.json()["error"]["code"] == code
        assert "private" not in res.text
        assert mock.await_count == (2 if code == "provider" else 1)
        assert service.get("/health").json()["data"]["lastSuccess"] is None

