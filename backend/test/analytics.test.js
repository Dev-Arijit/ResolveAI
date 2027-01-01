import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import mongoose from 'mongoose'
import { AGENT, ADMIN, EMPLOYEE } from '../../shared/roles.js'

const db = 'resolveai_analytics_' + randomUUID().replaceAll('-', '')
const origin = 'http://localhost:5173'
Object.assign(process.env, {
  NODE_ENV: 'test',
  AI_SERVICE_URL: 'http://127.0.0.1:1',
  CLIENT_ORIGIN: origin,
  MONGODB_URI: 'mongodb://127.0.0.1:27017/' + db,
  JWT_SECRET: randomUUID(),
})
const { app } = await import('../src/app.js')
const { createAccount } = await import('../src/services/accounts.js')
let server, url
const users = {}
before(async () => {
  await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 3000 })
  server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  url = 'http://127.0.0.1:' + server.address().port + '/api'
  for (const [key, role] of Object.entries({
    employee: EMPLOYEE,
    other: EMPLOYEE,
    admin: ADMIN,
    agent: AGENT,
    second: AGENT,
  })) {
    const credentials = { email: key + '@example.org', password: randomUUID() }
    const user = await createAccount({ ...credentials, fullName: key }, role)
    const response = await call(key, '/auth/login', 'POST', credentials)
    users[key] = { id: user.id, cookie: response.headers.get('set-cookie').split(';')[0] }
  }
})
after(async () => {
  server?.close()
  if (mongoose.connection.name === db && mongoose.connection.readyState === 1)
    await mongoose.connection.dropDatabase()
  await mongoose.disconnect()
})
function call(key, path, method = 'GET', body) {
  return fetch(url + path, {
    method,
    headers: {
      Cookie: users[key]?.cookie || '',
      Origin: origin,
      'Content-Type': 'application/json',
      'X-ResolveAI': '1',
    },
    body: JSON.stringify(body),
  })
}

const { Ticket } = await import('../src/models/Ticket.js')
const { Conversation } = await import('../src/models/Conversation.js')
const { KnowledgeDocument } = await import('../src/models/KnowledgeDocument.js')
const { Usage, measure, trackReview } = await import('../src/models/Usage.js')
async function read(path, user = 'admin', status = 200) {
  const response = await call(user, '/analytics/' + path)
  const result = await response.json()
  assert.equal(response.status, status, path + JSON.stringify(result.error))
  return result.data || result
}

