# Ticket management

A ticket is a support request. The requester describes the problem, an agent investigates, and the requester can confirm the fix or explain why it failed. All screenshots below use temporary local accounts and actual saved test tickets.

| View           | Desktop                                      | Mobile                                     |
| -------------- | -------------------------------------------- | ------------------------------------------ |
| My Tickets     | [1440px](screenshots/ticket-list-1440.png)   | [390px](screenshots/ticket-list-390.png)   |
| Ticket details | [1440px](screenshots/ticket-detail-1440.png) | [390px](screenshots/ticket-detail-390.png) |

## Try it locally

Start with the [README](../README.md). Use separate browser profiles for an employee, an agent and an administrator. In a development database, create the agent through User Management.

1. As the employee, choose My Tickets → New ticket. Select Network and Connectivity and describe the problem. Note the RES number.
2. As administrator, search Support Queue for that number and assign an active agent. Alternatively an agent can open an unassigned request and claim it.
3. In Assigned Tickets, start work, send a public reply and request information. The requester can reply. After reviewing it the agent selects Resume work.
4. Add an internal note. Check the requester's conversation and activity views. Neither includes the note.
5. Resolve with a summary. Have the requester reopen with a reason, then resolve again. Confirm and close from the requester account. Check the timeline and each dashboard.

## Permission boundaries

All users may submit their own requests. Authentication identifies the creator. There is no creator field in the creation form or accepted request body.

| Actor         | Access                                                                                                                                                                                                                      |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Requester     | Read personal tickets, reply while nonterminal, cancel unassigned Open tickets, close or reopen personal Resolved tickets.                                                                                                  |
| Support Agent | Triage the queue, claim someone else's unassigned Open ticket, and see full content on assigned tickets. May classify, reply, add internal notes, request information and resolve assigned work. Cannot transfer ownership. |
| Administrator | Read all tickets and notes. Assign or reassign active requests, classify, respond, control the workflow, cancel an Open ticket even if assigned, and close or reopen a resolution.                                          |

For other agents' tickets, queue search covers number and title only. Triage omits descriptions, requester identity, conversation, resolution and history. Changing a URL cannot grant these permissions. The server returns allowed actions for the UI and checks them again on every write. Staff with personal tickets retain requester rights. An agent cannot claim or be assigned their own request.

Only active Support Agents qualify for assignment. If one is deactivated or changes role, the ticket keeps its assignment for traceability. Use the administrator workload link to find affected active tickets and choose Reassign agent. The former agent loses staff access. Assignment eligibility is checked at the time of selection on the server. A simultaneous account change can still require manual reassignment.

## Lifecycle

| From                 | To                   | Rule                                                   |
| -------------------- | -------------------- | ------------------------------------------------------ |
| Open                 | In Progress          | Start work after assignment                            |
| Open                 | Cancelled            | Requester while unassigned, or administrator           |
| In Progress          | Waiting for Employee | Include a public question                              |
| Waiting for Employee | In Progress          | Staff resumes work after review                        |
| In Progress          | Resolved             | Include a resolution summary                           |
| Resolved             | In Progress          | Requester or administrator supplies a reopening reason |
| Resolved             | Closed               | Requester or administrator confirms the solution       |

Closed and Cancelled are read-only. Reopening clears the current resolution and date while retaining earlier summaries in the timeline. The latest reopening actor, reason and date stay on the ticket. Reassignment updates assignedAt without resetting progress. The shared vocabulary and transition table live in shared/tickets.js.

## Storage and concurrency

Ticket stores the number, title, description, category, priority and numeric sorting rank, status, source, timestamps and references to User for the creator, assignee and reopening actor. The number, creation date, latest update, priority, owner, assignment and status indexes support the main views. Literal case-insensitive search escapes characters such as parentheses and may scan records. A dedicated search index would help at larger volumes.

