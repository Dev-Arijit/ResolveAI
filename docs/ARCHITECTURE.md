# ResolveAI architecture

```text
Browser (React Router, AuthProvider)
   | Axios with credentials
   v
Express (Helmet, CORS, JSON, cookie parsing)
   |-- /api/health      public liveness
   |-- /api/auth        registration, login, session and profile
   |-- /api/tickets     authorized requests, workflows and statistics
   |-- /api/users       authentication + administrator authorization
   v
Mongoose  ->  MongoDB users, tickets and ticket counters
   ^
   | shared account creation service
Local administrator CLI
```

## Current boundaries

React owns the view. The authentication context asks Express for the current user on startup and window focus. Routing maps roles from shared/roles.js to workspace URLs. The shared header and its status dialog read live health using useHealth. Refresh repeats the request. A failed check leaves navigation usable and reports unknown storage status.

Express owns permissions. Write requests pass an origin, custom header and JSON check. Authentication validates a signed cookie and looks up an active account with the matching session version. The users router additionally checks the current role. Zod validates incoming shapes and account services handle Argon2id hashing. Mongoose stores accounts with timestamps and builds a unique email index before the first insert. The API serializes an explicit list of public account fields.

The API starts independently of MongoDB. GET /api/health returns success and data containing status, database, timestamp and uptimeSeconds. Initial connection failures require a restart after correcting the URI or network. Liveness alone does not imply that accounts work. SIGINT and SIGTERM close the listener and database with a ten-second shutdown limit.

Read [Authentication](AUTHENTICATION.md) for endpoint contracts, security decisions, testing and session limitations.

## Role dashboards

The protected Workspace layout selects navigation using shared role values. The desktop sidebar stores only an expanded or compact preference per user in localStorage. The mobile drawer uses the same navigation. The profile remains in memory and session cookies stay HTTP-only.

Overview selects the dashboard by role. The ticket router restricts each list and statistics query to an authorized scope. React refreshes ticket queries after writes, on focus and every 30 seconds on visible pages. The service validates ownership, assignment and state transitions. Each versioned update also appends its immutable event. See [Ticket management](TICKET_MANAGEMENT.md) for the schema, bounded history and conflict handling. The administrator-only useDirectory hook requests GET /api/users three times in parallel. The unfiltered result provides total and the five newest accounts from the first page. The employee query filters by Active and the agent query includes both statuses. Counts use the server's total field. These reads are independent, so a concurrent account change may appear in one result before another. Reopening the dashboard refreshes them. A failed request shows a retry action.

The existing administrator router guards all three requests. The user directory keeps filtering and pagination on the server. Create user on the dashboard opens its existing account dialog through /users?create=1.

See the [design system](DESIGN_SYSTEM.md) for page and component conventions.

## Phase 5 AI boundary

React Settings → Express /api/ai → FastAPI on loopback → Google Gemini.

Express checks the existing administrator session, role and CSRF on writes. Status uses an authenticated local read. Only the explicit test forwards a fixed synthetic issue. Express validates the reply with Zod. Python owns the provider key, system instructions, Pydantic schemas and bounded asynchronous generation. It has no ticket tools or database connection. Provider failures affect only AI calls. See the [request walkthrough](AI_FOUNDATION.md) and [configuration](../ai-service/README.md).

## Phase 6 document processing

Administrator → Express (cookie, CSRF, role, multipart limits, unique SHA-256) → authenticated FastAPI → isolated pypdf worker → Express response validation → atomic MongoDB update → dashboard and library.

The original file is transient. Express owns the KnowledgeDocument collection. A bounded embedded array keeps completion, deletion and permission checks on the same record. Processing and Failed entries are visible only to administrators. Support agents read Ready entries. Employees have no library routes in this phase. New records default to staff only. Visibility must be checked again against MongoDB during future retrieval. PDF ingestion stays local. Only a deliberate RAG answer request sends selected context to Gemini.

See [Knowledge Base](KNOWLEDGE_BASE.md) for endpoints, failure recovery, character offsets and screenshots.

## Phase 7 retrieval

Express coordinates indexing and authorizes every search. Python owns one persistent local Chroma client and a lazy CPU encoder. The browser can only access the administrator Playground through Express. A Ready PDF remains available for browsing during index failure. MongoDB retains text and visibility. Chroma stores derived vectors with stable references. Express reloads authorized passages before generation and rechecks the evidence after generation. See [RAG implementation](RAG_IMPLEMENTATION.md).

## Phase 8 private conversations

React calls the owner-scoped conversations API. Express claims a bounded MongoDB turn, checks current document permissions for recent history, and requests a local deterministic retrieval query from FastAPI. The Phase 7 search and generation path checks the evidence again. Express stores the validated response and dependencies, then applies the same access checks on history and source reads. The existing ticket route accepts reviewed, confirmed drafts independently. See [AI Support](AI_ASSISTANT.md) for schemas, APIs and verification. Phase 9 extends this workflow with separate review and approval endpoints.

## Phase 9 intelligent automation

[Controlled tools and ticket triage](INTELLIGENT_AUTOMATION.md) reuse the Gemini client. Python validates structured recommendations and native function proposals. Express checks user scope and dispatches at most one operation. Live ticket reads use MongoDB. Drafts require an owner-bound expiring review and explicit approval through the existing ticket creation service. Agents and administrators can review authorized issues on demand. [Analytics](ANALYTICS.md) aggregates MongoDB data behind Express administrator authorization. Python scripts publish [evaluation reports](AI_EVALUATION.md) to local JSON files. The React dashboard reads these through the same protected API. Loading a report never starts a Gemini run.