test('analytics and downloads require administrator permission', async () => {
  for (const role of ['agent', 'employee']) {
    for (const path of [
      'support',
      'ai',
      'knowledge',
      'evaluations/paired',
      'support?download=json',
      'evaluations/retrieval?download=json',
    ])
      await read(path, role, 403)
  }
  await read('ai', 'none', 401)
  for (const path of [
    'support?range=custom&from=2026-05-02&to=2026-05-01',
    'support?priority=Critical',
    'support?agent=x',
    'ai?from=2025-01-01',
    'evaluations/not-a-report',
    'evaluations/safety?page=0',
  ])
    await read(path, 'admin', 400)
  const empty = (await read('support')).metrics
  assert.equal(empty.totals.created, 0)
  assert.equal(empty.totals.rate, null)
  assert.equal((await read('ai')).metrics.helpfulRate, null)
})
test('creation cohort, exact durations, actor credit and privacy-safe export', async () => {
  const owner = new mongoose.Types.ObjectId(users.employee.id)
  const agent = new mongoose.Types.ObjectId(users.agent.id)
  const at = (n) => new Date(Date.UTC(2026, 0, 1, n))
  const doc = {
    createdBy: owner,
    title: 'private report',
    description: 'private detail',
    priority: 'Low',
    category: 'Other',
    createdAt: at(0),
    assignedTo: null,
    history: [],
  }
  const event = (type, n) => ({ actor: agent, role: AGENT, type, at: at(n) })
  const docs = [
    {
      status: 'Resolved',
      resolvedAt: at(4),
      history: [
        event('note', 1),
        { ...event('reply', 1), internal: true },
        { ...event('reply', 1), actor: owner },
        event('reply', 2),
        event('Resolved', 4),
      ],
      automation: {
        reviewId: 'review',
        conversationId: owner,
        suggestedCategory: 'Hardware',
        finalCategory: 'Other',
        suggestedPriority: 'Low',
        finalPriority: 'Low',
      },
    },
    { status: 'Closed', resolvedAt: at(10), history: [event('Resolved', 10)] },
    {
      status: 'In Progress',
      reopenedAt: at(5),
      assignedTo: agent,
      history: [event('Resolved', 2)],
    },
    { status: 'Cancelled', cancelledAt: at(4) },
    { status: 'Open' },
    { status: 'Open', createdAt: at(24) },
  ]
  await Ticket.collection.insertMany(
    docs.map((d, i) => ({ ...doc, ...d, number: 'RES-' + (1001 + i), requestId: randomUUID() })),
  )
  const path = 'support?range=custom&from=2026-01-01&to=2026-01-01'
  const d = (await read(path)).metrics
  assert.equal(d.totals.created, 5)
  assert.equal(d.totals.reopened, 1)
  assert.equal(d.totals.unassigned, 1)
  assert.equal(d.totals.rate, 50)
  assert.equal(d.response.mean, 7200000)
  assert.equal(d.resolution.median, 25200000)
  assert.equal(d.agents.find((a) => a.id === users.agent.id).solved.count, 2)
  assert.equal(d.assisted.category, 0)
  assert.equal(d.assisted.priority, 1)
  assert.equal((await read(path + '&agent=' + agent)).metrics.totals.created, 1)
  const exp = await read(path + '&download=json')
  assert.deepEqual(exp.metrics.totals, d.totals)
  assert.equal(exp.filters.to, '2026-01-01')
  assert.doesNotMatch(
    JSON.stringify(exp),
    /private|@example|requestId|reviewId|actor|agent@example/,
  )
})
test('AI telemetry and ratings never include private content', async () => {
  const common = {
    status: 'complete',
    question: 'secret question',
    answer: 'secret answer',
    createdAt: new Date(),
    latencyMs: 200,
  }
  await Conversation.collection.insertOne({
    createdAt: new Date(),
    turns: [
      {
        ...common,
        feedback: { value: 'helpful', reason: 'secret reason' },
        usage: { total: 13 },
        operation: { outcome: 'completed', name: 'prepare_ticket_draft' },
      },
      { ...common, feedback: { value: 'unhelpful' } },
      common,
      { ...common, status: 'failed' },
    ],
  })
  await measure('Issue analysis', async () => ({
    draft: { description: 'secret report' },
    usage: { total: 4 },
  }))
  await assert.rejects(
    measure('Staff summary', async () => {
      throw new Error('secret error')
    }),
  )
  for (let i = 0; i < 50 && (await Usage.countDocuments()) < 2; i++)
    await new Promise((r) => setTimeout(r, 20))
  for (const outcome of ['pending', 'edited'])
    await trackReview(
      { activityId: randomUUID(), createdAt: new Date(0), expiresAt: new Date(1) },
      outcome,
    )
  const data = (await read('ai?range=all')).metrics
  assert.equal(data.expired, 1)
  assert.equal(data.edited, 1)
  assert.equal(data.drafts, 1)
  assert.equal(data.requests, 6)
  assert.equal(data.successRate, (100 * 4) / 6)
  assert.equal(data.feedbackRate, (100 * 2) / 3)
  assert.equal(data.helpfulRate, 50)
  assert.equal(data.tokens, 17)
  assert.equal(data.tools, 1)
  assert.equal(data.timing.p95, null)
  assert.doesNotMatch(JSON.stringify([data, await Usage.find()]), /secret/)
})
test('document counts and saved report pagination', async () => {
  await KnowledgeDocument.collection.insertOne({
    status: 'Ready',
    indexStatus: 'Indexed',
    category: 'Hardware',
    visibility: 'Staff only',
    chunkCount: 3,
    vectorCount: 5,
    fileHash: randomUUID(),
    title: 'private title',
  })
  const m = (await read('knowledge?range=all')).metrics
  assert.equal(m.vectors, 5)
  assert.equal(m.chunks, 3)
  assert.equal(m.staff, 1)
  assert.equal(m.records, null)
  assert.ok(!JSON.stringify(m).includes('private'))
  const report = await read('evaluations/retrieval?page=2')
  assert.equal(report.rows.length, 5)
  assert.equal((await read('evaluations/retrieval?download=json')).rows.length, report.total)
})