A TicketCounter record uses MongoDB's atomic increment. Two concurrent creations receive different values. Numbers start at RES-1001. Gaps are possible after retries or failed inserts. The unique number index prevents duplicates. Each form generates a UUID requestId. The unique creator and requestId pair makes a retry of that submission return the existing number. A new form generates a new key.

Each successful write increments version. Imagine two agents see version 3. Only one update can match version 3 and change it to 4. The other receives HTTP 409 and must review the current state. This is optimistic concurrency control.

Each history entry belongs to its parent ticket. It records the user ID, name and role at the time, date, event type, description and applicable old and new values. Replies and internal notes are immutable entries in that same ordered array. React renders text with normal escaping. The server removes internal entries for requesters without staff access before sending a response.

MongoDB updates one document atomically. Appending the event and changing the ticket in the same update keeps them consistent even on standalone MongoDB. The trade-off is a bounded thread. Messages stop once the log contains 900 entries. The remaining space allows workflow events up to 1,000 total. No entries are silently lost. Long-running installations should migrate to paginated event storage before reaching these limits.

## API

Use the existing session cookie, JSON content type, exact browser Origin and X-ResolveAI header as described in [Authentication](AUTHENTICATION.md). All routes below are under /api/tickets. Substitute a ticket number such as RES-1001 for :number. All changes to existing tickets require the current integer version in the JSON body.

| Method | Path                | Input or result                                                                                                           |
| ------ | ------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| POST   | /                   | title (4–140 characters), description (10–5,000), category, priority, requestId (UUID). Returns the number with HTTP 201. |
| GET    | /                   | scope of mine (default), assigned (agents), or queue (staff). Returns items, total, page and pages.                       |
| GET    | /stats              | Role default or authorized scope. Returns counts and recent items.                                                        |
| GET    | /agents             | Administrator only. Active agents for assignment.                                                                         |
| GET    | /:number            | Full ticket with filtered history and access flags, or limited triage summary                                             |
| GET    | /:number/history    | Authorized chronological history                                                                                          |
| PATCH  | /:number            | priority and/or category                                                                                                  |
| PATCH  | /:number/assignment | agent (eligible User ID)                                                                                                  |
| POST   | /:number/claim      | version only                                                                                                              |
| PATCH  | /:number/status     | status and body for a question, resolution or reopening reason                                                            |
| POST   | /:number/messages   | body and optional internal boolean, default false                                                                         |

Message and workflow text is limited to 2,000 characters. The list accepts q, status, priority, category, assignment (assigned or unassigned), agent (administrator), from and to (inclusive UTC calendar dates), important=yes (active high or urgent), working=yes (active), page (10 items) and sort (recent, newest, oldest, priority or resolved). Requesters and assigned agents can also search descriptions in their own scopes. Invalid data returns 400, missing authentication 401, forbidden access 403, unknown tickets 404 and conflicts 409.

## Synchronization and statistics

The React useTickets hook refreshes mounted ticket queries after mutations, on window focus and every 30 seconds while visible. Background changes can take up to a polling interval to appear. Polling requests are cancelled on navigation. A draft keeps its original version so that staff can review concurrent changes before submitting.

MongoDB groups tickets by state, priority and assignment. Total includes every state, including Cancelled. Active means Open, In Progress or Waiting for Employee. Employee statistics cover personal requests. Agents see assigned active counts, available unassigned Open requests excluding their own, active high or urgent assignments, waiting tickets and recent resolutions. Administrators see the whole queue, active workload per agent and recent activity. Each list uses the corresponding permissions. Independent requests can briefly differ during concurrent writes.

## Future AI work

The Express service currently accepts manual submissions only. A future assistant could retrieve approved documentation, suggest a summary, category and priority, then ask the requester to confirm the fields. Express would identify the user, set the source itself and call the same creation service. A future tool call would still need validation, current permissions, an idempotency key and audit history. The assistant has no direct database access or active integration in Phase 4.
