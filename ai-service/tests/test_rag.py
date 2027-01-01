from tempfile import TemporaryDirectory
from unittest.mock import Mock
import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError
from app.config import Settings
from app.errors import ServiceError
from app.main import create_app
from app.rag import Answer, Document, Search, Source, context, validate_answer
from app.rag import Dialogue, rewrite
from app.vectors import Index, Encoder, ROOT

cfg = Settings(_env_file=None, ai_service_token="a"*40)
headers = {"Authorization":"Bearer "+"a"*40}
doc = "a"*24
revision = "b"*64
passage = dict(chunkId=revision+":1:0:5",chunkIndex=0,pageNumber=1,text="Wi-Fi")


def test_dimension_guard_and_missing_files(tmp_path):
    encoder = Encoder(cfg)
    encoder.path = tmp_path
    with pytest.raises(ServiceError):
        encoder.load()
    import numpy as np
    encoder.model = Mock()
    encoder.model.encode_document.return_value = np.zeros((1,2))
    with pytest.raises(ValueError):
        encoder.encode(["network"])


def test_long_text_preserved():
    encoder = Encoder(cfg)
    encoder.model = Mock(max_seq_length=10)
    encoder.model.tokenizer.encode.side_effect = lambda text, truncation: list(text)+[1,2]
    text = "Restore Wi-Fi. " + "x"*50
    parts = encoder.split(text)
    assert "".join(parts)==text and max(map(len,parts))<=8


def test_chroma_lifecycle():
    (ROOT/"data").mkdir(exist_ok=True)
    with TemporaryDirectory(dir=ROOT/"data") as directory:
        index = Index(cfg.model_copy(update={"chroma_persist_directory":directory}))
        index.encoder.split = lambda text:[text]
        index.encoder.encode = lambda texts,query=False:[[1.0]+[0.0]*383 for _ in texts]
        other = "c"*24
        search = Search(question="Wireless",version=index.version,scope={doc:revision},k=1)
        assert index.search(search)==[]
        for key in [doc,other,doc]:
            index.index(Document(doc=key,revision=revision,chunks=[passage]))
        assert index.status()["records"]==2
        hits=index.search(search)
        assert len(hits)==1 and hits[0]["doc"]==doc
        assert index.search(search.model_copy(update={"scope":{}}))==[]
        index.remove(doc)
        assert index.search(search)==[] and index.status()["records"]==1
        index.client.close()


def test_context_and_citations():
    item=Source(**passage,title="Guide")
    assert context([item],5)==[]
    assert len(context([item,item],500))==1
    fields=dict(answer="Check the radio",grounding="knowledge_base",troubleshootingSteps=[],
                sourceIds=["S1"],followUpQuestion=None,suggestEscalation=False)
    assert validate_answer(Answer(**fields),["S1"])["answer"]==fields["answer"]
    with pytest.raises(ServiceError):
        validate_answer(Answer(**fields),["S2"])
    with pytest.raises(ValidationError):
        Answer(**fields,url="untrusted")


def test_auth_and_empty_context():
    with TestClient(create_app(cfg)) as client:
        url="/api/v1/rag/"
        assert client.get(url+"status").status_code==401
        assert client.post(url+"index",json={}).status_code==401
        assert client.post(url+"search",headers=headers,json={"question":"ABC","scope":{},"version":"a"*16,"k":11}).status_code==422
        result=client.post(url+"generate",headers=headers,json={"question":"Unknown policy","sources":[]})
        assert result.json()["data"]["answer"] is None
        assert client.app.state.service.client is None


def test_follow_up_is_bounded_and_independent():
    previous = {"question": "My VPN is down", "response": "Check the Pier-West profile."}
    body = Dialogue(question="When should I switch to it?", history=[previous])
    result = rewrite(body)
    assert result["useHistory"] and "VPN" in result["query"] and "Pier-West" in result["query"]
    assert rewrite(Dialogue(question=body.question))["clarify"]
    standalone = Dialogue(question="My Outlook inbox is empty", history=[previous])
    assert rewrite(standalone) == dict(query=standalone.question, useHistory=False, clarify=False)
    with pytest.raises(ValidationError):
        Dialogue(question="Example", history=[previous]*5)
    with pytest.raises(ValidationError):
        Dialogue(question="Example", history=[dict(previous, response="a"*1401)])


def test_internal_rewrite_and_generation(monkeypatch):
    with TestClient(create_app(cfg)) as client:
        url = "/api/v1/rag/"
        body = {"question":"What next?", "history":[{"question":"VPN issue","response":"Check network"}]}
        assert client.post(url+"rewrite",json=body).status_code == 401
        assert client.post(url+"rewrite",json=body,headers=headers).json()["data"]["useHistory"]

        async def fake(prompt, system, schema):
            assert "Check network" in prompt and "Check network" not in system
            return schema(answer="Inspect the radio", sourceIds=["S1"], grounding="knowledge_base",
                          troubleshootingSteps=[], followUpQuestion=None, suggestEscalation=False), None, 12

        monkeypatch.setattr(client.app.state.service, "structured", fake)
        body["sources"] = [dict(passage,title="Guide")]
        result = client.post(url+"generate",json=body,headers=headers).json()["data"]
        assert result["answer"]["sourceIds"] == ["S1"] and result["ms"] == 12

