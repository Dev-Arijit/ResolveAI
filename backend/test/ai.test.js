import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import { once } from 'node:events'
import mongoose from 'mongoose'
import { ADMIN, EMPLOYEE, AGENT } from '../../shared/roles.js'

test('administrator-only AI checks, fixed input, safe failures and offline isolation', async (t) => {
  const db = 'resolveai_ai_' + randomUUID().replaceAll('-', '')
  const token = randomUUID()
  const origin = 'http://localhost:5173'
  const model = 'gemini-test'
  let calls = 0
  let forwarded
  const python = createServer(async (req, res) => {
    res.setHeader('Content-Type', 'application/json')
    if (req.headers.authorization !== 'Bearer ' + token) {
      res.statusCode = 401
      return res.end(JSON.stringify({ error: { code: 'unauthorized' } }))
    }
    if (req.url === '/api/v1/status')
      return res.end(
        JSON.stringify({
          success: true,
          data: {
            online: true,
            configured: true,
            ready: true,
            model,
            version: '1.0.0',
            latencyMs: null,
            lastSuccess: null,
          },
        }),
      )
    calls++
    let body = ''
    for await (const chunk of req) body += chunk
    forwarded = JSON.parse(body)
    if (calls === 1)
      return res.end(
        JSON.stringify({
          success: true,
          data: {
            model,
            answer: 'Sample',
            troubleshootingSteps: [],
            followUpQuestion: null,
            suggestEscalation: false,
            grounding: 'general_knowledge',
            usage: null,
            latencyMs: 20,
          },
        }),
      )
    res.statusCode = 429
    res.end(JSON.stringify({ error: { code: 'quota', message: token } }))
  })
  let server
  t.after(async () => {
    server?.close()
    if (python.listening) python.close()
    if (mongoose.connection.name === db && mongoose.connection.readyState === 1)
      await mongoose.connection.dropDatabase()
    await mongoose.disconnect()
  })
  python.listen(0, '127.0.0.1')
  await once(python, 'listening')
  Object.assign(process.env, {
    NODE_ENV: 'test',
    MONGODB_URI: 'mongodb://127.0.0.1:27017/' + db,
    CLIENT_ORIGIN: origin,
    JWT_SECRET: randomUUID(),
    AI_SERVICE_TOKEN: token,
    AI_SERVICE_URL: 'http://127.0.0.1:' + python.address().port,
  })
  const { app } = await import('../src/app.js')
  const { env } = await import('../src/config/env.js')
  const { createAccount } = await import('../src/services/accounts.js')
  await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 3000 })
  server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const url = 'http://127.0.0.1:' + server.address().port + '/api'
  let cookie = ''
  async function request(path, status, body, security = '1') {
    const response = await fetch(url + path, {
      method: body ? 'POST' : 'GET',
      headers: {
        cookie,
        Origin: origin,
        'X-ResolveAI': security,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    })
    assert.equal(response.status, status, path)
    const payload = await response.json()
    assert.ok(!JSON.stringify(payload).includes(token))
    if (path === '/auth/login') cookie = response.headers.get('set-cookie').split(';')[0]
    return payload.data
  }
  await request('/ai/test', 401, {})
  await request('/ai/status', 401)
  for (const role of [EMPLOYEE, AGENT, ADMIN]) {
    const credentials = { email: randomUUID() + '@example.org', password: randomUUID() }
    await createAccount({ ...credentials, fullName: 'AI Test' }, role)
    await request('/auth/login', 200, credentials)
    if (role !== ADMIN) {
      await request('/ai/test', 403, {})
      await request('/ai/status', 403)
    }
  }
  assert.equal((await request('/ai/status', 200)).model, model)
  env.aiToken = randomUUID()
  await request('/ai/status', 502)
  env.aiToken = token
  await request('/ai/test', 403, {}, '')
  await request('/ai/test', 400, { message: 'customer data' })
  assert.equal(calls, 0)
  await request('/ai/test', 200, {})
  assert.deepEqual(Object.keys(forwarded), ['message'])
  assert.match(forwarded.message, /Wi-Fi/)
  await request('/ai/test', 429, {})
  await request('/ai/test', 429, {})
  assert.equal(calls, 2)
  python.close()
  await once(python, 'close')
  await request('/ai/status', 503)
  await request('/auth/me', 200)
  await request('/tickets', 200)
})
