# ResolveAI — Intelligent Enterprise Support

ResolveAI is an IT support workspace for employees, support agents and administrators.

**Phase 10** adds [administrator analytics](docs/ANALYTICS.md) and an [AI Evaluation Lab](docs/AI_EVALUATION.md) with local retrieval, live paired answers, saved triage predictions and isolated safety checks.

**Phase 9** adds [AI ticket analysis and controlled tools](docs/INTELLIGENT_AUTOMATION.md). Use Analyze issue on New ticket or ask AI Support to prepare a draft. Review and confirm before submission. See the [live evaluation subset](docs/triage-results.json).

**Phase 8** adds [private AI Support conversations](docs/AI_ASSISTANT.md) for all three roles. Open AI Support to ask questions, inspect sources, rate replies and review a support ticket before submission.

**Phase 7** adds [local vector search and grounded answers](docs/RAG_IMPLEMENTATION.md). From an existing Phase 6 installation run the following commands once before starting the servers.

```powershell
.\ai-service\.venv\Scripts\python.exe -m pip install -r ai-service/requirements.txt
.\ai-service\.venv\Scripts\python.exe ai-service/download_model.py
```

Start MongoDB and run `npm.cmd run dev:all`. Sign in as Administrator and open Knowledge Base → Index pending documents → RAG Playground. Semantic search runs locally. RAG answer sends approved context and the question to Gemini. See the [evaluation report](docs/rag-evaluation.json).

**Phase 6** adds the [Knowledge Base](docs/KNOWLEDGE_BASE.md). Administrators can upload, manage and inspect text PDFs. Support agents can read prepared guides. Use the [five fictional sample PDFs](docs/sample-knowledge/) to test processing. Keep the originals separately.

If upgrading from Phase 5, run these commands from the root with MongoDB running and the existing paired server configuration. A new install also needs the [Python setup](ai-service/README.md).

```powershell
npm.cmd ci
.\ai-service\.venv\Scripts\python.exe -m pip install -r ai-service/requirements.txt
npm.cmd run dev:all
```

**Phase 5** adds an optional [Python AI service](ai-service/README.md). Administrators can open Settings to check connectivity and deliberately test Gemini with a synthetic Wi-Fi issue. Only the test uses Gemini quota. See the [AI foundation guide](docs/AI_FOUNDATION.md).

**Phase 4** delivers ticket submission, assignment, triage, public conversations, internal support notes, resolution, reopening and closure. Each role has a dashboard with live MongoDB ticket data. Registration, cookie sessions, profile and password updates and administrative access controls remain active. Check service health in the header or open Workspace guide from the sidebar.

The administrator overview reads actual account totals and newest registrations. Employee troubleshooting tips are available locally. Administrators can open [Analytics](docs/ANALYTICS.md) for operational metrics and the [AI Evaluation Lab](docs/AI_EVALUATION.md) for reproducible offline reports. No sample records or invented ticket counts are included in the app.

See the [ticket walkthrough, API reference and screenshots](docs/TICKET_MANAGEMENT.md) and the [design system](docs/DESIGN_SYSTEM.md).

Use My Tickets to submit requests. Agents can claim work in Support Queue. Administrators can assign and reassign tickets. The database account needs permission to create the ticket collections and indexes. Tickets work independently of the AI service.

## Local setup on Windows

Use Node.js 24 or Node 22.18+ on the 22.x line, npm and a running MongoDB instance. From the project root in PowerShell, install dependencies and create missing configuration files.

```powershell
npm.cmd ci
if (!(Test-Path backend/.env)) { Copy-Item backend/.env.example backend/.env }
if (!(Test-Path frontend/.env) -and !(Test-Path frontend/.env.local)) { Copy-Item frontend/.env.example frontend/.env }
```

If JWT_SECRET is blank in a freshly copied template, this command fills the empty line with 48 random bytes encoded as hex. It leaves existing values alone.

```powershell
node -e "const fs=require('node:fs'),p='backend/.env',s=fs.readFileSync(p,'utf8');if(/^JWT_SECRET=\r?$/m.test(s))fs.writeFileSync(p,s.replace(/^JWT_SECRET=(?=\r?$)/m,'JWT_SECRET='+require('node:crypto').randomBytes(48).toString('hex')))"
```

