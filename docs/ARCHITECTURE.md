# ResolveAI architecture

```text
Browser (React Router, AuthProvider)
   | Axios with credentials
   v
Express (Helmet, CORS, JSON, cookie parsing)
   |-- /api/health      public liveness
   |-- /api/auth        registration, login, session and profile
   |-- /api/users       authentication + administrator authorization
   v
Mongoose  ->  MongoDB users
   ^
   | shared account creation service
Local administrator CLI
```

## Current boundaries

React owns the view. The authentication context asks Express for the current user on startup and window focus. Routing maps roles from shared/roles.js to workspace URLs. The overview reads live health using useHealth. Refresh repeats the request. A failed check leaves navigation usable and reports unknown storage status.

Express owns permissions. Write requests pass an origin, custom header and JSON check. Authentication validates a signed cookie and looks up an active account with the matching session version. The users router additionally checks the current role. Zod validates incoming shapes and account services handle Argon2id hashing. Mongoose stores accounts with timestamps and builds a unique email index before the first insert. The API serializes an explicit list of public account fields.

The API starts independently of MongoDB. GET /api/health returns success and data containing status, database, timestamp and uptimeSeconds. Initial connection failures require a restart after correcting the URI or network. Liveness alone does not imply that accounts work. SIGINT and SIGTERM close the listener and database with a ten-second shutdown limit.

Read [Authentication](AUTHENTICATION.md) for endpoint contracts, security decisions, testing and session limitations.

## Future boundaries

Express will own ticket workflows, document access rules and persistent metadata. It will call FastAPI with a question and the authorized document scope. FastAPI will split approved text, embed passages, search ChromaDB and send relevant evidence to Gemini. Source references will travel back through Express. Credentials stay on the server. Proposed ticket actions will require explicit confirmation and a fresh authorization check. No AI or ticket endpoints exist yet.
