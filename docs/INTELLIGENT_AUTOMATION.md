# Intelligent automation · Phase 9

## Start and try it

From the ResolveAI root in Windows PowerShell, with the [existing environment](RAG_IMPLEMENTATION.md) and MongoDB available, run

```powershell
npm.cmd run dev:all
```

- On **New ticket**, describe an issue in at least ten characters. **Analyze issue** sends only the title and description to Gemini. Review the suggested fields and reasons. **Replace fields with suggestion** explicitly copies them into the editable form. You can submit an ordinary manual ticket without AI.
- In [AI Support](http://localhost:5173/assistant), describe an issue, then request human help or choose **Prepare AI draft** after troubleshooting. **Edit and review ticket** opens the form. Review the four fields that will be shared with support. Only **Confirm and create** sends the approval request.
- Ask “Show my open tickets” or ask for the status of the actual number displayed on your ticket. Open the linked record to view full details according to your permissions.
- As the assigned support agent or an administrator, open a ticket and choose **Generate issue summary**. This sends its title and description after a permission check. It excludes internal notes, requester records and conversation history. The review has no button that automatically reclassifies, assigns or resolves a ticket.

## What the AI contributes

**Text classification** assigns a label to a report. Traditional supervised learning uses labeled training examples to fit a classifier. Here a pretrained language model reads the issue, the list of valid labels and the priority policy without training on the evaluation cases. This is **zero-shot classification**. Category and priority are separate decisions. A VPN issue can be minor for one person or critical during a company-wide outage.

| Priority | Working policy                                                                                                |
| -------- | ------------------------------------------------------------------------------------------------------------- |
| Low      | Minor inconvenience with a workable alternative                                                               |
| Medium   | Individual productivity affected while essential work can continue                                            |
| High     | Important work blocked or several people affected                                                             |
| Urgent   | Possible serious security incident, major outage or severe business disruption needing immediate human review |

Emotional language alone does not establish urgency. Ask for the affected scope and workaround if unclear. An incident report is not proof of compromise. Category recommendations map to network, hardware, application, identity, communication, security, database or general IT specialties. These are suggestions, with no assumed departments or assignments.

**Information extraction** identifies symptoms, attempted actions and impact. **Summarization** expresses the problem and outstanding issue concisely. For chat drafts Express sends the current user message plus at most five preceding user reports from that conversation, stopping at earlier non-search operations. Assistant advice, document text and ticket tool results are omitted. This avoids converting a suggested troubleshooting step into a claimed attempt. The model is instructed to ignore unrelated topics. User text may still contain unrelated information, so review the summary before sharing.

**Structured output** asks Gemini to return specific fields. In [automation.py](../ai-service/app/automation.py), Pydantic checks types, sizes, enumerations and unexpected fields. Express repeats those checks with Zod and the [central ticket labels](../shared/tickets.js).

```python
priority: Priority
categoryReason: Line
priorityReason: Line
impact: Line | None
attemptedSteps: list[Line] = Field(max_length=5)
```

The complete draft also includes intent, title, description, category, missing information, a clarification flag and next action. Explicit attempts and impact must be present in the submitted text. Unmatched attempts are removed and unsupported impact is suppressed. This check does not prove all generated prose is accurate. A human can edit the title, description, category and priority. Reasons and recommendations stay outside the submitted description unless a user copies them.

## How a tool request works

**Intent recognition** determines what the person wants. Exact status, list and clear draft requests can use deterministic routes. Other action-oriented questions use Gemini native function calling. Ordinary troubleshooting shares the existing RAG call, which can also classify the request as troubleshooting, knowledge, follow-up, general IT or unsupported. This avoids a separate classifier on each turn.

A chatbot can answer in text. A tool-using assistant can also propose a function with typed arguments. In ResolveAI the agentic behavior is limited to selecting one permitted operation. RAG retrieves authorized evidence for an answer. Tool selection can route to that same search or ask Express to look up a live ticket or prepare a draft.

The [Google Gen AI SDK integration](../ai-service/app/gemini.py) uses [native function declarations](https://ai.google.dev/gemini-api/docs/function-calling) for selection and [structured output](https://ai.google.dev/gemini-api/docs/structured-output) for analysis. Automatic execution is disabled. The Python service has no MongoDB access.

```python
if len(calls) != 1 or calls[0].name not in TOOLS:
    raise ServiceError(502, "invalid_output", "Expected one permitted operation.")
```

This rejects zero, parallel and unknown calls. The matching Pydantic schema then validates arguments. [Express](../backend/src/services/automation.js) validates them again.

```js
const { name, args } = toolSchema.parse(choice.action)
```

There is no dynamic invocation by name. Express selects a fixed code branch. Neither the arguments nor a generated message can supply the executing role, user ID, database query, approval or command.

| Function              | Execution boundary                                                                                                |
| --------------------- | ----------------------------------------------------------------------------------------------------------------- |
| search_knowledge_base | Existing authenticated RAG path. Current document visibility and revisions are checked.                           |
| prepare_ticket_draft  | Summarize reports and recommend labels. No ticket write.                                                          |
| get_ticket_status     | One valid RES number. A proposed number must match the user's supplied number. Existing ticket permissions apply. |
| list_my_tickets       | Current owner's records only. State, priority and literal title topic filters. Up to five linked cards.           |
| clarify_request       | Ask for missing details without running a business operation.                                                     |
| decline_request       | Explain the limit without executing a business operation.                                                         |

Ticket numbers are stored with the tool outcome. The API reloads authorized card fields when reading history. Status and assignment can therefore change over time. The matching count describes the original lookup. Ticket data is rendered directly, without a Gemini round trip. There is no model-call loop or ticket creation function exposed to Gemini.

## Approval and audit

**Human in the loop** means the signed-in user reviews the exact final fields and makes a separate decision to submit. Confirmation is a backend operation outside the AI tool list.

1. The [review route](../backend/src/routes/automation.js) validates the final four fields using the ticket schema. It checks chat ownership and references server-held analysis metadata or an actual assistant proposal.
2. MongoDB stores a random receipt ID, owner, action, optional conversation ID, digest of normalized fields, expiration, request ID and pending state. The digest binds the review to the exact fields. A manual AI analysis receipt lasts 30 minutes. A confirmation normally lasts five minutes.
3. Explicit approval must include confirmed set to true, the receipt and the same validated fields. The server checks expiry directly, even if MongoDB has not removed an expired record yet. Editing requires another review.

```js
const review = await Review.findOneAndUpdate(
  { ...filter, state: 'pending' },
  { $set: { state: 'executing' } },
  { returnDocument: 'after' },
)
```

Only one request claims a pending review. Express reuses [createTicket](../backend/src/services/tickets.js). A unique owner/request ID prevents duplicate tickets. Conversation submissions use the chat's stable key. Completed retries return the saved number during the receipt lifetime. If interrupted during submission, check My Tickets before retrying. Receipt, ticket and conversation writes span separate MongoDB documents, so a crash may leave a missing chat link.

4. Ticket metadata records the original recommendation, selected category and priority, whether both matched, model, generation time and review reference when available. Subsequent ticket edits use the ordinary authoritative fields. Chat turns retain the tool, outcome, timestamps, result references and available latency and usage. Deleting the chat removes its embedded activity. Expiring receipts do not retain full prompts. There is no permanent log of every unsuccessful browser click.

### API map

| Endpoint                                    | Input and purpose                                                                  |
| ------------------------------------------- | ---------------------------------------------------------------------------------- |
| POST /api/automation/analyze                | Title and description for one classification, priority and summary request         |
| POST /api/automation/review                 | Final ticket fields, request UUID and optional analysis or conversation references |
| POST /api/automation/approve                | Review ID, exact fields and explicit approval                                      |
| POST /api/automation/tickets/:number/assist | Empty object from an authorized staff member                                       |
| POST /api/conversations/:id/messages        | Existing owner-only chat endpoint handling the tool workflow                       |
| POST /api/tickets                           | Existing manual ticket path. AI approval parameters are rejected.                  |
| POST /api/v1/ai/agent                       | Internal bearer-authenticated Gemini function proposal                             |
| POST /api/v1/ai/prepare-ticket              | Internal bearer-authenticated structured analysis shared by all three interfaces   |

Existing session cookies, origin checks and X-ResolveAI write headers remain required. The tool proposals cannot set the endpoint path. Both new internal endpoints use the original Gemini client, provider timeout and bounded transient retry policy.

## Worked example from the isolated browser run

An employee described a VPN failure with LTW-V12. The assistant searched the authorized VPN guide. The employee then reported restarting the laptop without success and asked for a human support agent. The planner chose draft preparation. Gemini recommended Network and Connectivity and Medium priority. The review listed the restart as reported by the employee. The employee edited the title to “VPN still unavailable after laptop restart” and changed the priority to High.

At review time both the employee list and database showed no submitted ticket for this workflow. After explicit confirmation Express created RES-1001 through the existing ticket service. It appeared once in My Tickets and once in the support queue. The chat linked to the same ticket. The status lookup returned Open and High. A different employee received an unavailable response. After the test agent claimed it through the existing workflow, the assignment question found the agent using a native list proposal. Generating a staff summary did not change the version. With FastAPI temporarily unreachable a separate manual ticket was submitted successfully. These test records were removed.

| Screen            | Desktop                                              | Mobile                                             |
| ----------------- | ---------------------------------------------------- | -------------------------------------------------- |
| AI issue analysis | [1440](screenshots/automation-form-1440.png)         | [390](screenshots/automation-form-390.png)         |
| Draft             | [1440](screenshots/automation-draft-1440.png)        | [390](screenshots/automation-draft-390.png)        |
| Confirmation      | [1440](screenshots/automation-confirmation-1440.png) | [390](screenshots/automation-confirmation-390.png) |
| Created ticket    | [1440](screenshots/automation-created-1440.png)      | [390](screenshots/automation-created-390.png)      |
| Status            | [1440](screenshots/automation-status-1440.png)       | [390](screenshots/automation-status-390.png)       |
| Staff review      | [1440](screenshots/automation-staff-1440.png)        | [390](screenshots/automation-staff-390.png)        |

Screenshots cover different test moments and inputs. The status view precedes assignment. Chrome viewport checks covered 320, 375, 390, 768, 1024 and 1440 pixels.

## Evaluation and cost

The [32 fictional reports](triage-cases.json) have four manually labeled issues per category. Reference labels, reasons and clarification flags stay outside the model input. The [recorded live run](triage-results.json) used the first eight cases, one per category, with gemini-3.1-flash-lite. No example-based tuning was performed. After testing, validation was tightened to omit inferred impact. This postprocessing does not change the scored labels.

| Metric                         | Observed  |
| ------------------------------ | --------- |
| Valid structured results       | 8 of 8    |
| Category accuracy              | 8 of 8    |
| Macro precision, recall and F1 | 1.00 each |
| Priority agreement             | 6 of 8    |
| Invalid output rate            | 0 of 8    |
| Median analysis latency        | 981 ms    |

The training-site login problem and vague productivity slowdown were labeled Medium by the reference author and Low by Gemini. Priorities depend on impact assumptions. A small selected subset cannot establish production accuracy.

Accuracy is correct categories divided by valid classifications. Per class, precision measures how many predicted members are correct and recall measures how many reference members were found. F1 is twice precision times recall divided by their sum, using zero for an empty denominator. Macro scores average each metric equally over observed reference and predicted categories. Priority agreement compares exact labels. Invalid response rate divides schema failures by attempted requests. Provider errors are recorded separately from invalid output. Latency covers successful analysis calls.

The following checks use isolated test records and mocked provider calls.

```powershell
npm.cmd test
npm.cmd run test:ai
npm.cmd run lint
npm.cmd run format:check
npm.cmd run build
```

The separate evaluation consumes Gemini quota and replaces the results JSON. Use 32 for a full run if quota allows.

```powershell
.\ai-service\.venv\Scripts\python.exe ai-service/evaluate_triage.py --limit 8
```

### Configuration and limits

Use the existing [Phase 8 settings](AI_ASSISTANT.md). No new runtime dependency or API key is required. Optional backend settings are in [the example environment](../backend/.env.example).

| Variable                           | Default | Meaning                                                      |
| ---------------------------------- | ------- | ------------------------------------------------------------ |
| AI_GENERATIONS_PER_MINUTE          | 6       | Per-user rate per generation limiter                         |
| AI_AGENT_MAX_TICKETS               | 5       | Between one and five cards per lookup                        |
| AI_AGENT_TIMEOUT_SECONDS           | 180     | Overall chat wait limit, configurable from 10 to 240 seconds |
| AI_ACTION_CONFIRMATION_TTL_SECONDS | 300     | Receipt lifetime, configurable from 15 to 900 seconds        |

The single-tool maximum is fixed by design. A turn can use a planner and one downstream generation. Timeouts prevent late results being published but may not cancel provider work already underway. No billing changes are needed.

**Guardrails** are checks that limit what can be proposed, disclosed and executed. Secret detection and redaction are incomplete. Only send authorized data to Gemini. Prompts cannot guarantee resistance to injection or accurate summaries. Natural language routing can miss unusual phrasing. Manual review remains essential. [Phase 10 analytics](ANALYTICS.md) tracks usage. Automatic assignment and autonomous mutations are outside this implementation.

## Interview questions and answers

1. **What is classification?** Choosing a valid category for an input.
2. **What is zero-shot classification?** Applying a pretrained model to labels without training on task examples.
3. **How does supervised training differ?** It fits a model to labeled examples.
4. **What is intent?** The operation or answer a user seeks.
5. **What is extraction?** Selecting specific facts such as reported attempts.
6. **What is summarization?** Condensing relevant facts while retaining meaning.
7. **What is structured output?** A response matching named fields and types.
8. **Why validate twice?** Each service checks data crossing its trust boundary.
9. **What does a schema miss?** A well-formed claim may still be false.
10. **What is function calling?** A model proposes a named operation with arguments.
11. **Who executes the tool?** Express enforces authorization and dispatches a fixed branch.
12. **Why disable automatic SDK execution?** The application must inspect proposals before any action.
13. **Why use a fixed call limit?** It bounds cost and prevents recursive tool use.
14. **Why use RAG?** It provides current authorized document evidence for troubleshooting.
15. **Why query MongoDB for status?** Only the current ticket record establishes the actual state.
16. **Why bind a receipt to the draft?** Editing any field requires fresh approval.
17. **How are duplicate tickets avoided?** An atomic receipt claim and unique owner/request key protect retries.
18. **Why distinguish priority from category?** Impact varies even for the same technical issue.
19. **Why measure macro F1?** Each category contributes equally regardless of frequency.
20. **Why retain suggested and selected labels?** Later reviewers can study agreement without changing operational fields.
21. **What happens if Gemini is unavailable?** Users can still manage tickets, create them manually and use deterministic lookups.
22. **Why avoid training claims from feedback?** Ratings and overrides are observations. No model weights are updated.
