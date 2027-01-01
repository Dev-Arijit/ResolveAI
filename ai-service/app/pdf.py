"""Bounded page extraction. Offsets refer to cleaned Unicode text on each page."""
import hashlib
import logging
import re
from io import BytesIO

from pydantic import BaseModel, Field
from pypdf import PdfReader

from .errors import ServiceError

logging.getLogger("pypdf").disabled = True


class Chunk(BaseModel):
    chunkId: str
    chunkIndex: int = Field(ge=0)
    pageNumber: int = Field(gt=0)
    start: int = Field(ge=0)
    end: int = Field(gt=0)
    text: str = Field(min_length=1, max_length=2000)
    characterCount: int = Field(gt=0)


class Report(BaseModel):
    pageCount: int = Field(gt=0, le=100)
    readablePageCount: int = Field(gt=0, le=100)
    characterCount: int = Field(gt=0, le=200000)
    chunkCount: int = Field(gt=0, le=500)
    chunks: list[Chunk] = Field(min_length=1, max_length=500)
    warnings: list[str]


def clean(text):
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    text = re.sub(r"[\x00-\x08\x0b-\x1f\x7f-\x9f]", "", text)
    text = "\n".join(re.sub(r"[^\S\n]+", " ", line).strip() for line in text.split("\n"))
    return re.sub(r"\n{3,}", "\n\n", text).strip()


def spans(text, size, overlap):
    if not 0 <= overlap < size:
        raise ValueError("Invalid overlap")
    start = 0
    while start < len(text):
        end = min(len(text), start + size)
        if end < len(text):
            # Prefer useful breaks in the latter half. Always advance past overlap.
            lower = start + max(size // 2, overlap + 1)
            for separator in ("\n\n", ". ", "? ", "! ", "\n", " "):
                boundary = text.rfind(separator, lower, end)
                if boundary >= lower:
                    end = boundary + len(separator)
                    break
        yield start, end
        if end == len(text):
            return
        start = end - overlap


def reject(message, status=422):
    raise ServiceError(status, "document", message)


def extract(raw, cfg):
    if len(raw) > cfg.document_max_file_size_mb * 1024**2:
        reject("PDF exceeds the file size limit.", 413)
    if not raw.startswith(b"%PDF-") or b"%%EOF" not in raw[-1024:]:
        reject("Invalid or incomplete PDF.")
    try:
        reader = PdfReader(BytesIO(raw), strict=True)
        if reader.is_encrypted:
            reject("Password-protected PDFs are unsupported. Submit an unencrypted copy.")
        pages = len(reader.pages)
        if pages > cfg.document_max_pages:
            reject("PDF exceeds the page limit.", 413)
        chunks, missing, total = [], [], 0
        digest = hashlib.sha256(raw).hexdigest()
        for number, page in enumerate(reader.pages, 1):
            text = clean(page.extract_text() or "")
            if not any(char.isalnum() for char in text):
                missing.append(str(number))
                continue
            total += len(text)
            if total > cfg.document_max_extracted_characters:
                reject("PDF exceeds the extracted text limit.", 413)
            for start, end in spans(text, cfg.document_chunk_size, cfg.document_chunk_overlap):
                if len(chunks) >= cfg.document_max_chunks:
                    reject("PDF exceeds the chunk limit.", 413)
                chunks.append(Chunk(chunkId=f"{digest}:{number}:{start}:{end}",
                                    chunkIndex=len(chunks), pageNumber=number,
                                    start=start, end=end, text=text[start:end],
                                    characterCount=end-start))
        if not chunks:
            reject("No readable text. Scanned pages require OCR, which is unsupported.")
        warnings = ["No readable text on pages " + ", ".join(missing)] if missing else []
        return Report(pageCount=pages, readablePageCount=pages-len(missing),
                      characterCount=total, chunks=chunks, chunkCount=len(chunks),
                      warnings=warnings)
    except ServiceError:
        raise
    except Exception:
        reject("PDF is corrupt or unsupported. Export a new text PDF.")


def worker(raw, limits):
    # Pass only processing limits into the worker, never application credentials.
    from types import SimpleNamespace
    try:
        return extract(raw, SimpleNamespace(**limits))
    except ServiceError as error:
        return error.status, error.message

