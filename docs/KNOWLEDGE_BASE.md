# ResolveAI Knowledge Base · Phase 6

A knowledge base is a collection of approved reference material. In a support system, a company procedure can answer questions a general model has never seen. For example, who approves a Willow Loan extension at Larkspur? The answer belongs to a particular manual, edition and page. Keeping those associations makes it possible to cite the source later.

**Ready** means text extraction and storage succeeded. Search currently matches titles and filenames. [Phase 7](RAG_IMPLEMENTATION.md) adds a separate Indexed status, semantic retrieval and document-based answers for administrators.

## Try it locally

Follow the [root setup](../README.md) and the [Python setup](../ai-service/README.md). Existing Phase 5 installations already have a virtual environment and paired tokens. Stop the development servers before reinstalling packages. Keep MongoDB running.

```powershell
npm.cmd ci
.\ai-service\.venv\Scripts\python.exe -m pip install -r ai-service/requirements.txt
npm.cmd run dev:all
```

For separate terminals use `npm.cmd run dev` and `npm.cmd run dev:ai`. No Gemini key, quota or new credentials are required for documents.

1. Sign in as Administrator. Open **Knowledge Base → Upload document**.
2. Browse or drop one file from [sample-knowledge](sample-knowledge/). Adjust the title, enter an optional description and select the category. Review visibility before submitting.
3. Open the resulting row. Check readable pages and any warnings. Scroll through the chunks. The Next button loads five more at most.
4. Use Edit to update metadata or visibility. Delete requires confirmation and removes the entire record including chunks. Keep your own source PDFs. The application cannot download an original.
5. For a processing error, open the failed record and retry with the identical source file after resolving the cause. Upload a corrected PDF as a new record and remove the obsolete one after review. Editing metadata does not replace content.

| Screen           | Desktop                                           | Mobile                                          |
| ---------------- | ------------------------------------------------- | ----------------------------------------------- |
| Library          | [1440 px](screenshots/knowledge-library-1440.png) | [390 px](screenshots/knowledge-library-390.png) |
| Upload           | [1440 px](screenshots/knowledge-upload-1440.png)  | [390 px](screenshots/knowledge-upload-390.png)  |
| Extracted chunks | [1440 px](screenshots/knowledge-chunks-1440.png)  | [390 px](screenshots/knowledge-chunks-390.png)  |

The screenshots use temporary accounts and an isolated database. A fresh workspace starts with no sample records.

## Follow the data

```text
React → Express → authenticated local FastAPI → pypdf worker
          ↑                                      |
          +------ validated report and chunks ---+
          |
          +------ MongoDB → role-scoped list, counts and preview
```

