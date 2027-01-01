import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import mongoose from 'mongoose'
import { AGENT, ADMIN, EMPLOYEE } from '../../shared/roles.js'
import { categories, PROGRESS, WAITING, RESOLVED, CLOSED, CANCELLED } from '../../shared/tickets.js'
const db = 'resolveai_test_' + randomUUID().replaceAll('-', '')
const origin = 'http://localhost:5173'
Object.assign(process.env, {
  NODE_ENV: 'test',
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
async function api(key, path, method = 'GET', body, status = 200) {
  const res = await call(key, '/tickets' + path, method, body)
  const result = await res.json()
  assert.equal(res.status, status, path + ' ' + JSON.stringify(result.error))
  return result.data
}
const draft = () => ({
  title: 'VPN connection fails',
  description: 'Private network error on laptop',
  priority: 'High',
  category: categories[0],
  requestId: randomUUID(),
})
const create = async (fields = draft()) =>
  '/' + (await api('employee', '', 'POST', fields, 201)).number
test('ownership, visibility, conversation, resolution, reopening and closure', async () => {
  const fields = draft()
  const path = await create(fields)
  const personal = await api('agent', '?scope=mine&assignment=unassigned&status=Open')
  assert.equal(personal.total, 0)
  await api('agent', '?scope=queue&sort=invalid', 'GET', undefined, 400)
  await api('employee', '/invalid', 'GET', undefined, 400)
  await api('employee', '/RES-999999', 'GET', undefined, 404)
  await api('employee', '', 'POST', { ...draft(), category: 'Invalid' }, 400)
  await api('employee', path + '/messages', 'POST', { version: 0, body: '   ' }, 400)
  await api('employee', path, 'PATCH', { version: 0, priority: 'Urgent' }, 403)
  assert.equal(await create(fields), path)
  await api('employee', '', 'POST', { ...fields, createdBy: users.other.id }, 400)
  await api('other', path, 'GET', undefined, 403)
  await api('employee', '?scope=queue', 'GET', undefined, 403)
  assert.equal((await api('employee', '')).total, 1)
  assert.equal((await api('agent', '?scope=queue&q=Private')).total, 0)
  assert.equal((await api('agent', path)).description, undefined)
  await api('agent', path + '/history', 'GET', undefined, 403)
  await api('employee', path + '/claim', 'POST', { version: 0 }, 403)
  await api('admin', path + '/assignment', 'PATCH', { version: 0, agent: users.other.id }, 400)
  await api('admin', path + '/assignment', 'PATCH', { version: 0, agent: users.agent.id })
  assert.equal((await api('agent', '?scope=assigned')).total, 1)
  const triage = await api('second', path)
  assert.equal(triage.assignedTo._id, users.agent.id)
  assert.equal(triage.history, undefined)
  assert.equal(triage.createdBy, undefined)
  await api('second', path, 'PATCH', { version: 1, priority: 'Low' }, 403)
  await api('agent', path + '/status', 'PATCH', { version: 1, status: RESOLVED }, 400)
  let version = 1
  const change = (who, status, body) =>
    api(who, path + '/status', 'PATCH', { version: version++, status, body })
  const reply = (who, body, internal = false) =>
    api(who, path + '/messages', 'POST', { version: version++, body, internal })
  await change('agent', PROGRESS)
  await reply('agent', 'Checking the gateway')
  await change('agent', WAITING, 'Which device?')
  await reply('employee', 'My laptop')
  await change('agent', PROGRESS)
  await reply('agent', 'private note', true)
  const history = await api('employee', path + '/history')
  assert.doesNotMatch(JSON.stringify(history), /private note/)
  assert.match(JSON.stringify(await api('agent', path)), /private note/)
  await api(
    'employee',
    path + '/messages',
    'POST',
    { version, body: 'Secret', internal: true },
    403,
  )
  await api('agent', path + '/status', 'PATCH', { version, status: RESOLVED }, 400)
  await change('agent', RESOLVED, 'Reset VPN')
  await change('employee', PROGRESS, 'Still fails')
  await change('agent', RESOLVED, 'Replaced profile')
  await change('employee', CLOSED)
  const ticket = await api('employee', path)
  assert.equal(ticket.status, CLOSED)
  assert.ok(ticket.closedAt && ticket.reopenedAt && ticket.resolvedAt)
  assert.equal(ticket.history.length, version)
  await api('agent', path + '/messages', 'POST', { version, body: 'late' }, 403)
  for (const who of ['employee', 'admin', 'agent']) {
    const stats = await api(who, '/stats')
    assert.equal(stats.counts.Closed, 1)
    assert.equal(stats.counts.Resolved, 0)
  }
})
test('unique numbers, paging, filtering, cancellation, competing claims and reassignment', async () => {
  const paths = await Promise.all(Array.from({ length: 12 }, () => create()))
  assert.equal(new Set(paths).size, 12)
  const page = await api(
    'admin',
    '?scope=queue&assignment=unassigned&priority=High&status=Open&page=2&q=VPN&sort=priority',
  )
  assert.equal(page.items.length, 2)
  const [path, cancel] = paths
  await api('employee', cancel + '/status', 'PATCH', { version: 0, status: CANCELLED })
  const results = await Promise.all(
    ['agent', 'second'].map((key) =>
      call(key, '/tickets' + path + '/claim', 'POST', { version: 0 }),
    ),
  )
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409])
  const first = results[0].ok ? 'agent' : 'second'
  const next = first === 'agent' ? 'second' : 'agent'
  await api(first, path, 'PATCH', { version: 1, category: 'Hardware', priority: 'Urgent' })
  await call('admin', '/users/' + users[first].id, 'PATCH', { status: 'Inactive' })
  await api('admin', paths[2] + '/assignment', 'PATCH', { version: 0, agent: users[first].id }, 400)
  await api('admin', path + '/assignment', 'PATCH', { version: 2, agent: users[next].id })
  assert.equal((await api(next, path)).priority, 'Urgent')
  assert.equal((await api('admin', '/stats')).counts.Cancelled, 1)
})
