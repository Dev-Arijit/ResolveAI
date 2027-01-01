import json
import re
from typing import Annotated, Literal
from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, ConfigDict, Field, model_validator

from .errors import ServiceError
from .routes import authenticate
from .schemas import Advice
from .prompts import RAG

router = APIRouter(prefix="/api/v1/rag", dependencies=[Depends(authenticate)])
Doc = Annotated[str, Field(pattern="^[0-9a-f]{24}$")]
Revision = Annotated[str, Field(pattern="^[0-9a-f]{64}$")]
Question = Annotated[str, Field(min_length=3, max_length=600)]


class Body(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)


class Passage(Body):
    chunkId: str = Field(pattern=r"^[a-f0-9]{64}:\d{1,3}:\d{1,6}:\d{1,6}$")
    pageNumber: int = Field(ge=1, le=100)
    chunkIndex: int = Field(ge=0, lt=500)
    text: str = Field(min_length=1, max_length=2000)


class Document(Body):
    doc: Doc
    revision: Revision
    chunks: list[Passage] = Field(min_length=1, max_length=500)
    force: bool = False

    @model_validator(mode="after")
    def validate_order(self):
        if any(i != c.chunkIndex or not c.text.strip() for i,c in enumerate(self.chunks)):
            raise ValueError("Invalid chunk sequence")
        if len(set(c.chunkId for c in self.chunks)) != len(self.chunks):
            raise ValueError("Duplicate chunk")
        return self


class Search(Body):
    question: Question
    scope: dict[Doc, Revision] = Field(max_length=500)
    version: str = Field(pattern="^[0-9a-f]{16}$")
    k: int | None = Field(None, ge=1, le=10)


class Source(Passage):
    title: str = Field(min_length=1, max_length=150)


class Memory(Body):
    question: Question
    response: str = Field(max_length=1400)


class Dialogue(Body):
    question: Question
    history: list[Memory] = Field(default_factory=list, max_length=4)


FOLLOW = re.compile(
    r"\b(that|those|this|it|these|they|them|instead|again|still|didn't|doesn't|did not|"
    r"does not|what next|what else|which one|more detail|then what|the alternative)\b"
    r"|^(and |why\??$|how\??$|yes\b|no\b|what if )", re.I
)


def rewrite(body: Dialogue):
    """Carry the topic forward only for a likely follow-up. No provider call."""
    question = body.question.strip()
    if len(question) < 3:
        raise ServiceError(422, "question", "Please clarify the question.")
    if not FOLLOW.search(question) or len(question) > 400:
        return dict(query=question, useHistory=False, clarify=False)
    if not body.history:
        ambiguous = not re.search(r"\b(vpn|wi-?fi|internet|email|outlook|software|network|account|password|laptop|printer|pier-west)\b", question, re.I)
        return dict(query=question, useHistory=False, clarify=ambiguous)
    topic = next((m for m in reversed(body.history) if not FOLLOW.search(m.question)), body.history[0])
    # Retain the user's topic. A named profile or an error code in the last
    # authorized answer can resolve references such as "switch to it".
    names = re.findall(r"\b[A-Z][\w]*-[A-Z0-9][\w-]*\b", body.history[-1].response)
    hint = next((s for s in names if s.lower() not in topic.question.lower()), "")
    query = " ".join(filter(None, [topic.question[:130], hint[:50], question]))
    return dict(query=query, useHistory=True, clarify=False)


@router.post("/rewrite")
def standalone(body: Dialogue):
    return {"success": True, "data": rewrite(body)}


class Generate(Dialogue):
    sources: list[Source] = Field(max_length=10)


class Answer(Advice):
    intent: Literal["troubleshooting", "knowledge", "follow_up", "general_it", "unsupported"] = "troubleshooting"
    grounding: Literal["knowledge_base", "insufficient_context"]
    sourceIds: list[Annotated[str, Field(pattern=r"^S([1-9]|10)$")]] = Field(max_length=10)


def run(request, action, *args):
    store = request.app.state.index
    if not store.lock.acquire(timeout=5):
        raise ServiceError(429, "busy", "Local index busy.")
    try:
        return {"success": True, "data": getattr(store, action)(*args)}
    except ServiceError:
        raise
    except Exception:
        raise ServiceError(503, "index", "Local vector service unavailable.") from None
    finally:
        store.lock.release()


@router.post("/index")
def index(request: Request, body: Document):
    return run(request, "index", body)


@router.get("/manifest")
def manifest(request: Request):
    return run(request, "manifest")


@router.get("/status")
def status(request: Request):
    return run(request, "status")


@router.delete("/documents/{doc}")
def remove(request: Request, doc: Doc):
    return run(request, "remove", doc)


@router.post("/search")
def search(request: Request, body: Search):
    return run(request, "search", body)


def context(sources, budget):
    items = []
    for i, source in enumerate(sources):
        if any(item["chunkId"] == source.chunkId or item["text"] == source.text for item in items):
            continue
        item = {"id": f"S{i+1}", **source.model_dump()}
        encoded = json.dumps(items+[item], ensure_ascii=False)
        # Conservative local byte bound, independent of provider tokenizer versions.
        if len(encoded) <= budget and len(encoded.encode()) <= 8000:
            items.append(item)
    return items


def validate_answer(result, allowed):
    if result.grounding == "insufficient_context":
        return None
    if not result.sourceIds or not set(result.sourceIds).issubset(allowed):
        raise ServiceError(502, "citation", "Unsupported source reference.")
    return result.model_dump()


@router.post("/generate")
async def generate(request: Request, body: Generate):
    service = request.app.state.service
    items = context(body.sources, service.settings.rag_max_context_characters)
    ids = [i["id"] for i in items]
    output = dict(answer=None, contextIds=ids, usage=None, ms=None)
    if items:
        prompt = json.dumps({"question": body.question, "untrusted_history":[m.model_dump() for m in body.history], "untrusted_evidence":items}, ensure_ascii=False)
        answer, usage, ms = await service.structured(prompt, RAG, Answer)
        output.update(intent=answer.intent, model=service.settings.gemini_model, answer=validate_answer(answer, ids), usage=usage, ms=ms)
    return {"success":True, "data":output}
