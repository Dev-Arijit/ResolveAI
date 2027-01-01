import { Router } from 'express'
import { measure } from '../models/Usage.js'
import { rateLimit } from 'express-rate-limit'
import { z } from 'zod'
import { ADMIN } from '../../../shared/roles.js'
import { READY, INDEXING, INDEXED } from '../../../shared/knowledge.js'
import { authenticate, authorize } from '../middleware/session.js'
import { KnowledgeDocument as Doc } from '../models/KnowledgeDocument.js'
import { stats, indexDocument, ask, recover } from '../services/rag.js'

export const rag = Router()
const limit = (n) =>
  rateLimit({
    windowMs: 60000,
    limit: n,
    keyGenerator: (req) => req.user.id,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { success: false, error: { message: 'Request limit reached. Wait one minute.' } },
  })
const send = (res, data) => res.json({ success: true, data })
const question = z.strictObject({ question: z.string().trim().min(3).max(600) })
rag.use(authenticate, authorize(ADMIN))
rag.get('/status', async (req, res) => send(res, await stats()))
rag.post('/index-pending', limit(5), async (req, res) => {
  z.strictObject({}).parse(req.body)
  await stats(true)
  const rows = await Doc.find({ status: READY, indexStatus: { $nin: [INDEXING, INDEXED] } })
    .select('_id')
    .limit(10)
  const results = []
  for (const row of rows) {
    try {
      const d = await indexDocument(row._id)
      results.push({ id: d._id, status: d.indexStatus, error: d.indexError })
    } catch {
      results.push({ id: row._id, status: 'Skipped' })
    }
  }
  send(res, results)
})
rag.post('/index/:id', limit(15), async (req, res) => {
  const id = z
    .string()
    .regex(/^[a-f0-9]{24}$/)
    .parse(req.params.id)
  const { force } = z.strictObject({ force: z.boolean().default(false) }).parse(req.body)
  await recover()
  send(res, await indexDocument(id, force))
})
for (const action of ['search', 'generate']) {
  rag.post('/' + action, limit(action === 'generate' ? 3 : 20), async (req, res) => {
    const input = question.parse(req.body)
    send(
      res,
      await measure(action === 'generate' ? 'Playground answer' : 'Semantic search', () =>
        ask(req.user.role, input.question, action === 'generate'),
      ),
    )
  })
}
