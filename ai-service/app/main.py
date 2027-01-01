import json
import logging
from collections import deque
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from starlette.exceptions import HTTPException

from .config import load_settings
from .errors import ServiceError, failure
from .gemini import GeminiService
from .routes import router
from .documents import documents
from .rag import router as rag
from .automation import automation
from .vectors import Index

logger = logging.getLogger("uvicorn.error")
for name in ("google_genai", "google.genai", "httpx", "httpx2"):
    logging.getLogger(name).setLevel(logging.CRITICAL)


def create_app(settings):
    @asynccontextmanager
    async def lifespan(app):
        app.state.service = GeminiService(settings)
        app.state.calls = deque()
        app.state.processing = False
        app.state.index = Index(settings)
        try:
            yield
        finally:
            await app.state.service.close()

    app = FastAPI(
        title="ResolveAI internal support", version="1.0.0", lifespan=lifespan,
        openapi_url=None if settings.ai_env == "production" else "/openapi.json",
        redoc_url=None,
    )

    @app.middleware("http")
    async def safe_log(request: Request, call_next):
        try:
            response = await call_next(request)
        except Exception:
            # Never log provider exceptions, request contents or credentials.
            response = failure(500, "internal", "AI service error.")
        route = request.scope.get("route")
        logger.info(json.dumps({"route": getattr(route, "name", "unknown"),
                                "status": response.status_code}))
        response.headers["Cache-Control"] = "no-store"
        return response

    @app.exception_handler(ServiceError)
    async def service_error(request, error):
        return failure(error.status, error.code, error.message)

    @app.exception_handler(RequestValidationError)
    async def invalid(request, error):
        if request.url.path in ("/api/v1/ai/agent", "/api/v1/ai/prepare-ticket"):
            return failure(422, "validation", "Invalid support request.")
        if request.url.path.startswith("/api/v1/rag/"):
            return failure(422, "validation", "Invalid retrieval request.")
        return failure(422, "validation", "Send only a message of 5 to 1,500 characters.")

    @app.exception_handler(HTTPException)
    async def http_error(request, error):
        return failure(error.status_code, "http", "Request rejected.")

    app.include_router(router)
    app.include_router(documents)
    app.include_router(rag)
    app.include_router(automation)
    return app


app = create_app(load_settings())
