import asyncio

from anyio import to_process
from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel
from starlette.datastructures import UploadFile

from .errors import ServiceError
from .pdf import Report, reject, worker
from .routes import authenticate

documents = APIRouter()


class Processed(BaseModel):
    success: bool = True
    data: Report


async def read_pdf(request, limit):
    length = request.headers.get("content-length", "")
    if not length.isdecimal() or int(length) > limit + 16384:
        reject("Missing size or oversized upload.", 413)
    try:
        async with request.form(max_files=1, max_fields=0) as form:
            file = form.get("file")
            if not isinstance(file, UploadFile) or not (file.filename or "").lower().endswith(".pdf"):
                reject("Upload one PDF file.")
            return await file.read(limit + 1)
    except ServiceError:
        raise
    except Exception:
        reject("Invalid PDF upload.")


@documents.post("/api/v1/documents/process", dependencies=[Depends(authenticate)],
                openapi_extra={"requestBody": {"required": True, "content": {
                    "multipart/form-data": {"schema": {"type": "object", "properties": {
                        "file": {"type": "string", "format": "binary"}}}}}}})
async def process(request: Request) -> Processed:
    state = request.app.state
    if state.processing:
        raise ServiceError(429, "busy", "PDF processor busy. Try again shortly.")
    state.processing = True
    cfg = state.service.settings
    try:
        async with asyncio.timeout(cfg.document_processing_timeout_seconds):
            raw = await read_pdf(request, cfg.document_max_file_size_mb * 1024**2)
            limits = {k: v for k, v in vars(cfg).items() if k.startswith("document_")}
            result = await to_process.run_sync(worker, raw, limits, cancellable=True)
            if isinstance(result, tuple):
                reject(result[1], result[0])
            return Processed(data=result)
    except TimeoutError:
        raise ServiceError(504, "timeout", "PDF processing timed out.") from None
    finally:
        state.processing = False

