import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import jwt from 'jsonwebtoken'

Object.assign(process.env, {
  NODE_ENV: 'production',
  CLIENT_ORIGIN: 'https://workspace.example.org',
  MONGODB_URI: 'mongodb://127.0.0.1:27017/unused',
  JWT_SECRET: randomUUID(),
})
const { writeSession, clearSession, authenticate } = await import('../src/middleware/session.js')
test('production sessions are host-only, HTTPS-only, expiring and cleared with matching attributes', () => {
  const user = { id: randomUUID(), sessionVersion: 2 }
  let created
  writeSession(
    {
      cookie: (name, token, options) => {
        created = { name, token, options }
      },
    },
    user,
  )
  assert.equal(created.name, '__Host-resolveai')
  assert.deepEqual(created.options, {
    httpOnly: true,
    secure: true,
    sameSite: 'strict',
    path: '/',
    maxAge: 28800000,
  })
  const payload = jwt.verify(created.token, process.env.JWT_SECRET, {
    algorithms: ['HS256'],
    issuer: 'resolveai',
    audience: 'resolveai-web',
  })
  assert.equal(payload.exp - payload.iat, 28800)
  assert.equal(payload.sub, user.id)
  clearSession({
    clearCookie: (name, options) => {
      assert.equal(name, created.name)
      assert.deepEqual(options, { httpOnly: true, secure: true, sameSite: 'strict', path: '/' })
    },
  })
})
test('expired sessions are rejected before accessing storage', async () => {
  const expired = jwt.sign({ version: 0 }, process.env.JWT_SECRET, {
    subject: randomUUID(),
    issuer: 'resolveai',
    audience: 'resolveai-web',
    expiresIn: -1,
  })
  await assert.rejects(authenticate({ cookies: { '__Host-resolveai': expired } }, {}), {
    status: 401,
  })
})
