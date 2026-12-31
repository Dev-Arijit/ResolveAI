import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'

process.env.MONGODB_URI = ''
process.env.NODE_ENV = 'test'
process.env.CLIENT_ORIGIN = 'http://localhost:5173'
const { app } = await import('../src/app.js')
let server, url
before(async () => {
  server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  url = 'http://127.0.0.1:' + server.address().port
})
after(() => server.close())

test('health reports missing storage honestly and allows local UI', async () => {
  const response = await fetch(url + '/api/health', {
    headers: { Origin: process.env.CLIENT_ORIGIN },
  })
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('access-control-allow-origin'), process.env.CLIENT_ORIGIN)
  assert.equal(response.headers.get('x-powered-by'), null)
  const { success, data } = await response.json()
  assert.equal(success, true)
  assert.equal(data.status, 'online')
  assert.equal(data.database, 'unconfigured')
  assert.ok(Date.parse(data.timestamp))
  assert.ok(data.uptimeSeconds >= 0)
})
test('unknown routes and malformed JSON use safe errors', async () => {
  for (const [status, options] of [
    [404, {}],
    [400, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{private' }],
  ]) {
    const response = await fetch(url + '/missing', options)
    assert.equal(response.status, status)
    const payload = await response.json()
    assert.equal(payload.success, false)
    assert.ok(payload.error.message)
    assert.ok(!JSON.stringify(payload).includes('private'))
  }
})
