# ResolveAI — Intelligent Enterprise Support

ResolveAI is an IT support workspace for employees, agents and administrators. The goal is to help employees find answers in approved company documentation and escalate unresolved problems to a human support team.

**Phase 1 · Foundation** provides a responsive overview, workspace guide, feature previews and a live service check. Anyone running the local app can view every preview. No accounts, tickets, usage data or AI responses are generated.

## Start locally

Use Node.js 24 (recommended) or Node.js 22.18+ on the 22.x line and npm. Open PowerShell in the repository root.

```powershell
npm.cmd ci
npm.cmd run dev
```

Open [the workspace](http://localhost:5173) and use **Refresh** under System status. The [health endpoint](http://localhost:4000/api/health) should report `online` and, by default, `unconfigured` for MongoDB. Stop both processes with Ctrl+C. The app uses local fonts and needs no cloud account, Docker or API key.

### Configuration

Both environment files are optional. To customize the defaults, copy the examples once if the destinations do not already exist.

```powershell
if (!(Test-Path backend/.env)) { Copy-Item backend/.env.example backend/.env }
if (!(Test-Path frontend/.env)) { Copy-Item frontend/.env.example frontend/.env }
```

| File          | Variable                   | Default or use                                                                                        |
| ------------- | -------------------------- | ----------------------------------------------------------------------------------------------------- |
| frontend/.env | VITE_API_URL               | http://localhost:4000/api                                                                             |
| backend/.env  | PORT                       | 4000                                                                                                  |
| backend/.env  | CLIENT_ORIGIN              | http://localhost:5173 (exact origin without trailing slash)                                           |
| backend/.env  | NODE_ENV                   | development enables request logs                                                                      |
| backend/.env  | MONGODB_URI                | Blank skips MongoDB. Optionally use a running instance such as `mongodb://127.0.0.1:27017/resolveai`. |
| backend/.env  | JWT_SECRET, AI_SERVICE_URL | Reserved and unused                                                                                   |

Restart after edits. If you change PORT, update VITE_API_URL too. For a different web port, change the Vite server port and CLIENT_ORIGIN together. Open the site using the configured hostname. Values prefixed with VITE_ are public. Keep all credentials server-side and out of source control.

## Commands

Run from the root. npm workspaces share one lockfile. Use `npm.cmd install` to resolve changes after editing dependencies.

| Command                                              | Purpose                                           |
| ---------------------------------------------------- | ------------------------------------------------- |
| `npm.cmd run dev`                                    | Run Vite and the API with file watching           |
| `npm.cmd run dev -w frontend`                        | Start Vite alone                                  |
| `npm.cmd start`                                      | Start the Express API alone                       |
| `npm.cmd run build`                                  | Build frontend/dist                               |
| `npm.cmd test`                                       | Run API integration tests with Node's test runner |
| `npm.cmd run lint`                                   | Check JavaScript and JSX with ESLint              |
| `npm.cmd run format:check`                           | Check Prettier formatting                         |
| `npm.cmd run format`                                 | Apply Prettier formatting                         |
| `Invoke-RestMethod http://localhost:4000/api/health` | Inspect API liveness while running                |

## System map

```text
React browser app  ->  Express API  ->  MongoDB (optional connection)
                            |
                            +->  FastAPI (planned)  ->  ChromaDB + Gemini (planned)
```

- **frontend/** uses React, Vite, JavaScript, Tailwind CSS, Lucide, React Router and Axios. Inside src, layouts and pages compose components, hooks manage request state, services handle HTTP, and assets hold the illustration. Shared tokens live in styles.css.
- **backend/** uses Node, Express, Mongoose, dotenv, Helmet, CORS and Morgan. Inside src, server.js owns startup and shutdown, app.js assembles middleware and routes, and config handles environment and storage. Tests live in test/.
- **ai-service/** reserves a home for Python. No Python setup is needed today.
- **docs/** contains the [architecture](docs/ARCHITECTURE.md) and [AI learning guide](docs/AI_LEARNING.md).

## Planned features

- JWT authentication and server-side permissions for employees, support agents and administrators.
- Employee ticket submission and tracking, agent assignment and workflow management.
- Knowledge publishing, search and document-grounded troubleshooting with citations.
- Analytics based on real ticket history and account settings.
- Python FastAPI service with Sentence Transformers, ChromaDB, LangChain and Gemini for retrieval and generation.

These capabilities have no active endpoints in Phase 1.
