import { indexDocument, removeVectors } from '../services/rag.js'
import { Router } from 'express'
import { rateLimit } from 'express-rate-limit'
import multer from 'multer'
import { createHash } from 'node:crypto'
import { promisify } from 'node:util'
import { z } from 'zod'
import { ADMIN, AGENT } from '../../../shared/roles.js'
import {
  categories,
  statuses,
  visibilities,
  PROCESSING,
  READY,
  FAILED,
  STAFF,
} from '../../../shared/knowledge.js'
import { authenticate, authorize } from '../middleware/session.js'
import { HttpError } from '../middleware/errors.js'
import { KnowledgeDocument as Doc } from '../models/KnowledgeDocument.js'
import { maxBytes, timeout, processPdf } from '../services/documents.js'

export const documents = Router()
const admin = authorize(ADMIN)
const scope = (req) => (req.user.role === ADMIN ? {} : { status: READY })
const ok = (res, data) => res.json({ success: true, data })
const metadata = z.strictObject({
  title: z.string().trim().min(1, 'Enter a title.').max(150),
  description: z.string().trim().max(1000),
  category: z.enum(categories),
  visibility: z.enum(visibilities),
})
const page = z.coerce.number().int().min(1).max(100000).default(1)
const list = z.strictObject({
  page,
  q: z.string().trim().max(100).optional(),
  category: z.enum(categories).optional(),
  status: z.enum(statuses).optional(),
  visibility: z.enum(visibilities).optional(),
  sort: z.enum(['newest', 'title']).default('newest'),
})
const person = { path: 'uploadedBy', select: 'fullName' }
const absent = () => new HttpError(404, 'Document unavailable.')
documents.use(authenticate, authorize(ADMIN, AGENT))
documents.param('id', (req, res, next, id) => (/^[a-f\d]{24}$/i.test(id) ? next() : next(absent())))
// Recover interrupted jobs lazily. Only an expired job can change state here.
documents.use(async (req, res, next) => {
  if (req.user.role === ADMIN)
    await Doc.updateMany(
      { status: PROCESSING, updatedAt: { $lt: new Date(Date.now() - (timeout + 60) * 1000) } },
      {
        $set: {
          status: FAILED,
          processingError: 'Processing interrupted. Retry with the same source PDF.',
          completedAt: new Date(),
          chunks: [],
        },
      },
    )
  next()
})
documents.get('/stats', async (req, res) => {
  const groups = await Doc.aggregate([
    { $match: scope(req) },
    { $group: { _id: '$status', n: { $sum: 1 }, chunks: { $sum: '$chunkCount' } } },
  ])
  const group = (status) => groups.find((g) => g._id === status)
  ok(res, {
    total: groups.reduce((sum, g) => sum + g.n, 0),
    ready: group(READY)?.n || 0,
    failed: group(FAILED)?.n || 0,
    chunks: group(READY)?.chunks || 0,
    maxBytes,
    timeout,
  })
})
documents.get('/', async (req, res) => {
  const { q, page, sort, ...filters } = list.parse(req.query)
  const query = { $and: [scope(req), filters] }
  if (q) {
    const pattern = new RegExp(q.replace(/[.*+?^$(){}|[\]\\]/g, '\\$&'), 'i')
    query.$or = [{ title: pattern }, { filename: pattern }]
  }
  const [items, total] = await Promise.all([
    Doc.find(query)
      .populate(person)
      .sort(sort === 'title' ? { title: 1, _id: 1 } : { createdAt: -1, _id: -1 })
      .skip((page - 1) * 10)
      .limit(10)
      .lean(),
    Doc.countDocuments(query),
  ])
  ok(res, { items, total, page, pages: Math.max(1, Math.ceil(total / 10)) })
})
documents.get('/:id', async (req, res) => {
  const doc = await Doc.findOne({ _id: req.params.id, ...scope(req) })
    .populate(person)
    .lean()
  if (!doc) throw absent()
  ok(res, doc)
})
documents.get('/:id/chunks', async (req, res) => {
  const { page: n } = z.strictObject({ page }).parse(req.query)
  const doc = await Doc.findOne({ _id: req.params.id, status: READY })
    .select('+chunks chunkCount')
    .slice('chunks', [(n - 1) * 5, 5])
    .lean()
  if (!doc) throw absent()
  ok(res, {
    items: doc.chunks,
    total: doc.chunkCount,
    pages: Math.ceil(doc.chunkCount / 5),
    page: n,
  })
})

