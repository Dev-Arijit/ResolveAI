"""One local Chroma owner. No document text is stored in Chroma."""
import os
from hashlib import sha256
from pathlib import Path
from threading import Lock
from time import perf_counter

from .errors import ServiceError

ROOT = Path(__file__).resolve().parents[1]
os.environ.update(HF_HOME=str(ROOT / "data/hf"), TORCH_HOME=str(ROOT / "data/torch"),
                  HF_HUB_OFFLINE="1", HF_HUB_DISABLE_TELEMETRY="1",
                  ANONYMIZED_TELEMETRY="False", TOKENIZERS_PARALLELISM="false")


class Encoder:
    def __init__(self, cfg):
        self.cfg = cfg
        self.path = ROOT / "data/models" / cfg.embedding_model
        self.model = None

    def load(self):
        if self.model is None:
            if not (self.path / "model.safetensors").is_file():
                raise ServiceError(503, "model_missing", "Download the local embedding model first.")
            import torch
            from sentence_transformers import SentenceTransformer
            torch.set_num_threads(min(4, os.cpu_count() or 1))
            model = SentenceTransformer(str(self.path), device="cpu", local_files_only=True)
            if model.get_embedding_dimension() != 384:
                raise ValueError("Expected 384 dimensions")
            self.model = model
        return self.model

    def split(self, text):
        # Count special tokens too. Split recursively to avoid dropping the tail.
        model = self.load()
        if len(model.tokenizer.encode(text, truncation=False)) <= model.max_seq_length:
            return [text]
        mid = len(text) // 2
        cut = text.rfind(" ", mid // 2, mid + 1)
        cut = cut if cut > 0 else mid
        if not cut:
            raise ValueError("Tokenizer limit")
        return self.split(text[:cut]) + self.split(text[cut:])

    def encode(self, texts, query=False):
        import numpy as np
        model = self.load()
        method = model.encode_query if query else model.encode_document
        vectors = method(texts, batch_size=self.cfg.embedding_batch_size,
                         normalize_embeddings=True, show_progress_bar=False, convert_to_numpy=True)
        if vectors.shape != (len(texts), 384) or not np.isfinite(vectors).all() or not np.allclose(
                np.linalg.norm(vectors, axis=1), 1, atol=0.001):
            raise ValueError("Invalid vectors")
        return vectors.tolist()


class Index:
    def __init__(self, cfg):
        self.cfg = cfg
        self.encoder = Encoder(cfg)
        self.lock = Lock()
        self.collection = None
        self.path = (ROOT / cfg.chroma_persist_directory).resolve()
        marker = self.encoder.path / "revision.txt"
        revision = marker.read_text().strip() if marker.is_file() else "missing"
        identity = f"v1:cosine:384:{cfg.embedding_model}:{revision}"
        self.version = sha256(identity.encode()).hexdigest()[:16]
        self.name = cfg.chroma_collection_name + "_" + self.version

    def open(self):
        if self.collection is None:
            if not self.path.is_relative_to((ROOT / "data").resolve()):
                raise ValueError("Choose a directory under data")
            import chromadb
            from chromadb.config import Settings
            self.client = chromadb.PersistentClient(path=str(self.path), settings=Settings(anonymized_telemetry=False))
            self.collection = self.client.get_or_create_collection(
                name=self.name, embedding_function=None, configuration={"hnsw": {"space": "cosine"}})
        return self.collection

    def manifest(self):
        # Inspect metadata only. This is for the admin reconciliation action.
        result = {}
        for m in self.open().get(include=["metadatas"])["metadatas"]:
            key = m["doc"] + ":" + m["revision"]
            result[key] = result.get(key, 0)+1
        return result

    def status(self):
        collection = self.open()
        return dict(model=self.cfg.embedding_model, loaded=self.encoder.model is not None,
                    downloaded=(self.encoder.path / "model.safetensors").is_file(),
                    dimensions=384, version=self.version, records=collection.count(),
                    topK=self.cfg.rag_top_k, threshold=self.cfg.rag_min_similarity)

    def remove(self, doc):
        collection = self.open()
        collection.delete(where={"doc": doc})
        if collection.get(where={"doc": doc}, limit=1)["ids"]:
            raise ValueError("Incomplete removal")
        return {"removed": True}

    def index(self, item):
        start = perf_counter()
        collection = self.open()
        metadata, texts = {}, []
        for chunk in item.chunks:
            for n, part in enumerate(self.encoder.split(chunk.text)):
                key = f"{item.doc}:{item.revision}:{chunk.chunkIndex}:{n}"
                metadata[key] = dict(doc=item.doc, revision=item.revision, version=self.version,
                                     model=self.cfg.embedding_model, segment=n, page=chunk.pageNumber,
                                     chunk=chunk.chunkId, position=chunk.chunkIndex)
                texts.append(part)
                if len(texts) > 3000:
                    raise ValueError("Too many segments")
        existing = collection.get(where={"doc": item.doc}, include=["metadatas"])
        stored = dict(zip(existing["ids"], existing["metadatas"]))
        if stored != metadata or item.force:
            keys = list(metadata)
            batch = self.cfg.embedding_batch_size
            for offset in range(0, len(keys), batch):
                ids = keys[offset:offset+batch]
                collection.upsert(ids=ids, embeddings=self.encoder.encode(texts[offset:offset+batch]),
                                  metadatas=[metadata[k] for k in ids])
            stale = set(stored) - set(metadata)
            if stale:
                collection.delete(ids=list(stale))
        check = collection.get(where={"doc": item.doc}, include=["metadatas", "embeddings"])
        if dict(zip(check["ids"], check["metadatas"])) != metadata or any(
                len(v) != 384 for v in check["embeddings"]):
            raise ValueError("Incomplete index")
        return dict(records=len(metadata), model=self.cfg.embedding_model, version=self.version,
                    revision=item.revision, ms=round((perf_counter()-start)*1000))

    def search(self, query):
        if not query.scope:
            return []
        if query.version != self.version:
            raise ServiceError(409, "mismatch", "Re-index documents for the current model.")
        collection = self.open()
        count = collection.count()
        if not count:
            return []
        parts = self.encoder.split(query.question)
        if len(parts) != 1:
            raise ServiceError(422, "long_query", "Shorten the question.")
        k = query.k or self.cfg.rag_top_k
        # Filter before ranking. Each permitted document has a specific content revision.
        filters = [{"$and": [{"doc": d}, {"revision": r}]} for d,r in query.scope.items()]
        hits = collection.query(query_embeddings=self.encoder.encode(parts, query=True),
                                where=filters[0] if len(filters)==1 else {"$or": filters},
                                n_results=min(k*5, count), include=["distances","metadatas"])
        seen, rows = set(), []
        for meta, distance in zip(hits["metadatas"][0], hits["distances"][0]):
            key = (meta["doc"], meta["chunk"])
            if key in seen or meta["version"] != self.version or meta["model"] != self.cfg.embedding_model:
                continue
            if query.scope.get(meta["doc"]) != meta["revision"] or 1-distance < self.cfg.rag_min_similarity:
                continue
            seen.add(key)
            rows.append(dict(**meta, distance=distance))
            if len(rows) == k:
                break
        return rows
