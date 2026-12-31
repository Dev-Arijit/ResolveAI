# ResolveAI — Intelligent Enterprise Support

ResolveAI is an IT support workspace for employees, support agents and administrators.

**Phase 2** delivers employee registration, cookie sessions, role-specific navigation, profile and password updates, and administrator user management. The signed-in overview includes the Phase 1 health check, workspace guide and feature previews. Ticketing, analytics, workspace settings, knowledge publishing and AI support are planned.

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
- **ai-service/** is reserved for Python, FastAPI, Sentence Transformers, ChromaDB, LangChain and Gemini. No Python setup is needed.
- **docs/** contains the [architecture](docs/ARCHITECTURE.md), [authentication walkthrough and API](docs/AUTHENTICATION.md) and [AI learning guide](docs/AI_LEARNING.md).

## Try the three roles

1. Register an employee at /register. Sign in, reload, edit Profile and try /users. Expect Access denied.
2. Sign out and use the administrator created by the CLI. Open User Management, create a Support Agent and test search, filters and Details.
3. Sign in as the agent in a separate browser profile. Check the support overview and restricted access to /users. From the administrator window deactivate the agent, then refresh the agent window. Reactivation requires a new login.

Use a dedicated development database for manual testing. This phase makes real writes.