const limit = rateLimit({
  windowMs: 60000,
  limit: 12,
  keyGenerator: (req) => req.user.id,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { success: false, error: { message: 'Upload limit reached. Wait one minute.' } },
})
const parse = promisify(
  multer({
    storage: multer.memoryStorage(),
    limits: {
      files: 1,
      fileSize: maxBytes + 1,
      fields: 4,
      fieldSize: 5000,
      parts: 6,
      fieldNameSize: 50,
    },
  }).single('file'),
)
let active = false
async function ingest(req, res) {
  if (active) throw new HttpError(429, 'Another upload is in progress. Try again shortly.')
  active = true
  try {
    try {
      await parse(req, res)
    } catch (error) {
      if (error.code === 'LIMIT_FILE_SIZE') throw new HttpError(413, 'PDF exceeds the size limit.')
      throw new HttpError(400, 'Invalid upload. Select one PDF and check the fields.')
    }
    const file = req.file
    if (
      !file?.size ||
      !/\.pdf$/i.test(file.originalname) ||
      file.originalname.length > 240 ||
      /[\p{Cc}\\/]/u.test(file.originalname) ||
      file.buffer.subarray(0, 5).toString('latin1') !== '%PDF-'
    )
      throw new HttpError(400, 'Choose a valid, non-empty PDF.')
    if (file.size > maxBytes) throw new HttpError(413, 'PDF exceeds the size limit.')
    const fileHash = createHash('sha256').update(file.buffer).digest('hex')
    let doc
    await Doc.init()
    if (req.params.id) {
      z.strictObject({}).parse(req.body)
      doc = await Doc.findOneAndUpdate(
        { _id: req.params.id, status: FAILED, fileHash },
        { $set: { status: PROCESSING, processingError: null, completedAt: null, chunks: [] } },
        { returnDocument: 'after' },
      )
      if (!doc)
        throw new HttpError(
          409,
          'Retry requires the identical failed PDF. Upload a corrected file as a new document.',
        )
    } else {
      const fields = metadata.parse({ description: '', visibility: STAFF, ...req.body })
      try {
        doc = await Doc.create({
          ...fields,
          filename: file.originalname,
          fileHash,
          fileType: 'application/pdf',
          fileSize: file.size,
          uploadedBy: req.user._id,
        })
      } catch (e) {
        if (e.code === 11000)
          throw new HttpError(
            409,
            'This PDF already exists. Open its record to retry a failed upload.',
          )
        throw new HttpError(503, 'Could not save the document. Check database availability.')
      }
    }
    const job = { _id: doc._id, status: PROCESSING, updatedAt: doc.updatedAt }
    try {
      const report = await processPdf(file.buffer, fileHash)
      // Publish metadata and chunks together. A late worker cannot overwrite a retry.
      const saved = await Doc.findOneAndUpdate(
        job,
        { $set: { ...report, status: READY, completedAt: new Date() } },
        { returnDocument: 'after', runValidators: true },
      ).lean()
      if (!saved) throw new HttpError(409, 'Processing expired. Refresh the library.')
      res.status(req.params.id ? 200 : 201)
      // Extraction is already committed. Vector failure must preserve Ready.
      const indexed = await indexDocument(saved._id).catch(() => null)
      ok(res, indexed || saved)
    } catch (error) {
      const failure =
        error instanceof HttpError
          ? error
          : new HttpError(503, 'Unable to store the processing result. Refresh the library.')
      await Doc.updateOne(job, {
        $set: {
          status: FAILED,
          chunks: [],
          processingError: failure.message,
          completedAt: new Date(),
        },
      }).catch(() => {})
      throw failure
    }
  } finally {
    active = false
  }
}
documents.post('/', admin, limit, ingest)
documents.post('/:id/retry', admin, limit, ingest)
documents.patch('/:id', admin, async (req, res) => {
  const changes = metadata.partial().parse(req.body)
  if (!Object.keys(changes).length) throw new HttpError(400, 'Choose fields to update.')
  const doc = await Doc.findOneAndUpdate(
    { _id: req.params.id, status: { $ne: PROCESSING } },
    { $set: changes },
    { returnDocument: 'after', runValidators: true },
  ).lean()
  if (!doc) throw absent()
  ok(res, doc)
})
documents.delete('/:id', admin, async (req, res) => {
  const doc = await Doc.findOneAndDelete({ _id: req.params.id, status: { $ne: PROCESSING } })
  if (!doc) throw absent()
  const removed = await removeVectors(doc.id).catch(() => null)
  ok(res, { id: doc.id, vectorsRemoved: !!removed })
})
