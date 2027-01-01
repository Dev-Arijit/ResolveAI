# ResolveAI analytics

Start in the project root with the existing MongoDB, FastAPI and session configuration.

```powershell
npm.cmd run dev:all
```

Sign in as an administrator at [ResolveAI](http://localhost:5173/analytics). Choose Analytics, select a range and open an operational tab. The [Evaluation Lab](AI_EVALUATION.md) instead shows fixed experiments with their own dates. Agents and employees keep their personal dashboard views. The server rejects their organization-wide requests including downloads.

## Actual snapshot

The configured database returned zero tickets, active agents, conversations and measured AI requests across all dates on the Phase 10 verification run. All ticket states had zero entries. Timing, resolution and helpfulness rates were undefined. All five documents were Ready, indexed and employee accessible. Two cover networking and one each covers accounts, email and general support. MongoDB reported 30 chunks and 30 vectors. Chroma reported 30 records.

[Desktop overview](screenshots/analytics-overview-1440.png) and [mobile overview](screenshots/analytics-overview-390.png) show six temporary test tickets in an isolated database to exercise the charts. They are separate from the snapshot. Browser checks covered 320, 375, 390, 768, 1024, 1440 and 1920 px, including empty filters, pagination and JSON download.

## Data path

[React](../frontend/src/pages/Analytics.jsx) loads Recharts on demand. [Express](../backend/src/routes/analytics.js) checks the session and administrator role, validates inputs with Zod and disables caching. [Aggregation code](../backend/src/services/analytics.js) runs MongoDB pipelines with a 12 second limit. MongoDB 5 or later is needed for window functions. Each GET path below starts with `/api/analytics`.

| Path             | Contents                                                         |
| ---------------- | ---------------------------------------------------------------- |
| /support         | Ticket totals, timing, agent activity, trends and automation     |
| /ai              | Turn and feature counts, grounding, feedback, timing and reviews |
| /knowledge       | Document processing, visibility, chunks and index health         |
| /evaluations/:id | retrieval, paired, classification or safety from local JSON      |

Operational filters accept `range=7`, `30` (default), `90`, `all` or `custom`. For example, `/api/analytics/support?range=custom&from=2026-12-01&to=2026-12-31` includes both UTC dates by stopping just before January 1. Presets include today. Support also accepts category, priority, status and current agent ID. Evaluation pages start at 1 with five cases per page. Append `download=json` to export the selected summary or all cases in one report. Agent names are replaced by numbered labels in downloads. A selected agent ID can remain in the filter metadata. Treat exports as internal.

### Support definitions

- The first match selects tickets **created** in range. Status and assignment are current. Resolution and cancellation trends follow those tickets to the event date, which can fall later. Long ranges group by month. Empty buckets are omitted. Each series is capped at 500 buckets and the roster at 500 agents.
- Resolution rate divides currently resolved plus closed tickets by created minus cancelled tickets. Reopened tickets leave the numerator until resolved again. Reopened counts tickets with a recorded reopening. Active work uses the shared ticket state list.
- Resolution duration runs from creation to the latest applicable resolution. First response ends at the first public staff reply by someone other than the creator. Internal notes and assignment events do not qualify. Missing observations are excluded. Elapsed time includes weekends.
- The roster shows current workload. Response and resolution credit follows the recorded actor. A reassignment can split credit. The roster omits administrators and former agents. Differences in case difficulty limit comparisons.
- MongoDB `$facet` produces several summaries of the same selected records. `$setWindowFields` orders valid durations. Median averages the middle two for an even count. P95 takes rank ceil(0.95 × n) for at least 20 measurements. At n = 20 this is observation 19. Zero denominators return null.

### AI and knowledge definitions

- Conversation count uses creation date. Chat requests use each terminal turn's date. A logical retry that updates a turn counts once. A completed refusal is a successful application response. Failed requests equal requests minus successes. Grounding counts only explicit labels. Deleting a conversation removes its turn statistics.
- `$unionWith` adds [direct usage events](../backend/src/models/Usage.js) collected from Phase 10 onward. The earliest stored event indicates available history. These best-effort events capture feature, time, outcome, elapsed time and available model, token, source count, grounding or status metadata. No prompts, replies, tool arguments or feedback text are copied. Separate direct submissions count separately. SDK retries are inside one feature call. Offline evaluations stay in the Lab.
- Latency is measured application time for instrumented requests. Tokens sum reported generation and planner totals where available. Older records may lack measurements. Neither count is a billing ledger.
- Feedback response rate is currently rated turns divided by completed chat turns. Helpfulness is helpful divided by all ratings. In the isolated test two of three replies received ratings (66.7%) and one of those two was helpful (50%). Self-selection and personal preferences limit interpretation. There is no user-confirmed resolution measure.
- Completed operations, declines and unavailable lookups follow stored tool outcomes. Unavailable combines missing and inaccessible tickets to preserve privacy. Drafts, reviews and created tickets count different stages. Anonymous review IDs retain expiration or editing outcomes after receipt cleanup. Closing a browser without editing can leave a review pending until expiry. Ticket suggestion acceptance compares saved recommendations with submitted values. Escalation measures linked tickets. Neither establishes accuracy.
- Knowledge totals select uploads by creation date and report current state. The Chroma record count covers the whole collection regardless of range. Compare against all-time indexed metadata first. Equal totals alone cannot prove individual vectors are current.

## Verification

```powershell
npm.cmd test
npm.cmd run test:ai
npm.cmd run lint
npm.cmd run build
npm.cmd run format:check
```

The [integration tests](../backend/test/analytics.test.js) exercise real temporary MongoDB aggregations, authorization, filters, redaction and pagination. They do not seed the configured database.
