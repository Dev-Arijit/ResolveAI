# AI Support · Phase 8

## Try it

With the [Phase 7 setup](RAG_IMPLEMENTATION.md) complete, run the following command from the project root in Windows PowerShell.

```powershell
npm.cmd run dev:all
```

Sign in at [AI Support](http://localhost:5173/assistant) as an employee, agent or administrator. Choose a suggestion or type a question. Enter sends it and Shift+Enter adds a line. Expand a source to read the extracted passage. Use History to find, rename or delete a chat. The overview shows the signed-in user's own total and three most recent conversations.

No runtime packages or provider accounts were added. The optional backend setting AI_GENERATIONS_PER_MINUTE defaults to 6 requests per signed-in user in a one-minute window, including retries. Allowed values are 1 through 60. Limits are in-process. The test browser used temporary Playwright Core 1.66.1.

Keep MONGODB_URI, JWT_SECRET, CLIENT_ORIGIN and AI_SERVICE_URL in backend/.env. Preserve the matching private AI_SERVICE_TOKEN in both server environments. GEMINI_API_KEY and GEMINI_MODEL stay in ai-service/.env. Keep the existing local embedding and Chroma settings. No browser secret is required. Changing a server environment requires a restart.

## From question to answer

A conversational assistant answers a sequence of related questions. A **turn** pairs a user question with its reply. **Memory** helps determine what the user means. **Retrieval** finds current approved evidence for the answer. The two have different trust levels. An earlier assistant answer can contain a mistake and cannot establish company policy.

1. The employee asks “When should staff switch to Pier-West?” React creates a private conversation on the first send. Express checks the cookie, request origin, user status and ownership, then records the question with a unique request ID.
2. In a new chat the history is empty. The local rewrite step preserves this standalone question. No Gemini call is needed to understand its subject or create a title.
3. The Phase 7 CPU encoder produces a 384-dimensional query vector. Chroma searches only eligible document IDs and revisions. Express loads the matching passages from MongoDB and checks permissions, page, chunk and fingerprint.
4. The VPN Connectivity Troubleshooting Guide on page 1 says “Use Pier-West only when the service bulletin displays a Copper Diversion notice.” The context builder assigns a short ID. Gemini receives the question, bounded evidence and any relevant authorized history separately from the system instructions.
5. In the live employee test Gemini answered “Staff should switch to the Pier-West managed profile only when a Copper Diversion notice is displayed on the service bulletin.” Python validates structured fields and source IDs. Express checks them against the context and reloads evidence before accepting the result.
6. MongoDB saves the reply, suggested steps and references. React shows the answer and builds a page label from server data. The preview API reads the original chunk on demand. There is no retained PDF download.
7. The user asks “What should I do if that doesn't work?” The rewrite step carries the prior VPN topic into the search query. The follow-up in the live check discussed HarbourLink and LTW-V12. A fresh chat asking “When should I switch to it?” requested clarification.

### How memory stays bounded

From [the conversation service](../backend/src/services/conversations.js).

```js
const recent = turns.slice(-4)
const allowed = await accessible(role, recent)
let budget = 4800
```

This takes at most four previous question/reply pairs, or eight messages. It walks backward from the newest eligible answer and stops at a failed, inaccessible, ungrounded or over-budget turn. Each response contributes at most 1,400 characters, including steps and a follow-up. The entire window is capped at 4,800 characters. This bounds cost and reduces unrelated or private information sent externally.

From [FastAPI](../ai-service/app/rag.py).

```python
query = " ".join(filter(None, [topic.question[:130], hint[:50], question]))
```

For likely follow-ups, a pattern matches phrases such as “what next” or “switch to it”. The local rewrite combines a previous topic, an optional hyphenated name or code from the last authorized reply and the current question. The result is search text. Gemini still receives the original question. The method adds a local HTTP call with no extra provider quota. Ambiguous wording, topic changes and long discussions can defeat it. Restate the service and error if needed.

## Data model and consistency

[Conversation](../backend/src/models/Conversation.js) uses a single MongoDB document per chat with an index on owner, lastMessageAt and ID. The document contains title, active/full status, timestamps, private ticket idempotency key, confirmed ticket number and at most 60 embedded turns. Start another chat when full. Deletion removes the turns, source references, feedback and chat metadata together.

Each turn has a user request UUID, question of 3–600 characters, assistant subdocument ID, generation attempt, timestamps and pending, complete or failed status. The separate answer fields contain text, ordered steps, a follow-up, escalation flag, grounding, optional model identifier, elapsed generation workflow time and real usage when provided. Citation records retain document and chunk IDs, position and page. Dependencies retain all context document revisions, including inherited ones. No vectors or copies of full retrieved passages are stored.

From [the send route](../backend/src/routes/conversations.js).

```js
const active = { ...filter, 'turns.attempt': attempt }
```

A conditional version update claims the turn. Completion must match the owner, conversation and exact attempt. A deleted conversation cannot be recreated by a slow response. A repeated successful request returns the latest page. Retrying a failed last turn replaces its attempt with the same question and request ID. After five minutes a stranded pending reply becomes retryable. The browser reloads pending state after refresh and polls until completion. Delivery uses complete responses.

## API reference

[Express routes](../backend/src/routes/conversations.js) use the existing success and error envelopes. All chat operations are owner-only, including for administrators. Writes require the existing session, matching Origin, JSON and X-ResolveAI header.

| Method | Path                                                      | Behavior                                                                                               |
| ------ | --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| POST   | /api/conversations                                        | Create with an empty object                                                                            |
| GET    | /api/conversations                                        | Search titles with q and page, 15 per page                                                             |
| GET    | /api/conversations/:id                                    | Current summary                                                                                        |
| PATCH  | /api/conversations/:id                                    | Rename with title up to 80 characters                                                                  |
| DELETE | /api/conversations/:id                                    | Delete the private chat                                                                                |
| GET    | /api/conversations/:id/messages                           | Read ten turns per page, newest page first                                                             |
| POST   | /api/conversations/:id/messages                           | Send question and requestId UUID                                                                       |
| GET    | /api/conversations/:id/messages/:messageId/sources/:index | Read one authorized passage by zero-based citation position                                            |
| POST   | /api/conversations/:id/messages/:messageId/feedback       | Set value to helpful or unhelpful and optional reason up to 300 characters                             |
| POST   | /api/tickets                                              | Manual tickets only in Phase 9. Use /api/automation/review then /api/automation/approve for escalation |

FastAPI adds an authenticated POST /api/v1/rag/rewrite and extends /api/v1/rag/generate with bounded history. It uses the existing search, Gemini client and persistent index. The browser never calls these internal endpoints directly.

## Privacy, feedback and escalation

- Employee searches require Ready, Indexed and Employee accessible. Agents and administrators can also use staff documents. The server derives the role from the current account. Every historical answer depends on all its evidence, even passages the model did not cite. A missing, changed or newly restricted dependency hides the answer, blocks previews and prevents memory reuse. This can hide more answers than strictly necessary.
- A user can update their rating and optional reason on a completed reply. The latest value and time live on that reply within the owner's chat. Feedback does not go to Gemini and does not update model weights.
- **Human in the loop** means a person controls what gets submitted. Manual ticket opens the existing editable form with the title and first question. Choose category and priority, remove sensitive details, then confirm. Support receives only submitted ticket fields. The confirmed number links back to the ticket from the chat. One ticket can be associated per conversation. Deleting the chat leaves the independently submitted ticket intact.
- Chats remain until the owner deletes them. User-entered questions and titles are the user's own text and remain visible even if an answer is withheld. Changes apply on server reads. Previously viewed or copied information cannot be recalled. Local deletion does not establish deletion from backups or an external provider.
- Obtain appropriate authorization before sending confidential company information to Gemini. Secret patterns catch some obvious credentials. They cannot detect every secret. Never paste passwords, tokens or one-time codes.
- Evidence, history and user content are untrusted. System instructions are separate. The UI renders limited Markdown as text elements with inert URLs. The model cannot execute commands or submit tickets. Prompt injection and hallucinations remain possible. A valid citation proves which passage was supplied, not that every sentence follows from it.

## Fallbacks and verification

Unclear references prompt clarification. No authorized guides and no matching passage produce distinct messages. For a narrow set of standalone peripheral faults with no matching passage the existing general troubleshooting endpoint may supply explicitly labeled general guidance without citations. Unsupported company policy questions receive an insufficient-context response. Service failures preserve a retryable question. Long, token-dense queries may need shortening for the local encoder.

Run these checks in PowerShell with local MongoDB running.

```powershell
npm.cmd test
npm.cmd run test:ai
npm.cmd run lint
npm.cmd run format:check
npm.cmd run build
```

Routine tests mock provider calls. The separate live browser check used isolated MongoDB users, the five actual PDFs, a separate staff fixture, local embeddings, temporary Chroma storage and live Gemini. The unsupported reimbursement question returned insufficient information. The staff procedure was available only to the support agent in the employee/agent comparison. After a visibility change both affected replies were hidden, preview access failed and a follow-up needed clarification. Offline retry yielded one reply. The explicitly confirmed test ticket RES-1001 appeared in both ticket lists. The test records were removed afterward.

Chrome viewport checks covered 320, 375, 390, 430, 768, 1024, 1440 and 1920 pixels. Physical phone keyboards were not tested.

| Screen        | Desktop                                        | Mobile                                       |
| ------------- | ---------------------------------------------- | -------------------------------------------- |
| New chat      | [1440](screenshots/assistant-new-1440.png)     | [390](screenshots/assistant-new-390.png)     |
| Answer        | [1440](screenshots/assistant-active-1440.png)  | [390](screenshots/assistant-active-390.png)  |
| History       | [1440](screenshots/assistant-history-1440.png) | [390](screenshots/assistant-history-390.png) |
| Source        | [1440](screenshots/assistant-source-1440.png)  | [390](screenshots/assistant-source-390.png)  |
| Ticket review | [1440](screenshots/assistant-ticket-1440.png)  | [390](screenshots/assistant-ticket-390.png)  |

## Interview practice

1. **What makes a chat multi-turn?** A later question can refer to an earlier exchange in the same conversation.
2. **What does memory provide?** Recent context for resolving the user's intent.
3. **What does RAG provide?** Current evidence retrieved from authorized documents.
4. **Why bound history?** To limit disclosure, latency, cost and distractions.
5. **Why rewrite locally?** Common follow-ups can reuse the previous topic without an extra Gemini call.
6. **Why keep the original question?** Retrieval hints can be wrong and should not replace the user's request.
7. **Why use embedded turns?** The strict cap allows atomic changes and one-step deletion.
8. **What prevents duplicate requests?** UUIDs identify repeat submissions and a version check coordinates concurrent writers.
9. **What prevents a late answer overwriting a retry?** The database update must match the current attempt.
10. **Can an administrator browse employee history?** Every conversation lookup requires the authenticated owner ID.
11. **Why recheck sources on read?** Visibility can change after an answer is generated.
12. **Why track uncited context?** It can influence an answer even when omitted from the citation list.
13. **Why store feedback on the reply?** One owner has one current rating per response.
14. **Does a helpful vote train Gemini?** No. It updates a MongoDB field only.
15. **Who creates a ticket?** The user approves reviewed fields and Express runs the authorized ticket service.
16. **How can an answer still be wrong?** A model may misinterpret a valid passage. Review the excerpt and seek human support when uncertain.

[Phase 9](INTELLIGENT_AUTOMATION.md) adds reviewed drafts, triage and ticket reads. Its review and approval endpoints supersede the Phase 8 conversation submission flow.
