import secrets
from collections import deque
from time import monotonic
from typing import Annotated

from fastapi import APIRouter, Depends, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from .errors import ServiceError
from .schemas import Health, HealthResponse, Issue, Response

router = APIRouter()
bearer = HTTPBearer(auto_error=False)


def authenticate(request: Request, auth: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)]):
    settings = request.app.state.service.settings
    if not settings.token_ready:
        raise ServiceError(503, "token_missing", "Service authentication is not configured.")
    if not auth or not secrets.compare_digest(
        auth.credentials.encode(), settings.ai_service_token.get_secret_value().encode()
    ):
        raise ServiceError(401, "unauthorized", "Service authentication failed.")


@router.get("/health", response_model=HealthResponse)
async def health(request: Request):
    """Local readiness only. Use the protected status route to check service pairing."""
    service = request.app.state.service
    settings = service.settings
    return HealthResponse(data=Health(
        version=request.app.version, configured=settings.configured,
        ready=settings.configured and settings.token_ready,
        model=settings.gemini_model, lastSuccess=service.last_success,
        latencyMs=service.latency,
    ))


@router.get("/api/v1/status", dependencies=[Depends(authenticate)])
async def status(request: Request) -> HealthResponse:
    """Check Express credentials without spending Gemini quota."""
    return await health(request)


@router.post("/api/v1/ai/troubleshoot", dependencies=[Depends(authenticate)])
async def troubleshoot(issue: Issue, request: Request) -> Response:
    """Generate general advice. This operation uses provider quota when configured."""
    calls: deque = request.app.state.calls
    now = monotonic()
    while calls and calls[0] <= now - 60:
        calls.popleft()
    if len(calls) >= 6:
        raise ServiceError(429, "limited", "Too many AI requests. Wait a minute.")
    calls.append(now)
    return Response(data=await request.app.state.service.troubleshoot(issue.message))

