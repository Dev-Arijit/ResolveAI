import asyncio
from datetime import datetime, timezone
from time import perf_counter

import httpx
import httpx2
from google import genai
from google.genai import errors, types
from pydantic import ValidationError

from .errors import ServiceError
from .prompts import SUPPORT
from .schemas import Advice, Result, Usage


def parse_response(response, schema=Advice):
    feedback = response.prompt_feedback
    reason = getattr(feedback, "block_reason", None)
    candidates = response.candidates or []
    finish = candidates[0].finish_reason if candidates else None
    if (reason and reason != "BLOCK_REASON_UNSPECIFIED") or finish in {
        "SAFETY", "BLOCKLIST", "PROHIBITED_CONTENT", "SPII", "RECITATION", "IMAGE_SAFETY"
    }:
        raise ServiceError(422, "blocked", "Gemini declined this request.")
    tool_mode = hasattr(schema, "parse_calls")
    if not candidates or (not tool_mode and not response.text):
        raise ServiceError(502, "empty", "Gemini returned no answer.")
    if finish != "STOP":
        raise ServiceError(502, "invalid_output", "Gemini returned an incomplete response.")
    try:
        advice = schema.parse_calls(response.function_calls or []) if tool_mode else schema.model_validate_json(response.text)
        meta = response.usage_metadata
        usage = Usage(prompt=meta.prompt_token_count, output=meta.candidates_token_count,
                      total=meta.total_token_count) if meta else None
        return advice, usage
    except ValidationError:
        raise ServiceError(502, "invalid_output", "Invalid Gemini response format.") from None


def provider_error(error):
    if error.code == 429:
        return ServiceError(429, "quota", "Gemini quota or request limit reached.")
    if error.code in (401, 403) or "API_KEY" in str(error).upper() or "API KEY" in str(error).upper():
        return ServiceError(502, "credentials", "Check the Gemini key and project permissions.")
    if error.code in (400, 404):
        return ServiceError(502, "model", "Check model access and generation settings.")
    if error.code in (408, 504):
        return ServiceError(504, "timeout", "Gemini timed out.")
    return ServiceError(502, "provider", "Gemini could not complete the request.")


class GeminiService:
    def __init__(self, settings):
        self.settings = settings
        self.client = None
        self.last_success = None
        self.latency = None

    async def close(self):
        if self.client:
            await self.client.aio.aclose()
            self.client.close()

    async def generate(self, message, instruction=SUPPORT, schema=Advice):
        # Lazy initialization keeps health checks independent of the provider.
        if self.client is None:
            self.client = genai.Client(
                api_key=self.settings.gemini_api_key.get_secret_value().strip(),
                vertexai=False,
                http_options=types.HttpOptions(
                    timeout=self.settings.ai_request_timeout_seconds * 1000,
                    retry_options=types.HttpRetryOptions(attempts=1),
                ),
            )
        config = schema.config(instruction) if hasattr(schema, "parse_calls") else types.GenerateContentConfig(
            system_instruction=instruction,
            max_output_tokens=1024,
            response_mime_type="application/json",
            response_json_schema=schema.model_json_schema(),
        )
        for attempt in range(2):
            try:
                return await self.client.aio.models.generate_content(
                    model=self.settings.gemini_model, contents=message, config=config
                )
            except errors.APIError as error:
                if attempt or error.code not in (500, 502, 503):
                    raise provider_error(error) from None
                await asyncio.sleep(0.5)

    async def structured(self, message, instruction, schema):
        if not self.settings.configured:
            raise ServiceError(503, "missing_key", "Configure GEMINI_API_KEY on the AI service.")
        start = perf_counter()
        try:
            # One deadline covers both attempts and the backoff.
            async with asyncio.timeout(self.settings.ai_request_timeout_seconds):
                response = await self.generate(message, instruction, schema)
                advice, usage = parse_response(response, schema)
        except (TimeoutError, httpx.TimeoutException, httpx2.TimeoutException):
            raise ServiceError(504, "timeout", "Gemini timed out.") from None
        except (httpx.TransportError, httpx2.TransportError, OSError):
            raise ServiceError(503, "network", "Could not reach Gemini.") from None
        latency = round((perf_counter() - start) * 1000)
        return advice, usage, latency

    async def troubleshoot(self, message):
        advice, usage, latency = await self.structured(message, SUPPORT, Advice)
        result = Result(**advice.model_dump(), model=self.settings.gemini_model,
                        latencyMs=latency, usage=usage)
        self.last_success = datetime.now(timezone.utc)
        self.latency = latency
        return result
