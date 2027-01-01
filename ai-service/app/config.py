from pathlib import Path
from typing import Literal

from pydantic import field_validator, Field, SecretStr, ValidationError
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=Path(__file__).resolve().parents[1] / ".env",
        env_file_encoding="utf-8", extra="ignore", hide_input_in_errors=True,
    )
    gemini_api_key: SecretStr = SecretStr("")
    gemini_model: str = Field(default="gemini-3.1-flash-lite", pattern=r"^gemini-[a-z0-9.-]{1,80}$")
    ai_service_host: Literal["127.0.0.1", "localhost"] = "127.0.0.1"
    ai_service_port: int = Field(default=8000, ge=1, le=65535)
    ai_service_token: SecretStr = SecretStr("")
    ai_request_timeout_seconds: int = Field(default=30, ge=1, le=90)
    ai_env: Literal["development", "production", "test"] = "development"

    embedding_model: str = Field("sentence-transformers/all-MiniLM-L6-v2", pattern=r"^[\w-]+/[\w-]+$")
    embedding_device: Literal["cpu"] = "cpu"
    embedding_batch_size: int = Field(16, ge=1, le=64)
    chroma_persist_directory: str = "./data/chroma"
    chroma_collection_name: str = Field("resolveai_knowledge", pattern=r"^[a-z][a-z0-9_]{2,40}$")
    rag_top_k: int = Field(5, ge=1, le=10)
    rag_max_context_characters: int = Field(6000, ge=500, le=12000)
    rag_min_similarity: float = Field(0.23, ge=0, le=1)

    document_max_file_size_mb: int = Field(10, ge=1, le=10)
    document_max_pages: int = Field(100, ge=1, le=100)
    document_max_extracted_characters: int = Field(200000, ge=1, le=200000)
    document_max_chunks: int = Field(500, ge=1, le=500)
    document_chunk_size: int = Field(1000, ge=10, le=2000)
    document_chunk_overlap: int = Field(150, ge=0, validate_default=True)
    document_processing_timeout_seconds: int = Field(60, ge=1, le=120)

    @field_validator("document_chunk_overlap")
    @classmethod
    def validate_overlap(cls, value, info):
        if value >= info.data.get("document_chunk_size", 2000):
            raise ValueError("Overlap must be smaller than the chunk size.")
        return value

    @property
    def configured(self):
        return bool(self.gemini_api_key.get_secret_value().strip())

    @property
    def token_ready(self):
        token = self.ai_service_token.get_secret_value()
        return token.isascii() and 32 <= len(token.strip()) <= 256


def load_settings():
    try:
        return Settings()
    except ValidationError as exc:
        names = ", ".join(str(e["loc"][0]) for e in exc.errors())
        raise SystemExit("Invalid AI configuration. Check " + names) from None
