# Phase 5 · AI foundation

ResolveAI can test general IT advice from Gemini. The only browser entry point is the administrator's Settings page. For installation, configuration, API routes and troubleshooting, see the [service runbook](../ai-service/README.md).

## From MERN to Python

Express already understands users, sessions, permissions and tickets. Keeping these responsibilities there avoids implementing authorization twice. Python has a broad ecosystem for AI and later document processing. Giving it a small HTTP API lets the existing product keep working when generation fails. The tradeoff is a second process to configure and monitor.

A virtual environment (.venv) gives this project its own Python executable and installed package versions. Uvicorn listens for HTTP requests and runs FastAPI, roughly like Node running an Express app. FastAPI maps requests to Python functions and uses typed Pydantic models to check the data. The [application lifespan](https://fastapi.tiangolo.com/advanced/events/) creates the service object at startup and closes its clients on shutdown.

```text
React Settings
    | session cookie + CSRF for writes
    v
Express  ----------------------> MongoDB (accounts and tickets)
    | internal bearer token
    v
FastAPI on 127.0.0.1
    | Google Gen AI SDK + provider key, generation only
    v
Gemini
```

## Follow one test

1. Opening Settings calls GET /api/ai/status. Express checks the administrator's session and calls GET /api/v1/status with its private service token. This step stops at Python. A key can be present yet expired.
2. Clicking **Test AI connection** posts {} to /api/ai/test. The existing cookie, CSRF and role checks apply. Express rejects extra fields and limits each administrator to three attempts per minute.
3. backend/src/services/ai.js supplies a fixed Wi-Fi question and POSTs it to /api/v1/ai/troubleshoot. No browser-entered prompt, user profile, cookie or ticket is forwarded. FastAPI compares the bearer token, validates a trimmed 5–1,500 character message and allows six generation requests per minute per process.
4. app/gemini.py initializes the [Google Gen AI SDK](https://ai.google.dev/gemini-api/docs/libraries) on first use. It sends app/prompts.py as a system instruction and the issue as separate content. The asynchronous generate_content call yields control while waiting, so health checks can continue.
5. Gemini receives a JSON schema derived from Advice in app/schemas.py. Pydantic parses the response again. For example, a string "false" fails the strict boolean check for suggestEscalation. A missing answer also fails. The service rejects blocked and truncated responses.
6. Python adds general_knowledge, the configured model, elapsed milliseconds and any reported token usage. Time includes initialization, possible retry and validation. Express checks the envelope using Zod and forwards safe fields. React renders the answer, up to five steps, optional question and escalation suggestion as plain text. No command runs and no ticket changes.

## What the model does

A large language model (LLM) learns patterns in text during training. Inference means using an already trained model to generate a response. Gemini runs on Google's infrastructure. ResolveAI sends a request and receives output without training a model.

A prompt supplies the task or question. System instructions describe the assistant's role and limits, including when to ask for clarification or recommend human help. An API key identifies a provider project and grants access under its permissions. The internal service token serves a separate purpose by authenticating Express to Python.

Tokens are units of text, sometimes parts of words. Providers may meter input and output separately. The generation cap is 1,024 output tokens. Actual counts come from provider metadata and can be absent. Temperature controls sampling randomness. This integration leaves it at the model default. Lower randomness cannot guarantee truth.

[Structured output](https://ai.google.dev/gemini-api/docs/structured-output) asks the model to produce predictable JSON. Validation protects the user interface from unexpected fields, types and excessive lengths. A hallucination is a plausible but false statement. Even perfectly structured advice can invent a company rule. Review suggestions before acting.

## Failure boundaries and privacy

Rate limits cap requests over a time window. Provider quota may also limit tokens or daily usage. A 429 requires waiting or checking project limits. Local counters and last success live in process memory and reset on restart. Multiple workers would need coordinated limits for a shared budget.

The SDK gets one attempt per call. Python retries only 500, 502 and 503 once after half a second within the same deadline. A retry may consume quota. Missing credentials, rejected requests and quota errors receive no automatic retry. Express maps recognized failures to short messages. Service logs contain route names and status codes. [FastAPI tests](https://fastapi.tiangolo.com/tutorial/testing/) simulate failures without spending quota.

An attacker may try to override instructions through prompt injection. Instructions alone cannot prevent this or guarantee safe advice. Phase 5 limits exposure through fixed browser test input, isolated credentials, no model tools, no database access from Python and plain-text rendering. Use synthetic examples even on internal routes. Company information requires explicit authorization and privacy review before external processing.

Retrieval-augmented generation (RAG) retrieves relevant authorized material and supplies it to the model alongside a question. Here the model sees only instructions and an issue. There are no retrieved sources, citations, document uploads, embeddings, conversation history, employee chat or automated ticket actions. Document processing remains future work.

## Interview practice

1. **Why separate Express and FastAPI?** Express retains business permissions and Python isolates AI dependencies and failures.
2. **What runs the Python application?** Uvicorn serves the FastAPI application over HTTP.
3. **Why use a virtual environment?** Project dependencies stay independent of system packages.
4. **How does Express authenticate to Python?** It sends a shared random bearer secret checked with compare_digest.
5. **Why protect POST with CSRF?** A browser can attach session cookies automatically to requests. The extra check protects the authenticated action.
6. **Does ready prove Gemini access?** No. Only a successful generation demonstrates provider access at that time.
7. **What is inference here?** Gemini generates troubleshooting advice from the supplied issue.
8. **Why use async and await?** Other requests can progress while Python waits for Google.
9. **What shapes Gemini's answer?** System instructions define behavior and a JSON schema defines fields.
10. **Why validate twice?** Python checks model output and Express independently checks the internal HTTP response.
11. **How is spending constrained?** Explicit tests, bounded input and output, rate limits and a single conditional retry reduce usage. They cannot guarantee a spending ceiling.
12. **What happens during a timeout?** Python stops waiting and reports 504. The administrator can retry deliberately.
13. **Can valid JSON contain hallucinations?** Yes. Types and lengths say nothing about factual accuracy.
14. **How do tests avoid provider calls?** Pytest substitutes SDK responses and Node tests use a local stand-in for Python.
15. **What would RAG add?** Retrieval of authorized evidence before inference and a way to trace answers back to sources.
