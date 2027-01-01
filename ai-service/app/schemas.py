from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True, strict=True)


class Issue(StrictModel):
    message: str = Field(min_length=5, max_length=1500)


Step = Annotated[str, StringConstraints(min_length=1, max_length=400)]


class Advice(StrictModel):
    answer: str = Field(min_length=1, max_length=1000)
    troubleshootingSteps: list[Step] = Field(max_length=5)
    followUpQuestion: Step | None
    suggestEscalation: bool


class Usage(StrictModel):
    prompt: int | None = Field(default=None, ge=0)
    output: int | None = Field(default=None, ge=0)
    total: int | None = Field(default=None, ge=0)


class Result(Advice):
    grounding: Literal["general_knowledge"] = "general_knowledge"
    model: str
    latencyMs: int
    usage: Usage | None = None


class Response(BaseModel):
    success: Literal[True] = True
    data: Result


class Health(BaseModel):
    online: Literal[True] = True
    version: str
    configured: bool
    ready: bool
    model: str
    lastSuccess: datetime | None
    latencyMs: int | None


class HealthResponse(BaseModel):
    success: Literal[True] = True
    data: Health