Check the settings below, then run the following commands. The administrator prompt is needed once per new database. Register employees independently on the web.

```powershell
npm.cmd run admin:create
npm.cmd run dev
```

Open [ResolveAI](http://localhost:5173) using localhost consistently. Stop both servers with Ctrl+C. A fresh installation defaults to [API health on port 4000](http://localhost:4000/api/health). With PORT=5000 use [port 5000](http://localhost:5000/api/health). Look for database **connected**. A missing or unreachable URI still allows the API health route to work. Accounts require working storage and a signing secret.

## Configuration

| Location                             | Key           | Purpose                                                                                                                                                                                             |
| ------------------------------------ | ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| backend/.env                         | MONGODB_URI   | Use a dedicated database such as `mongodb://127.0.0.1:27017/resolveai`. The database user needs read, write and index creation permissions. For Atlas, include the database name and allow your IP. |
| backend/.env                         | JWT_SECRET    | Random signing key of at least 32 characters. Keep private. Rotation invalidates sessions.                                                                                                          |
| backend/.env                         | PORT          | API port, default 4000                                                                                                                                                                              |
| backend/.env                         | CLIENT_ORIGIN | Exact browser origin, default http://localhost:5173 without trailing slash                                                                                                                          |
| backend/.env                         | NODE_ENV      | development for request logs, production requires HTTPS origin, URI and signing key                                                                                                                 |
| frontend/.env.local or frontend/.env | VITE_API_URL  | Public API base with /api, e.g. http://localhost:5000/api for PORT=5000. Local overrides take priority.                                                                                             |

Restart after changing settings. Never put credentials in VITE_ variables or commit local configuration. The frontend and API must use the same site. See [Authentication](docs/AUTHENTICATION.md) for the deployment assumptions.

## Commands

| PowerShell command            | Purpose                                                                                                                                                                      |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm.cmd run dev`             | Start React and Express with file watching                                                                                                                                   |
| `npm.cmd run admin:create`    | Create the first administrator through hidden password prompts                                                                                                               |
| `npm.cmd run dev -w frontend` | Run Vite only                                                                                                                                                                |
| `npm.cmd start`               | Run the API only                                                                                                                                                             |
| `npm.cmd run build`           | Build frontend/dist                                                                                                                                                          |
| `npm.cmd test`                | Run Node integration tests. Requires local MongoDB at 127.0.0.1:27017 with permission to create and remove a disposable database. Never uses the configured application URI. |
| `npm.cmd run lint`            | Check JS and JSX                                                                                                                                                             |
| `npm.cmd run format:check`    | Check Prettier formatting                                                                                                                                                    |
| `npm.cmd run format`          | Format sources                                                                                                                                                               |

## Project map

- **frontend/** contains Vite, React, Tailwind, Inter, Lucide, React Router and Axios. The auth context restores sessions, pages render workflows and components share form controls.
- **backend/** contains Express, Mongoose, configuration, middleware, validation, account services, routes, the administrator CLI and integration tests.
- **shared/** defines role and status values used by both applications.
- **ai-service/** contains FastAPI, Gemini integration and mocked tests. After [setup](ai-service/README.md), use `npm.cmd run dev:all` for all three servers, `npm.cmd run dev:ai` for Python alone and `npm.cmd run test:ai` for Pytest. MongoDB runs separately.
- **docs/** contains the [architecture](docs/ARCHITECTURE.md), [authentication walkthrough and API](docs/AUTHENTICATION.md) and [AI learning guide](docs/AI_LEARNING.md).

## Try the three roles

1. Register an employee at /register. Sign in, reload, edit Profile and try /users. Expect Access denied.
2. Sign out and use the administrator created by the CLI. Open User Management, create a Support Agent and test search, filters and Details.
3. Sign in as the agent in a separate browser profile. Check the support overview and restricted access to /users. From the administrator window deactivate the agent, then refresh the agent window. Reactivation requires a new login.

Use a dedicated development database for manual testing. This phase makes real writes.
