import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import mongoose from 'mongoose'
import { ADMIN, EMPLOYEE, AGENT } from '../../shared/roles.js'

// Never read a configured database URI for integration tests.
const db = 'resolveai_test_' + randomUUID().replaceAll('-', '')
const origin = 'http://localhost:5173'
Object.assign(process.env, {
  NODE_ENV: 'test',
  MONGODB_URI: 'mongodb://127.0.0.1:27017/' + db,
  CLIENT_ORIGIN: origin,
  JWT_SECRET: randomUUID(),
})
const { app } = await import('../src/app.js')
const { createAccount } = await import('../src/services/accounts.js')
const { User } = await import('../src/models/User.js')
let server, url
before(async () => {
  await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 3000 })
  server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  url = 'http://127.0.0.1:' + server.address().port + '/api'
})
after(async () => {
  server?.close()
  if (mongoose.connection.name === db && mongoose.connection.readyState === 1)
    await mongoose.connection.dropDatabase()
  await mongoose.disconnect()
})
async function request(path, status, body, cookie = '', headers = {}) {
  const method = !body
    ? 'GET'
    : ['/auth/profile', '/auth/password'].includes(path) || path.startsWith('/users/')
      ? 'PATCH'
      : 'POST'
  const response = await fetch(url + path, {
    method,
    body: body ? JSON.stringify(body) : undefined,
    headers: {
      Origin: origin,
      'X-ResolveAI': '1',
      'Content-Type': 'application/json',
      cookie,
      ...headers,
    },
  })
  const result = await response.json()
  assert.equal(response.status, status, path + ' expected ' + status + ' got ' + response.status)
  assert.equal(result.success, status < 400)
  assert.doesNotMatch(JSON.stringify(result), /passwordHash|sessionVersion|argon2|stack/i)
  const raw = response.headers.get('set-cookie') || ''
  return { ...result, cookie: raw.split(';')[0], raw }
}
function account(name) {
  return { email: name + '@example.org', password: randomUUID(), fullName: name + ' Test' }
}
async function signIn({ email, password }, code = 200) {
  return request('/auth/login', code, { email, password })
}
test('registration, session, profile and password rotation', async () => {
  const person = account('Employee')
  await request('/auth/me', 401)
  await request('/users', 401)
  await request('/auth/register', 403, person, '', { Origin: 'https://example.org' })
  await request('/auth/register', 403, person, '', { 'X-ResolveAI': '' })
  await request('/auth/register', 400, { ...person, role: ADMIN })
  await request('/auth/register', 400, { ...person, password: 'short' })
  const { data } = await request('/auth/register', 201, person)
  assert.equal(data.user.role, EMPLOYEE)
  assert.equal(data.user.email, person.email.toLowerCase())
  await request('/auth/register', 409, { ...person, email: ' ' + data.user.email + ' ' })
  await signIn({ ...person, password: randomUUID() }, 401)
  await signIn({ ...person, email: { $ne: null } }, 400)
  const { cookie, raw } = await signIn(person)
  assert.ok(
    raw.includes('HttpOnly') && raw.includes('SameSite=Strict') && raw.includes('Max-Age=28800'),
  )
  await request('/auth/me', 200, null, cookie)
  await request('/auth/me', 401, null, cookie + 'invalid')
  await request('/users', 403, null, cookie)
  await request('/auth/profile', 400, { fullName: 'Changed', role: AGENT }, cookie)
  const updated = await request(
    '/auth/profile',
    200,
    { fullName: 'Changed', department: 'IT', avatar: 'blue' },
    cookie,
  )
  assert.equal(updated.data.user.department, 'IT')
  const password = randomUUID()
  await request('/auth/password', 400, { currentPassword: randomUUID(), password }, cookie)
  await request('/auth/password', 200, { currentPassword: person.password, password }, cookie)
  await request('/auth/me', 401, null, cookie)
  await signIn(person, 401)
  const next = await signIn({ ...person, password })
  const out = await request('/auth/logout', 200, {}, next.cookie)
  assert.ok(out.raw.startsWith('resolveai=;'))
  await request('/auth/me', 401, null, next.cookie)
})
test('administrators can manage non-admins only, roles and deactivation revoke access', async () => {
  const admin = account('Admin')
  const owner = await createAccount(admin, ADMIN)
  const { cookie } = await signIn(admin)
  const agent = account('Agent')
  await request('/users', 400, { ...agent, role: ADMIN }, cookie)
  const {
    data: { user },
  } = await request('/users', 201, { ...agent, role: AGENT }, cookie)
  const session = await signIn(agent)
  await request('/users', 403, null, session.cookie)
  const list = await request(
    '/users?q=agent&role=Support%20Agent&status=Active&page=1',
    200,
    null,
    cookie,
  )
  assert.equal(list.data.total, 1)
  await request('/users/' + owner.id, 403, { status: 'Inactive' }, cookie)
  await request('/users/' + owner.id, 403, { role: EMPLOYEE }, cookie)
  const path = '/users/' + user.id
  await request(path, 400, { role: ADMIN }, cookie)
  await request(path, 200, { role: EMPLOYEE }, cookie)
  await request('/auth/me', 401, null, session.cookie)
  const employee = await signIn(agent)
  await request(path, 200, { status: 'Inactive' }, cookie)
  await request('/auth/me', 401, null, employee.cookie)
  await signIn(agent, 401)
  await request(path, 200, { status: 'Active' }, cookie)
  await request('/auth/me', 401, null, employee.cookie)
  assert.equal((await User.findById(user.id)).role, EMPLOYEE)
})
test('excess login traffic is rejected', async () => {
  let status
  for (let i = 0; i < 16; i++) {
    const res = await fetch(url + '/auth/login', {
      method: 'POST',
      headers: { Origin: origin, 'X-ResolveAI': '1', 'Content-Type': 'application/json' },
      body: '{}',
    })
    status = res.status
    if (status === 429) break
  }
  assert.equal(status, 429)
})
