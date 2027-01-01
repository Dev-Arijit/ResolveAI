# ResolveAI retrieval and grounded answers

Phase 7 adds local semantic search and an administrator RAG Playground. The five fictional Larkspur guides are the demonstration corpus. Phase 8 adds [private AI Support conversations](AI_ASSISTANT.md). The employee access policy is already implemented and tested in the Express service.

## Run the demonstration

On this Windows checkout the dependencies and model are already installed. With MongoDB available, run from the project root in PowerShell.

```powershell
npm.cmd run dev:all
```

For a fresh installation follow the [root setup](../README.md) and [Python setup](../ai-service/README.md) first. On a Phase 6 checkout with the existing Python 3.13 virtual environment, install the pinned dependencies and download the model once before starting the services.

```powershell
.\ai-service\.venv\Scripts\python.exe -m pip install -r ai-service/requirements.txt
.\ai-service\.venv\Scripts\python.exe -m pip check
.\ai-service\.venv\Scripts\python.exe ai-service/download_model.py
npm.cmd run dev:all
```

The downloader fetches the model and tokenizer files for a single repository revision. It checks sizes and available SHA-256 digests. The tested snapshot is `1110a243fdf4706b3f48f1d95db1a4f5529b4d41`. Running the downloader again can bring in a newer revision. Restart FastAPI and index pending documents after changing the model. Keep one FastAPI process per storage directory.

