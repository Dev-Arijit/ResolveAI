import { looksSensitive, secretWarning } from '../../../shared/conversations.js'
import { randomUUID } from 'node:crypto'
import { Router } from 'express'
import { rateLimit } from 'express-rate-limit'
import { z } from 'zod'
import { authenticate } from '../middleware/session.js'
import { HttpError } from '../middleware/errors.js'
import { objectId } from '../validation.js'
import { Conversation as Chat } from '../models/Conversation.js'
import { generate, owned, summary, messages, preview } from '../services/conversations.js'
import { env } from '../config/env.js'

export const conversations = Router()
const limit = (n) =>
  rateLimit({
    limit: n,
    windowMs: 60000,
    keyGenerator: (req) => req.user.id,
    legacyHeaders: false,
    standardHeaders: 'draft-7',
    message: { success: false, error: { message: 'Please wait a minute before trying again.' } },
  })
const send = (res, data) => res.json({ success: true, data })
const scope = (req) => ({ _id: objectId.parse(req.params.id), owner: req.user._id })
const page = z.coerce.number().int().min(1).max(10000).default(1)
const safe = z
  .string()
  .trim()
  .refine((s) => !looksSensitive(s), secretWarning)
const title = safe.pipe(z.string().min(1).max(80))
conversations.use(authenticate, (req, res, next) => {
  res.set('Cache-Control', 'no-store')
  next()
})
conversations.post('/', limit(15), async (req, res) => {
  z.strictObject({}).parse(req.body)
  send(res.status(201), summary(await Chat.create({ owner: req.user._id })))
})
conversations.get('/', async (req, res) => {
  const { q, page: p } = z
    .strictObject({ page, q: z.string().trim().max(80).optional() })
    .parse(req.query)
  const filter = { owner: req.user._id }
  if (q) filter.title = new RegExp(q.replace(/[.*+?^$()|[\]\\{}]/g, '\\$&'), 'i')
  const items = await Chat.find(filter)
    .select('title status lastMessageAt ticketNumber')
    .sort({ lastMessageAt: -1, _id: -1 })
    .skip((p - 1) * 15)
    .limit(15)
    .lean()
  send(res, { items, total: await Chat.countDocuments(filter) })
})
conversations.get('/:id', async (req, res) => send(res, summary(await owned(scope(req)))))
conversations.patch('/:id', async (req, res) => {
  const data = z.strictObject({ title }).parse(req.body)
  const chat = await Chat.findOneAndUpdate(scope(req), { $set: data }, { returnDocument: 'after' })
  if (!chat) throw new HttpError(404, 'Conversation unavailable.')
  send(res, summary(chat))
})
conversations.delete('/:id', async (req, res) => {
  if (!(await Chat.deleteOne(scope(req))).deletedCount)
    throw new HttpError(404, 'Conversation unavailable.')
  send(res, { deleted: true })
})
conversations.get('/:id/messages', async (req, res) => {
  send(res, await messages(req.user, await owned(scope(req)), page.parse(req.query.page)))
})
conversations.get('/:id/messages/:messageId/sources/:index', async (req, res) => {
  const chat = await owned(scope(req))
  const id = objectId.parse(req.params.messageId)
  send(
    res,
    await preview(
      req.user.role,
      chat.turns.find((t) => String(t._id) === id),
      z.coerce.number().int().min(0).max(9).parse(req.params.index),
    ),
  )
})
conversations.post('/:id/messages/:messageId/feedback', limit(30), async (req, res) => {
  const feedback = z
    .strictObject({
      value: z.enum(['helpful', 'unhelpful']),
      reason: safe.pipe(z.string().max(300)).optional(),
    })
    .parse(req.body)
  const result = await Chat.updateOne(
    {
      ...scope(req),
      turns: { $elemMatch: { _id: objectId.parse(req.params.messageId), status: 'complete' } },
    },
    { $set: { 'turns.$.feedback': { ...feedback, at: new Date() } } },
  )
  if (!result.matchedCount) throw new HttpError(404, 'Response unavailable.')
  send(res, feedback)
})
const input = z.strictObject({
  question: safe.pipe(z.string().min(3).max(600)),
  requestId: z.uuid(),
})
conversations.post('/:id/messages', limit(env.chatRate), async (req, res) => {
  const { question, requestId } = input.parse(req.body)
  const filter = scope(req)
  const chat = await owned(filter)
  const last = chat.turns.at(-1)
  const existing = chat.turns.find((t) => t.requestId === requestId)
  if (existing && existing.question !== question)
    throw new HttpError(409, 'Message ID already used.')
  const reply = async () => send(res, await messages(req.user, await owned(filter), 1))
  if (existing?.status === 'complete') return reply()
  const stale = last?.status === 'pending' && Date.now() - last.startedAt > 300000
  if (last?.status === 'pending' && !stale) {
    if (existing === last) return reply()
    throw new HttpError(409, 'A reply is already in progress.')
  }
  if (existing && existing !== last) throw new HttpError(409, 'Retry only the latest request.')
  if (!existing && chat.turns.length >= 60)
    throw new HttpError(409, 'Start a new conversation to continue.')
  const now = new Date(),
    attempt = randomUUID()
  const turn = {
    question,
    requestId,
    attempt,
    startedAt: now,
    createdAt: existing?.createdAt || now,
    status: 'pending',
    _id: existing?._id,
  }
  const index = chat.turns.length - (existing ? 1 : 0)
  const fields = { lastMessageAt: now }
  if (!index && chat.title === 'New conversation')
    fields.title = Array.from(question.replace(/\s+/g, ' '))
      .slice(0, 55)
      .join('')
      .slice(0, 72)
      .replace(/[\uD800-\uDBFF]$/, '')
  if (index === 59) fields.status = 'full'
  if (stale && !existing) throw new HttpError(409, 'Retry the interrupted message first.')
  // Compare and swap the version so simultaneous requests cannot claim the same turn.
  const update = existing
    ? { $set: { ...fields, ['turns.' + index]: turn } }
    : { $push: { turns: turn }, $set: fields }
  const claim = await Chat.updateOne({ ...filter, __v: chat.__v }, { ...update, $inc: { __v: 1 } })
  if (!claim.matchedCount) throw new HttpError(409, 'Conversation changed. Refresh to continue.')
  const active = { ...filter, 'turns.attempt': attempt }
  let result, timer
  try {
    result = await Promise.race([
      generate(req.user, active, chat.turns.slice(0, index), question),
      new Promise((_, reject) => {
        timer = setTimeout(
          () => reject(new HttpError(504, 'Generation timed out.')),
          env.turnSeconds * 1000,
        )
      }),
    ])
  } catch (error) {
    const detail = error instanceof HttpError ? error.message : ''
    result = {
      status: 'failed',
      operation: {
        name: 'support_request',
        outcome: 'failed',
        at: new Date(),
        failure: error.status || 500,
      },
      answer: /Gemini|Generation/.test(detail)
        ? 'Gemini could not prepare a response. Try again shortly.'
        : error.status === 409
          ? 'Access or sources changed. Refresh and try again.'
          : /Shorten/.test(detail)
            ? 'Please shorten your question.'
            : 'The knowledge service is unavailable. Try again or contact IT support.',
    }
  }
  clearTimeout(timer)
  const finished = new Date()
  const changes = Object.fromEntries(
    Object.entries({ ...result, completedAt: finished }).map(([k, v]) => ['turns.$.' + k, v]),
  )
  await Chat.updateOne(active, { $set: { ...changes, lastMessageAt: finished }, $inc: { __v: 1 } })
  await reply()
})