Ingestion means turning an uploaded file into a checked, stored document. React sends multipart data to Express. Existing cookies identify the user. Express checks the origin, X-ResolveAI header and role before parsing file data. The [Multer middleware](https://expressjs.com/en/resources/middleware/multer.html) buffers one file in memory. Express checks the extension, size, signature and fields. A SHA-256 digest identifies the bytes even if a file is renamed. A unique MongoDB index protects concurrent inserts. Re-exporting a visually identical PDF can produce different bytes and a different digest.

Express inserts a Processing record and sends the bytes as source.pdf to the local Python server using the paired bearer token. Python closes the multipart form, including any temporary spool, when it has read the bytes. A cancellable [AnyIO worker process](https://anyio.readthedocs.io/en/stable/api.html#running-code-in-worker-processes) handles parsing. There is no Python database or call to Gemini. [pypdf](https://pypdf.readthedocs.io/en/stable/user/extract-text.html) reads the text stored in each page. A picture of a page needs optical character recognition (OCR) to recognize letters. This service has no OCR. A partly readable file gets warnings with the skipped page numbers. A scan without readable text fails.

Pydantic checks the report. Express independently checks the response byte limit, field types, offsets, ordering, identifiers, page counts, overlap and totals with Zod and application checks. One conditional MongoDB update stores the report and sets Ready. Failed processing leaves no published chunks. An interrupted Processing record becomes Failed on the next administrator request once it is older than the timeout plus 60 seconds. The job timestamp protects against a stale worker completing after a retry.

### Where to read the code

- [Page processing](../ai-service/app/pdf.py) and [FastAPI endpoint](../ai-service/app/documents.py)
- [MongoDB model](../backend/src/models/KnowledgeDocument.js), [Express routes](../backend/src/routes/documents.js) and [service client](../backend/src/services/documents.js)
- [Shared values](../shared/knowledge.js), [workspace](../frontend/src/pages/Knowledge.jsx) and [refresh hook](../frontend/src/hooks/useDocuments.js)

### Chunking with an example

Preprocessing standardizes line endings and horizontal whitespace, strips stray control characters and collapses excess blank lines. It preserves case, punctuation, headings and the words in the source. A chunk is a short passage cut from the resulting page. Very small passages can lose context. Very long ones can mix unrelated instructions. Characters are easy to count locally. Tokens depend on a model's tokenizer, so 1,000 characters have no fixed token count.

Within each page, the splitter prefers paragraph breaks, sentence endings, individual lines and spaces in the latter part of the window. It cuts at the size limit when no suitable boundary exists. Overlap repeats the end of the previous passage to retain context. Each page starts from zero. This preserves a single citation page per chunk but can split a procedure that continues onto another page. Never add chunk lengths to estimate source length without subtracting repeated characters.

This small example uses the actual clean and spans functions with a 36-character window and a 10-character overlap for readability. Escape sequences show whitespace.

```text
Original  "VPN   error LTW-V12.\r\n\r\n\r\nOpen Pier-East.  Try once."
Cleaned   "VPN error LTW-V12.\n\nOpen Pier-East. Try once."
Chunk 0   "VPN error LTW-V12.\n\n"
Chunk 1   "LTW-V12.\n\nOpen Pier-East. Try once."
```

| chunkIndex | pageNumber | start inclusive | end exclusive | characterCount |
| ---------- | ---------- | --------------- | ------------- | -------------- |
| 0          | 1          | 0               | 20            | 20             |
| 1          | 1          | 10              | 45            | 35             |

The two chunks cover 45 unique characters. The UI displays chunk numbers starting at 1. Storage indexes start at 0. Page numbers start at 1 in both. A chunkId combines the source hash, page number, start and end separated by colons. The same bytes and processing settings yield reproducible IDs. A MongoDB document ID links each embedded chunk to its parent. A corrected source gets a new hash.

### Storage and permissions

KnowledgeDocument stores title, description, category, visibility, original filename, size, file type, unique hash, uploader reference, timestamps, status, error, coverage, counts, warnings and an embedded chunks array. At most 500 chunks with at most 2,000 Unicode characters each bound the stored text to about 4 MB of UTF-8 plus metadata. Normal queries exclude the array and file hash. Chunk previews use a database slice. Deletion removes the parent and its chunks in one operation.

| Role          | Current access                                            |
| ------------- | --------------------------------------------------------- |
| Administrator | All statuses and metadata, management, and Ready previews |
| Support Agent | Read-only access to Ready documents of either visibility  |
| Employee      | No document API or library page in this phase             |

Default visibility is **Staff only**. **Employee accessible** records eligibility for a future employee retrieval feature. Setting it does not open an employee browser route. Phase 7 indexes Ready chunks. MongoDB governs visibility at query time. The administrator Playground supports semantic retrieval and generation.

## HTTP reference

| Express endpoint                     | Request and result                                                                            |
| ------------------------------------ | --------------------------------------------------------------------------------------------- |
| POST /api/documents                  | Multipart file, title, category, optional description and visibility. Returns 201 on success. |
| GET /api/documents                   | Ten rows per page. Accepts page, q, category, visibility, status and sort (newest or title).  |
| GET /api/documents/stats             | Authorized totals, Ready, Failed, prepared chunks and client limits                           |
| GET /api/documents/:id               | Authorized metadata and warnings                                                              |
| GET /api/documents/:id/chunks?page=1 | Up to five ordered Ready chunks                                                               |
| PATCH /api/documents/:id             | JSON subset of title, description, category and visibility                                    |
| POST /api/documents/:id/retry        | Multipart file matching the failed record's hash                                              |
| DELETE /api/documents/:id            | Send an empty JSON object. Processing records cannot be deleted or edited.                    |

The internal FastAPI route is **POST /api/v1/documents/process**. It receives multipart field file with a bounded Content-Length and requires the internal bearer token. API responses follow the existing success/data or success/error envelope. Common failures include 409 for a duplicate or incompatible retry, 413 for resource limits, 422 for an unreadable PDF, 429 for processor contention, 503 for unavailable Python and 504 for a timeout.

## Configuration and remaining limits

Use matching optional values in backend/.env and ai-service/.env. Existing defaults work without editing either file. Restart both servers after changes.

```dotenv
DOCUMENT_MAX_FILE_SIZE_MB=10
DOCUMENT_MAX_PAGES=100
DOCUMENT_MAX_EXTRACTED_CHARACTERS=200000
DOCUMENT_MAX_CHUNKS=500
DOCUMENT_CHUNK_SIZE=1000
DOCUMENT_CHUNK_OVERLAP=150
DOCUMENT_PROCESSING_TIMEOUT_SECONDS=60
```

The first four defaults are also safety ceilings and can be reduced. Chunk size accepts 10–2,000 characters. Overlap must be nonnegative and smaller than the size. Tiny strides can exhaust the chunk limit. Timeout accepts 1–120 seconds. Express allows five extra seconds for the response and caps it at 6,000,000 bytes.

Each administrator has 12 upload or retry attempts per minute. Each server process admits one active upload or extraction. These local limits are independent across replicas. A worker timeout can terminate parsing but cannot guarantee a hard memory ceiling. Highly compressed or malformed PDFs may still consume resources. Use trusted sources, malware scanning and OS-level isolation before exposing uploads to a wider population. The parser does not execute PDF scripts or open embedded links. Previews render text as text. Treat all future retrieved content as untrusted. Complex columns, uncommon fonts and tables may extract out of order. Review page coverage and the actual text.

## Sample verification and future retrieval questions

Each original Larkspur Transit Works guide has three readable pages and six chunks at default settings. Each example below is fictional. Use these questions to test future page retrieval separately from model fluency.

| Sample                                                          | Clean characters | Question                                 | Expected evidence                                                 |
| --------------------------------------------------------------- | ---------------: | ---------------------------------------- | ----------------------------------------------------------------- |
| [Network](sample-knowledge/network-wifi.pdf)                    |            3,985 | What triggers Amber Bay?                 | Page 2, two laptops in one bay within six minutes, extension 4312 |
| [VPN](sample-knowledge/vpn-connectivity.pdf)                    |            4,214 | When can staff use Pier-West?            | Page 1, a Copper Diversion notice                                 |
| [Recovery](sample-knowledge/account-password-recovery.pdf)      |            4,280 | How do I freeze a lost factor?           | Page 3, request a Lantern Freeze at extension 7714                |
| [Email](sample-knowledge/email-outlook.pdf)                     |            4,215 | How long should Parcel Shelf links last? | Page 2, three business days                                       |
| [Software and hardware](sample-knowledge/software-hardware.pdf) |            4,377 | Who approves a Willow Loan extension?    | Page 3, depot manager, request before noon on day three           |

Run the standard tests from the root. The default Node test substitutes a local processing server. The optional live test below uses a separate test FastAPI on 127.0.0.1:8097 with its own CHROMA_PERSIST_DIRECTORY under data, default processing settings, the paired backend token and a disposable local MongoDB database. Keep FastAPI running and idle for that test.

```powershell
npm.cmd run test:ai
npm.cmd test
npm.cmd run lint
npm.cmd run format:check
npm.cmd run build
$env:TEST_LOCAL_PDF='1'
try { node --test backend/test/documents.test.js } finally { Remove-Item Env:TEST_LOCAL_PDF }
```

## Interview practice

1. **What is ingestion?** It converts an uploaded source into usable text, metadata and a processing record.
2. **Why does Express own the database?** The same service already knows the caller's role and can enforce access on every read and write.
3. **What does pypdf extract?** It decodes stored text from each page. Image pixels require OCR.
4. **Why normalize whitespace?** Extra spacing wastes chunk capacity and can separate words that belong together.
5. **Why preserve capitalization?** Commands, identifiers and product names can carry meaning through case.
6. **How does the splitter avoid looping?** Every non-final end lies beyond start plus overlap, forcing the next start forward.
7. **What does overlap cost?** It repeats text and increases storage and future embedding work.
8. **Why preserve page numbers?** A reviewer can find the passage in the original guide.
9. **Why are chunk IDs stable?** They are derived from source bytes and page offsets rather than random values.
10. **Why have a unique hash index?** It prevents simultaneous inserts of the same bytes under different filenames.
11. **Why embed chunks?** Bounded records make updates and deletion atomic without coordinating two collections.
12. **Why a separate worker?** CPU-intensive parsing can run without occupying the FastAPI event loop.
13. **How can a failed upload be retried?** Submit the same bytes against the failed ID. The server checks the hash and state.
14. **Why exclude text from listings?** A list only needs metadata. Paginated previews keep responses bounded.
15. **How will RAG use these chunks?** A future retriever will select permitted passages by meaning and supply them with source references to a generator.
