import { Router } from 'express'
import { readFile } from 'node:fs/promises'
import { z } from 'zod'
import { ADMIN } from '../../../shared/roles.js'
import { authenticate, authorize } from '../middleware/session.js'
import { HttpError } from '../middleware/errors.js'
import { support, knowledge, ai, filters } from '../services/analytics.js'

export const analytics = Router()
analytics.use(authenticate, authorize(ADMIN), (_req, res, next) => {
  res.set('Cache-Control', 'no-store')
  next()
})
function send(res, name, data, download) {
  const report = { generatedAt: new Date(), ...data }
  if (download) return res.attachment('resolveai-' + name + '.json').json(report)
  res.json({ success: true, data: report })
}
for (const [name, get] of Object.entries({ support, ai, knowledge })) {
  analytics.get('/' + name, async (req, res) => {
    const options = filters(req.query, name === 'support')
    const metrics = await get(options)
    if (options.download && metrics.agents)
      metrics.agents = metrics.agents.map(({ status, active, solved, responded }, i) => ({
        label: 'Agent ' + (i + 1),
        status,
        active,
        solved: solved?.count ?? 0,
        meanResolutionMs: solved?.ms,
        meanResponseMs: responded?.ms,
        responses: responded?.count ?? 0,
      }))
    send(res, name, { filters: options.filters, metrics }, options.download)
  })
}
analytics.get('/evaluations/:id', async (req, res) => {
  const id = z.enum(['retrieval', 'paired', 'classification', 'safety']).parse(req.params.id)
  const { page, download } = z
    .strictObject({
      download: z.literal('json').optional(),
      page: z.coerce.number().int().min(1).max(100).default(1),
    })
    .parse(req.query)
  let report
  try {
    report = JSON.parse(
      await readFile(new URL('../../../docs/evaluations/' + id + '.json', import.meta.url), 'utf8'),
    )
    if (report.id !== id || !Array.isArray(report.rows) || report.rows.length > 100) throw Error()
  } catch (e) {
    if (e.code === 'ENOENT') return send(res, id, { id, status: 'not generated' })
    throw new HttpError(503, 'Report unavailable. Run the evaluation again.')
  }
  const total = report.rows.length
  if (!download) report.rows = report.rows.slice((page - 1) * 5, page * 5)
  send(res, id, { ...report, total }, download)
})
