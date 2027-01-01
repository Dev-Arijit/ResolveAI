from io import BytesIO
from pathlib import Path
from unittest.mock import AsyncMock, patch

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError
from pypdf import PdfWriter, PdfReader

from app.config import Settings
from app.errors import ServiceError
from app.main import create_app
from app.pdf import clean, extract, spans

samples = Path(__file__).resolve().parents[2] / "docs/sample-knowledge"
raw = (samples / "network-wifi.pdf").read_bytes()
cfg = Settings(_env_file=None, ai_service_token="x"*40)
path = "/api/v1/documents/process"


@pytest.mark.parametrize("file", sorted(samples.glob("*.pdf")))
def test_samples(file):
    data = file.read_bytes()
    report = extract(data, cfg)
    assert report == extract(data, cfg)
    assert report.pageCount == report.readablePageCount == 3
    for page in range(1, 4):
        pieces = [c for c in report.chunks if c.pageNumber == page]
        assert len(pieces) >= 2 and pieces[0].start == 0
        text = ""
        for chunk in pieces:
            assert chunk.characterCount == len(chunk.text) <= 1000
            if text:
                assert text[-150:] == chunk.text[:150]
            text = text[:chunk.start] + chunk.text
        assert text == clean(PdfReader(BytesIO(data)).pages[page-1].extract_text())
        assert "LTW-" in text and "WHEN TO ESCALATE" in text
    print(file.name, report.characterCount, report.chunkCount)


def sample(blank=False, encrypted=False):
    writer = PdfWriter()
    writer.add_blank_page(width=500, height=700)
    if not blank:
        writer.add_page(PdfReader(BytesIO(raw)).pages[0])
    if encrypted:
        writer.encrypt("test")
    buf = BytesIO()
    writer.write(buf)
    return buf.getvalue()


def test_partial():
    report = extract(sample(), cfg)
    assert report.warnings and report.readablePageCount == 1
    assert report.chunks[0].pageNumber == 2


@pytest.mark.parametrize("data", [b"", b"%PDF-bad%%EOF", sample(True), sample(encrypted=True)])
def test_invalid(data):
    with pytest.raises(ServiceError):
        extract(data, cfg)


@pytest.mark.parametrize("field", ["pages", "extracted_characters", "chunks", "file_size_mb"])
def test_limits(field):
    data = raw + b"x"*1048576 if field == "file_size_mb" else raw
    with pytest.raises(ServiceError) as err:
        extract(data, cfg.model_copy(update={"document_max_"+field: 1}))
    assert err.value.status == 413


def test_clean_split():
    assert clean("  VPN\tX\r\n\n\n 1.  /file\x00") == "VPN X\n\n1. /file"
    assert list(spans("abcdefghijkl", 6, 2)) == [(0, 6), (4, 10), (8, 12)]
    with pytest.raises(ValidationError):
        Settings(_env_file=None, document_chunk_overlap=1000)


def test_endpoint():
    with TestClient(create_app(cfg)) as client:
        files = {"file": ("sample.pdf", raw, "application/pdf")}
        assert client.post(path, files=files).status_code == 401
        headers = {"Authorization": "Bearer "+"x"*40}
        result = client.post(path, files=files, headers=headers)
        assert result.status_code == 200, result.text[:120]
        assert result.json()["data"]["pageCount"] == 3
        assert client.app.state.service.client is None


def test_document_failures_release_processor():
    headers = {"Authorization": "Bearer "+"x"*40}
    with TestClient(create_app(cfg)) as client:
        with patch("app.documents.to_process.run_sync", new=AsyncMock(side_effect=TimeoutError)):
            res = client.post(path, files={"file": ("file.pdf", raw)}, headers=headers)
            assert res.status_code == 504
        assert not client.app.state.processing
        res = client.post(path, files={"file": ("file.pdf", sample(True))}, headers=headers)
        assert res.status_code == 422 and "OCR" in res.json()["error"]["message"]
        assert not client.app.state.processing
        client.app.state.processing = True
        assert client.post(path, files={"file": ("file.pdf", raw)}, headers=headers).status_code == 429
