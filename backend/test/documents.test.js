import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { createHash, randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import { once } from 'node:events'
import mongoose from 'mongoose'
import dotenv from 'dotenv'
import { ADMIN, AGENT, EMPLOYEE } from '../../shared/roles.js'
import { STAFF, PUBLIC, categories } from '../../shared/knowledge.js'

test('document permissions, atomic processing, duplicates, retry, previews and cleanup', async (t) => {
  const db = 'resolveai_docs_' + randomUUID().replaceAll('-', '')
  const origin = 'http://localhost:5173'
  const live = process.env.TEST_LOCAL_PDF === '1'
  const folder = new URL('../../docs/sample-knowledge/', import.meta.url)
  const filenames = readdirSync(folder).filter((x) => x.endsWith('.pdf'))
  assert.equal(filenames.length, 5)
  const token = randomUUID()
  let hash,
    api,
    fail = false
  const vectors = new Map()
  let indexOffline = true
  const mock = createServer(async (req, res) => {
    if (req.url.includes('/rag/')) {
      assert.equal(req.headers.authorization, 'Bearer ' + token)
      let raw = ''
      for await (const piece of req) raw += piece
      const body = raw ? JSON.parse(raw) : {}
      const common = { version: 'a'.repeat(16), model: 'local' }
      const send = (data) => res.end(JSON.stringify({ success: true, data }))
      if (req.url.endsWith('/status'))
        return send({
          ...common,
          records: vectors.size,
          dimensions: 384,
          loaded: true,
          downloaded: true,
          threshold: 0.4,
          topK: 5,
        })
      if (req.url.endsWith('/index')) {
        if (indexOffline) return res.writeHead(503).end('{}')
        vectors.set(body.doc, {
          ...common,
          revision: body.revision,
          doc: body.doc,
          page: 1,
          position: 0,
          chunk: body.chunks[0].chunkId,
          distance: 0.1,
        })
        return send({ ...common, records: 1, ms: 1, revision: body.revision })
      }
      // Deliberately return out-of-scope vectors to verify Express checks them again.
      if (req.url.endsWith('/search')) return send([...vectors.values()])
      if (req.method === 'DELETE') {
        vectors.delete(req.url.split('/').pop())
        return send({ removed: true })
      }
      return res.writeHead(400).end('{}')
    }
    for await (const part of req) void part
    if (req.headers.authorization !== 'Bearer ' + token) res.writeHead(401).end('{}')
    else if (fail) res.writeHead(504).end('{}')
    else
      res.end(
        JSON.stringify({
          success: true,
          data: {
            pageCount: 1,
            readablePageCount: 1,
            characterCount: 6,
            chunkCount: 1,
            warnings: [],
            chunks: [
              {
                chunkIndex: 0,
                chunkId: hash + ':1:0:6',
                text: 'Sample',
                characterCount: 6,
                pageNumber: 1,
                start: 0,
                end: 6,
              },
            ],
          },
        }),
      )
  })
  t.after(async () => {
    api?.close()
    mock.close()
    if (mongoose.connection.name === db && mongoose.connection.readyState === 1)
      await mongoose.connection.dropDatabase()
    await mongoose.disconnect()
  })
  mock.listen(0, '127.0.0.1')
  await once(mock, 'listening')
  const config = live ? dotenv.parse(readFileSync(new URL('../.env', import.meta.url))) : {}
  Object.assign(process.env, {
    MONGODB_URI: 'mongodb://127.0.0.1:27017/' + db,
    JWT_SECRET: randomUUID(),
    NODE_ENV: 'test',
    CLIENT_ORIGIN: origin,
    AI_SERVICE_TOKEN: live ? config.AI_SERVICE_TOKEN : token,
    AI_SERVICE_URL: live ? 'http://127.0.0.1:8097' : 'http://127.0.0.1:' + mock.address().port,
  })
  const { app } = await import('../src/app.js')
  const { env } = await import('../src/config/env.js')
  const { createAccount } = await import('../src/services/accounts.js')
  const { KnowledgeDocument: Doc } = await import('../src/models/KnowledgeDocument.js')
  await mongoose.connect(process.env.MONGODB_URI)
  api = app.listen(0, '127.0.0.1')
  await once(api, 'listening')
  const base = 'http://127.0.0.1:' + api.address().port + '/api'
  const cookies = {}
  async function call(role, path, status = 200, method = 'GET', data) {
    const form = data instanceof FormData
    const res = await fetch(base + path, {
      method,
      headers: {
        Origin: origin,
        'X-ResolveAI': '1',
        Cookie: cookies[role] || '',
        ...(form ? {} : { 'Content-Type': 'application/json' }),
      },
      body: form ? data : JSON.stringify(data),
    })
    const body = await res.json()
    assert.equal(res.status, status, path + ' ' + JSON.stringify(body.error))
    if (path === '/auth/login') cookies[role] = res.headers.get('set-cookie').split(';')[0]
    return body.data
  }
  for (const role of [ADMIN, AGENT, EMPLOYEE]) {
    const credentials = { email: randomUUID() + '@example.org', password: randomUUID() }
    await createAccount({ ...credentials, fullName: 'PDF Tester' }, role)
    await call(role, '/auth/login', 200, 'POST', credentials)
  }
  function form(n = 0, retry = false, filename = filenames[n]) {
    const data = new FormData(),
      buffer = readFileSync(new URL(filenames[n], folder))
    hash = createHash('sha256').update(buffer).digest('hex')
    data.append('file', new Blob([buffer]), filename)
    if (!retry) {
      data.append('title', 'Manual ' + n)
      data.append('category', categories[0])
    }
    return data
  }
  const path = '/documents'
  for (const role of ['none', EMPLOYEE, AGENT])
    await call(role, path, role === 'none' ? 401 : 403, 'POST', form())
  await call(ADMIN, path, 400, 'POST', form(0, false, 'wrong.txt'))
  const invalid = form()
  invalid.set('file', new Blob(['not PDF']), 'fake.pdf')
  await call(ADMIN, path, 400, 'POST', invalid)
  const doc = await call(ADMIN, path, 201, 'POST', form())
  const id = path + '/' + doc._id
  assert.equal(doc.status, 'Ready')
  assert.equal(doc.visibility, STAFF)
  assert.ok(!doc.chunks)
  const { ask } = await import('../src/services/rag.js')
  for (const role of [EMPLOYEE, AGENT]) {
    await call(role, '/rag/index/' + doc._id, 403, 'POST', {})
    await call(role, '/rag/search', 403, 'POST', { question: 'Example' })
    await call(role, '/rag/generate', 403, 'POST', { question: 'Example' })
  }
  await call(ADMIN, '/rag/search', 400, 'POST', { question: 'Example', scope: {} })
  if (!live) {
    assert.equal(doc.indexStatus, 'Failed')
    indexOffline = false
    const retry = await call(ADMIN, '/rag/index/' + doc._id, 200, 'POST', {})
    assert.equal(retry.indexStatus, 'Indexed')
    assert.equal((await ask(EMPLOYEE, 'Example', true)).generated, false)
    assert.equal((await ask(AGENT, 'Example')).sources.length, 1)
  }
  await call(ADMIN, path, 409, 'POST', form(0, false, 'renamed.pdf'))
  for (const suffix of ['', id.slice(path.length), id.slice(path.length) + '/chunks', '/stats'])
    await call(EMPLOYEE, path + suffix, 403)
  const filtered = await call(
    AGENT,
    path + '?q=manual&category=' + encodeURIComponent(categories[0]) + '&status=Ready',
  )
  assert.equal(filtered.total, 1)
  assert.ok(!filtered.items[0].chunks)
  assert.equal((await call(AGENT, id)).filename, filenames[0])
  assert.equal((await call(AGENT, id + '/chunks')).items[0].pageNumber, 1)
  await call(AGENT, id, 403, 'PATCH', { visibility: PUBLIC })
  await call(AGENT, id, 403, 'DELETE', {})
  assert.equal(
    (await call(ADMIN, id, 200, 'PATCH', { title: 'Updated', visibility: PUBLIC })).visibility,
    PUBLIC,
  )
  assert.equal((await call(ADMIN, path + '?q=Updated&visibility=Employee%20accessible')).total, 1)
  await call(EMPLOYEE, id + '/chunks', 403)
  if (!live) {
    assert.equal((await ask(EMPLOYEE, 'Example')).sources.length, 1)
    const record = vectors.get(doc._id)
    const rev = record.revision
    record.revision = '0'.repeat(64)
    assert.equal((await ask(EMPLOYEE, 'Example')).sources.length, 0)
    record.revision = rev
  }
  const service = env.aiUrl
  env.aiUrl = 'http://127.0.0.1:1'
  await call(ADMIN, path, 503, 'POST', form(1))
  env.aiUrl = service
  const failed = (await call(ADMIN, path + '?status=Failed')).items[0]
  const failedId = path + '/' + failed._id
  await call(AGENT, failedId, 404)
  await call(ADMIN, failedId + '/chunks', 404)
  assert.equal((await call(AGENT, path + '/stats')).total, 1)
  assert.equal((await call(ADMIN, path + '/stats')).failed, 1)
  await call(ADMIN, failedId + '/retry', 409, 'POST', form(2, true))
  await Doc.collection.updateOne(
    { _id: new mongoose.Types.ObjectId(failed._id) },
    { $set: { status: 'Processing', updatedAt: new Date(0) } },
  )
  assert.match((await call(ADMIN, failedId)).processingError, /interrupted/)
  if (!live) {
    fail = true
    await call(ADMIN, failedId + '/retry', 504, 'POST', form(1, true))
    fail = false
  }
  await call(ADMIN, failedId + '/retry', 200, 'POST', form(1, true))
  for (let i = 2; i < 5; i++) await call(ADMIN, path, 201, 'POST', form(i))
  if (!live) {
    assert.equal((await ask(EMPLOYEE, 'Example')).sources.length, 1)
    await call(ADMIN, id, 200, 'PATCH', { visibility: STAFF })
    assert.equal((await ask(EMPLOYEE, 'Example')).sources.length, 0)
    assert.equal((await ask(AGENT, 'Example')).sources.length, 5)
  }
  const stats = await call(ADMIN, path + '/stats')
  assert.equal(stats.ready, 5)
  assert.equal(stats.chunks, live ? 30 : 5)
  for (const row of (await call(ADMIN, path)).items) {
    const url = path + '/' + row._id
    const chunks = (await call(AGENT, url + '/chunks')).items
    if (live) {
      assert.equal(row.pageCount, 3)
      assert.equal(chunks.length, 5)
      chunks.push(...(await call(ADMIN, url + '/chunks?page=2')).items)
      assert.deepEqual(
        chunks.map((c) => c.pageNumber),
        [1, 1, 2, 2, 3, 3],
      )
      assert.ok(chunks.some((c) => c.text.includes('LTW-')))
    }
    await call(ADMIN, url, 200, 'DELETE', {})
    await call(AGENT, url + '/chunks', 404)
  }
  assert.equal(vectors.size, 0)
  assert.equal(await Doc.countDocuments(), 0)
  assert.equal((await call(ADMIN, path + '/stats')).chunks, 0)
})
