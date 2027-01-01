# ResolveAI AI service

Phase 5 adds an optional local FastAPI server. Follow the [root setup](../README.md) first. Keep MongoDB running for ResolveAI accounts. Python itself needs no database.

Phase 6 adds authenticated POST /api/v1/documents/process for one multipart file named `file`. Extraction runs without a Gemini key. See [Knowledge Base](../docs/KNOWLEDGE_BASE.md) for configuration, limits and the local integration test.

Phase 7 uses one local FastAPI process for persistent ChromaDB. After installing requirements run `.\ai-service\.venv\Scripts\python.exe ai-service/download_model.py` from the repository root before startup. See [RAG setup, evaluation and APIs](../docs/RAG_IMPLEMENTATION.md). Only generation needs a provider key.

## Windows setup

From the repository root, run once. Tested with Python 3.13.2. The virtual environment keeps packages local. Direct execution works without activation or changing PowerShell policy.

```powershell
py -3.13 -m venv ai-service/.venv
.\ai-service\.venv\Scripts\python.exe -m pip install -r ai-service/requirements.txt
.\ai-service\.venv\Scripts\python.exe ai-service/setup_token.py
```

The helper creates a missing ai-service/.env from the template, pairs AI_SERVICE_TOKEN in both server files and fills a missing backend URL. It reuses an existing token or generates 32 random bytes as hex. A mismatch stops setup. To rotate, clear only the two token entries, rerun the helper and restart both servers. Keep local files private and ignored by Git.

| File              | Setting                          | Meaning                                                                                                                                                                                                                                                                                                                                                        |
| ----------------- | -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ai-service/.env   | GEMINI_API_KEY                   | Add a key from your authorized [AI Studio project](https://aistudio.google.com/apikey) in your editor. Blank disables generation. Never put it in React, Express, chat or command history.                                                                                                                                                                     |
| ai-service/.env   | GEMINI_MODEL                     | Default [gemini-3.1-flash-lite](https://ai.google.dev/gemini-api/docs/models/gemini-3.1-flash-lite) for low-cost structured text. Check project access and quota in AI Studio. To switch, copy a supported Flash model ID with structured output from the [catalog](https://ai.google.dev/gemini-api/docs/models), omit the models/ prefix and restart Python. |
| ai-service/.env   | AI_SERVICE_HOST, AI_SERVICE_PORT | Keep 127.0.0.1 and 8000 unless changing the local port.                                                                                                                                                                                                                                                                                                        |
| ai-service/.env   | AI_REQUEST_TIMEOUT_SECONDS       | Overall generation deadline, default 30, range 1–90.                                                                                                                                                                                                                                                                                                           |
| ai-service/.env   | AI_ENV                           | development enables Swagger. production disables the schema and docs.                                                                                                                                                                                                                                                                                          |
| backend/.env      | AI_SERVICE_URL                   | http://127.0.0.1:8000 must match the listener.                                                                                                                                                                                                                                                                                                                 |
| backend/.env      | AI_SERVICE_TIMEOUT_SECONDS       | Default 35, range 1–100. Keep above Python's deadline. Status allows five seconds.                                                                                                                                                                                                                                                                             |
| Both server files | AI_SERVICE_TOKEN                 | Same random URL-safe secret, independent of JWT_SECRET and Gemini.                                                                                                                                                                                                                                                                                             |

## Run

```powershell
npm.cmd run dev:all
```

Alternatively run `npm.cmd run dev` in one terminal and `npm.cmd run dev:ai` in another. The latter runs the following command. Stop with Ctrl+C and restart after configuration edits.

```powershell
.\ai-service\.venv\Scripts\python.exe ai-service/run.py
```

## Check

```powershell
Invoke-RestMethod http://127.0.0.1:8000/health | Select-Object -ExpandProperty data
npm.cmd run test:ai
npm.cmd test
```

Pytest mocks Gemini. Node tests use disposable local MongoDB databases and a simulated Python server. For a real test, open **Administrator → Settings → AI service**. Refresh checks pairing for free. **Test AI connection** sends a synthetic Wi-Fi issue and consumes quota. Check your project's limits before testing. No billing changes are required by the application.

| Route                        | Access and behavior                                                                                        |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------- |
| GET /health                  | Local, no credentials. Reports version, online, configured, ready, model and last success.                 |
| GET /api/v1/status           | Internal bearer token. Checks pairing without contacting Google.                                           |
| POST /api/v1/ai/troubleshoot | Internal bearer token. Send JSON such as `{"message":"My monitor is blank after waking up."}`. Uses quota. |
| GET /docs                    | [Swagger UI](http://127.0.0.1:8000/docs) in development and tests.                                         |
| GET /api/ai/status           | Express administrator session. Reads Python status.                                                        |
| POST /api/ai/test            | Express administrator session and CSRF. Accepts only an empty JSON object.                                 |

An online service can lack a key. Configured means the key field contains text. Ready means a key and usable local token are present. Only a validated Gemini response updates lastSuccess and latencyMs. Restarting Python clears both.

If Python is unreachable, check the listener and backend URL. For authentication errors check pairing. For provider rejection check the key, project permissions and model ID. For 429 check local limits and provider quota before retrying. For timeouts check connectivity. A blocked, incomplete or invalid reply produces an error. Never paste raw provider errors or secrets into issue reports.

See [AI foundation](../docs/AI_FOUNDATION.md) for the workflow, safeguards and interview questions.