1. Sign in as Administrator at [ResolveAI](http://localhost:5173/login). Open Knowledge Base. Ready means the PDF was extracted. Indexed means the local vector records were stored and checked.
2. Use **Index pending documents** for up to ten existing guides at a time. It reads stored chunks, so you do not have to find each original PDF. The action also checks the current index against MongoDB. Repeat for larger libraries. Open a row to inspect an error, retry or force a fresh index.
3. Open **RAG Playground → Semantic search**. Select the Pier-West example. Compare ranks, cosine similarity, original page, chunk and retrieval time. This mode makes no Gemini request.
4. Choose **RAG answer** and generate once. This sends the question and selected authorized passages to Gemini and uses quota. Read each cited passage and check whether it supports the claim. Test an unsupported question such as “What is Larkspur's VPN reimbursement amount?”
5. Open Settings → Local vector search. Model files on disk, loaded model, MongoDB document counts and persisted Chroma vectors are distinct. After a restart it is normal to see 30 records while the CPU model waits for its first query.

| Screen     | Desktop                                        | Mobile                                       |
| ---------- | ---------------------------------------------- | -------------------------------------------- |
| Indexing   | [1440 px](screenshots/rag-library-1440.png)    | [390 px](screenshots/rag-library-390.png)    |
| Playground | [1440 px](screenshots/rag-playground-1440.png) | [390 px](screenshots/rag-playground-390.png) |

## What happens to a question?

```text
Upload → FastAPI PDF extraction → MongoDB Ready chunks
   → local MiniLM → Chroma upsert and verification → MongoDB Indexed

Question → Express role and document filter → local query vector
   → Chroma nearest neighbors → Express checks current MongoDB passages
   → return search results OR build context → Gemini → validated source IDs
   → Express checks sources again → answer and page references
```

An **embedding** represents text as numbers. A pretrained Sentence Transformer has already learned to place related sentences near one another. It tokenizes the input, computes a representation for each token and pools the representations into a vector. Each of the 384 dimensions is a learned coordinate. A coordinate has no simple label like “VPN”. The position across all dimensions carries meaning.

ResolveAI uses [all-MiniLM-L6-v2](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2) on CPU. It loads once on demand. Documents and questions use the same model, normalization and compatible encoding methods. Local inference avoids uploading the library to an embedding provider. The direct [Sentence Transformers API](https://sbert.net/docs/package_reference/sentence_transformer/model.html) and Chroma client make each boundary visible without a separate orchestration framework.

From [vectors.py](../ai-service/app/vectors.py) inside Encoder.encode:

```python
method = model.encode_query if query else model.encode_document
vectors = method(texts, batch_size=self.cfg.embedding_batch_size,
                 normalize_embeddings=True, show_progress_bar=False, convert_to_numpy=True)
```

Batching limits how many inputs the model processes at once. Normalization makes each vector length one. For unit vectors, their dot product equals cosine similarity. Identical directions score 1, perpendicular directions score 0 and opposite directions score -1. The diagnostic measured 0.6132 for “My laptop cannot connect to Wi-Fi.” and “Wireless networking fails on my computer.” The first sentence compared with “A baker is making a chocolate cake.” scored 0.0304.

**ChromaDB** stores vectors and searchable metadata on disk. ResolveAI supplies every embedding explicitly and disables Chroma's default encoder. The collection uses [cosine distance](https://docs.trychroma.com/docs/collections/configure). Smaller distances rank first. The UI shows similarity calculated as 1 minus distance. A similarity of 0.40 is a geometric measurement. It gives no probability that the answer is correct.

A title or filename search matches typed characters. Semantic retrieval compares the question vector with passage vectors and can find different wording. [Top-K](https://docs.trychroma.com/docs/querying-collections/query-and-get) limits the number returned. The service considers up to five times K candidates, filters by similarity and collapses multiple segments of the same chunk. There can be fewer than K results.

## Indexing and consistency

- [Express](../backend/src/services/rag.js) claims a Ready document using an atomic state change and a unique attempt ID. It fingerprints the ordered IDs, page numbers, chunk positions and text. Title and visibility edits use the live record and require no re-embedding.
- [MiniLM](../ai-service/app/vectors.py) accepts 256 tokens here, including two special tokens. A character count cannot predict token count. The splitter counts the actual tokenizer output, then recursively splits long passages near a space or midpoint. A segment retains its original page and chunk. The full parent chunk is available for context. Overlong questions get an explicit error.
- The vector key combines document ID, revision, chunk index and segment ordinal. Metadata includes the stable chunk ID, page, model and index version. No PDF text, title or permissions are authoritative in Chroma. Equal metadata allows an unchanged index to skip encoding. Forced re-index regenerates vectors. Readback checks the expected metadata and dimensions before MongoDB publishes Indexed.
- A failed attempt keeps Ready content available for normal browsing. Interrupted jobs can be reclaimed after four minutes through status or an indexing action. The conditional write prevents a late attempt from publishing over a newer one. This is synchronous processing with local locking, without a durable job queue.
- Changing model ID, snapshot revision or the versioned encoder configuration selects another collection. The tested collection is `resolveai_knowledge_5fef5f3d6fc37ebb`. Increase the version marker in Index when changing segmentation or encoding rules. The pending action checks record counts and chunk fingerprints. Superseded vectors in older collections can still occupy disk.
- Deletion removes the MongoDB record first, then requests vector removal. If the vector service is offline, the application reports incomplete cleanup. Orphan vectors cannot pass current authorization. Retrying cleanup or rebuilding the derived index may be needed. No transaction spans both stores.

## Authorization, context and generation

Express verifies the user through the existing cookie and database session checks. All Playground and indexing routes require an administrator. Requests use the existing origin, CSRF and rate controls. Only question text is accepted for browser searches. The shared service supports these retrieval scopes.

| Role          | Eligible sources                                  |
| ------------- | ------------------------------------------------- |
| Employee      | Ready, Indexed and explicitly Employee accessible |
| Support Agent | Ready and Indexed, including Staff only           |
| Administrator | Ready and Indexed, including Staff only           |

The browser cannot supply a role or a list of authorized documents. Express builds a map from eligible document IDs to current indexed revisions. The Python service authenticates the internal request, filters by ID and revision before ranking and refuses an empty scope. Express then reloads the authorized records from MongoDB. For example, this guard in [hydrate](../backend/src/services/rag.js) discards a result with a mismatched page or position.

```js
if (
  !c ||
  c.chunkId !== h.chunk ||
  c.pageNumber !== h.page ||
  c.chunkIndex !== h.position ||
  1 - h.distance < store.threshold
)
  continue
```

The surrounding checks also compare model, version and a fresh fingerprint. The generation step receives only checked text. Express rechecks the source set after generation and rejects the response if it changed. A policy change during an external request cannot recall data already sent. Sensitive company content requires authorization and a privacy review before use with Gemini.

**Retrieval-augmented generation (RAG)** gives a model selected evidence at question time. Ordinary generation relies on the prompt and previously learned information. Fine-tuning changes model weights through training. RAG lets this project update guides without retraining. Sending just the strongest passages saves input tokens and limits the amount disclosed.

[Context construction](../ai-service/app/rag.py) keeps whole passages in ranked order, skips duplicate IDs or identical text and caps serialized evidence at 6,000 characters and 8,000 UTF-8 bytes by default. The byte limit is a conservative estimate for controlling input size. Exact provider token usage comes from Gemini metadata when available. The question and untrusted evidence have separate JSON fields. The system prompt is passed separately. Document instructions never become tools, ticket actions or shell commands.

The existing Gemini client requests structured JSON. The server assigns IDs such as S1. Python validates the response schema and accepts citations only from the actual context. Express resolves those IDs to current titles, page numbers and text. Empty retrieval skips Gemini. Missing evidence produces insufficient_context with no citations. Invalid IDs produce an error. Valid IDs alone cannot prove that every sentence is supported. Prompt injection and hallucination remain possible. Review evidence before relying on generated advice.

## Worked example from a live administrator session

1. Page 1 of _VPN Connectivity Troubleshooting Guide_ says “Use Pier-West only when the service bulletin displays a Copper Diversion notice.”
2. The PDF processor keeps this sentence with the surrounding instructions in chunk 1. MongoDB holds the text and page reference.
3. MiniLM encodes the passage as 384 numbers. Chroma stores the vector with its document revision and chunk reference.
4. The question “When should staff switch to Pier-West?” becomes another 384 numbers using the query encoder.
5. The authorized search finds the passage at distance 0.605196, giving similarity 0.394804.
6. Express loads the current passage. The context builder labels it S1 and includes its text within the evidence budget.
7. Gemini answered “Staff should only use the Pier-West profile when the service bulletin displays a Copper Diversion notice.”
8. The validated citation S1 points back to the VPN guide, page 1, chunk 1. Retrieval took 242 ms, generation 3,873 ms and the request 4,221 ms overall. Reported usage was 1,806 tokens.

The VPN reimbursement question retrieved related passages without the requested amount. Gemini returned insufficient_context and no citations (1,900 ms overall, 1,844 tokens). This is different from the lemon cake query, which found no qualifying evidence and skipped generation.

## Configuration and API boundaries

Keep MongoDB and session configuration in backend/.env. Point AI_SERVICE_URL to the local Python service and use the same private AI_SERVICE_TOKEN in both server environments. GEMINI_API_KEY belongs only in ai-service/.env. Search works independently of Gemini. See the [Python example](../ai-service/.env.example) for defaults.

| Setting                    | Tested value                           |
| -------------------------- | -------------------------------------- |
| EMBEDDING_MODEL            | sentence-transformers/all-MiniLM-L6-v2 |
| EMBEDDING_DEVICE           | cpu                                    |
| EMBEDDING_BATCH_SIZE       | 16                                     |
| CHROMA_PERSIST_DIRECTORY   | ./data/chroma relative to ai-service   |
| CHROMA_COLLECTION_NAME     | resolveai_knowledge                    |
| RAG_TOP_K                  | 5                                      |
| RAG_MIN_SIMILARITY         | 0.23                                   |
| RAG_MAX_CONTEXT_CHARACTERS | 6000                                   |

The active collection is resolveai_knowledge_5fef5f3d6fc37ebb. The tested Python 3.13.2 environment uses torch 2.16.0+cpu, sentence-transformers 6.3.0, transformers 5.27.1, chromadb 1.5.9 and google-genai 3.12.0. See [exact dependencies](../ai-service/requirements.txt).

The [administrator UI](../frontend/src/components/Rag.jsx) calls [Express](../backend/src/routes/rag.js) under /api/rag. GET /status reports availability. POST /index/:id and /index-pending initiate indexing. POST /search and /generate accept a question. Clients cannot supply a role or a list of approved sources. Express uses the private FastAPI routes under /api/v1/rag for status, manifest, index, search, generation and vector cleanup. Keep FastAPI on loopback.

## Evidence and reproducibility

Run these from the project root. The evaluation uses the cached real encoder, five sample PDFs and temporary Chroma storage. It requires no Gemini calls.

```powershell
npm.cmd test
npm.cmd run test:ai
npm.cmd run lint
npm.cmd run format:check
npm.cmd run build
.\ai-service\.venv\Scripts\python.exe ai-service/evaluate.py
```

Routine [Python tests](../ai-service/tests/test_rag.py) substitute predictable model outputs and use temporary vector storage. [Express tests](../backend/test/documents.test.js) simulate service responses including invalid references. The live demonstration above used the configured servers. Screenshots and destructive checks used isolated records. Restricting a guide removed employee access. Deleting the test VPN guide reduced the isolated vector count from 30 to 24. Restarting the actual service preserved all 30 vectors across five matching document fingerprints.

The [evaluation script](../ai-service/evaluate.py) and [recorded results](rag-evaluation.json) cover 27 questions. The following similarities refer to the expected passage within the first five results.

| Fact tested                                                       | Guide and page | Similarity |
| ----------------------------------------------------------------- | -------------- | ---------- |
| Pier-West requires Copper Diversion                               | VPN 1          | 0.394804   |
| Amber Bay involves two laptops in the same bay within six minutes | Network 2      | 0.343436   |
| Lantern Freeze uses Security Desk extension 7714                  | Account 3      | 0.234332   |
| Parcel Shelf retains mail for three business days                 | Email 2        | 0.319897   |
| Willow Loan requires the depot manager                            | Software 3     | 0.443597   |

- Hit rate at five counts answerable questions with at least one expected chunk. It was 20/21 (95.24%). The Roster Reader transfer form RA-18 was missed.
- Recall at five averages the fraction of expected chunks returned per answerable question. It was 95.24%.
- Four of six unsupported or restricted questions returned nothing (66.67%). Travel allowance and reimbursement produced false matches. No unauthorized passages were returned.
- Mean warm local retrieval was 19.08 ms including encoding and Chroma. HTTP, MongoDB, cold loading and generation add time.
- The threshold sweep used the same small corpus for calibration and measurement. A cutoff of 0.23 kept all five primary examples while balancing hits and abstention. Use a separate evaluation set before generalizing these results. A future hybrid keyword and vector search could improve exact form-code matches.

## Interview questions and answers

1. **Why use a pretrained encoder?** It already represents language similarity, so five guides can be indexed without training.
2. **What does 384 mean?** Each passage has 384 numeric coordinates.
3. **Why normalize?** Unit length lets direction determine cosine similarity.
4. **Why use the same model for questions and passages?** Their coordinates need a common meaning.
5. **Why count tokens?** The model can silently truncate long inputs even when character counts look reasonable.
6. **Can one chunk have several vectors?** Yes. Long chunks split into segments that point back to the same passage.
7. **Why preserve page numbers?** A reader can check the original evidence.
8. **What makes repeated indexing safe?** Stable keys, fingerprints and upserts avoid duplicate records.
9. **Why verify writes?** Partial storage could leave an apparently searchable guide missing important sections.
10. **Why separate Ready and Indexed?** Extraction can succeed while the embedding service is down.
11. **What happens when a model changes?** Versioned collections isolate incompatible vectors until guides are reindexed.
12. **Why store text in MongoDB?** Express can check the current record before disclosing a passage.
13. **What if no documents are authorized?** Retrieval stops without issuing an unrestricted query.
14. **How does a staff-only change take effect?** Express reads current visibility when constructing scope and validating hits.
15. **Why cap K?** Too many weak matches consume budget and distract generation.
16. **Can similarity establish truth?** No. A passage can discuss VPN access without covering reimbursement.
17. **Why separate search and generation?** Administrators can diagnose retrieval without spending Gemini quota.
18. **Why validate source IDs?** A model might invent a plausible reference outside the supplied evidence.
19. **What if Chroma is unavailable during deletion?** Removed MongoDB records cannot authorize stale vectors. Physical cleanup may still be required.
20. **How would you measure improvement?** Compare hit rate, recall, unsupported abstention, access violations and latency on fixed held-out questions, then review generated claims against cited passages.
