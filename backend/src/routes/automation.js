import { Router } from 'express'
import { rateLimit } from 'express-rate-limit'
import { createHash } from 'node:crypto'
import { z } from 'zod'
import { authenticate, authorize } from '../middleware/session.js'
import { HttpError } from '../middleware/errors.js'
import { ADMIN, AGENT } from '../../../shared/roles.js'
import { looksSensitive, secretWarning } from '../../../shared/conversations.js'
import { env } from '../config/env.js'
import { Conversation } from '../models/Conversation.js'
import { TicketReview as Review } from '../models/TicketReview.js'
import { Ticket } from '../models/Ticket.js'
import { User } from '../models/User.js'
import { objectId } from '../validation.js'
import { creation, createTicket, getTicket } from '../services/tickets.js'
import { owned } from '../services/conversations.js'
import { analyze } from '../services/automation.js'
import { measure, trackReview } from '../models/Usage.js'

export const automation = Router()
const send = (res, data) => res.json({ success: true, data })
const limit = (n) =>
  rateLimit({
    windowMs: 60000,
    limit: n,
    keyGenerator: (req) => req.user.id,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { success: false, error: { message: 'Too many requests. Wait one minute.' } },
  })
const aiLimit = limit(env.chatRate)
automation.use(authenticate, limit(30), (req, res, next) => {
  res.set('Cache-Control', 'no-store')
  next()
})
const suggestion = (p) => ({
  model: p.model,
  generatedAt: p.generatedAt,
  suggestedCategory: p.draft.category,
  suggestedPriority: p.draft.priority,
})
automation.post('/analyze', aiLimit, async (req, res) => {
  const { title, description } = z
    .strictObject({
      title: z.string().trim().max(140),
      description: z.string().trim().min(10).max(5000),
    })
    .parse(req.body)
  const result = await measure('Issue analysis', () =>
    analyze([(title + ' ' + description).trim()], 'manual'),
  )
  const receipt = await Review.create({
    owner: req.user._id,
    action: 'analysis',
    suggestion: suggestion(result),
    expiresAt: new Date(Date.now() + 1800000),
  })
  send(res, { ...result, analysisId: receipt._id })
})
automation.post('/tickets/:number/assist', authorize(AGENT, ADMIN), aiLimit, async (req, res) => {
  z.strictObject({}).parse(req.body)
  const ticket = await getTicket(req.user, req.params.number)
  if (!ticket.access.staff) throw new HttpError(403, 'Full staff access required.')
  const result = await measure('Staff summary', () =>
    analyze([ticket.title + ' ' + ticket.description], 'review'),
  )
  const current = await getTicket(req.user, ticket.number)
  if (
    !current.access.staff ||
    current.version !== ticket.version ||
    !(await User.exists({
      _id: req.user._id,
      role: req.user.role,
      status: 'Active',
      sessionVersion: req.user.sessionVersion,
    }))
  )
    throw new HttpError(409, 'The ticket changed. Refresh it first.')
  send(res, result)
})
const fields = creation.omit({ requestId: true })
const digest = (data) => createHash('sha256').update(JSON.stringify(data)).digest('hex')
const reviewInput = z.strictObject({
  ticket: fields,
  requestId: z.uuid(),
  conversationId: objectId.optional(),
  messageId: objectId.optional(),
  analysisId: z.uuid().optional(),
})
automation.post('/review', async (req, res) => {
  const { ticket, requestId, conversationId, messageId, analysisId } = reviewInput.parse(req.body)
  if (looksSensitive(ticket.title + ' ' + ticket.description))
    throw new HttpError(400, secretWarning)
  const owner = req.user._id
  const chat = conversationId ? await owned({ _id: conversationId, owner }) : null
  if (chat && (!chat.turns.length || chat.ticketNumber))
    throw new HttpError(409, 'Check this conversation for an existing ticket.')
  let details
  if (analysisId) {
    const receipt = await Review.findOne({
      _id: analysisId,
      owner,
      action: 'analysis',
      expiresAt: { $gt: new Date() },
    })
    if (!receipt) throw new HttpError(409, 'Analysis expired. Analyze again or use manual entry.')
    details = receipt.suggestion
  } else if (messageId) {
    const proposal = chat?.turns.find((t) => String(t._id) === messageId)?.operation?.proposal
    if (!proposal) throw new HttpError(404, 'Draft unavailable.')
    details = suggestion(proposal)
  }
  const review = await Review.create({
    owner,
    conversationId,
    action: 'create_ticket',
    requestId: chat?.ticketKey || requestId,
    digest: digest(ticket),
    suggestion: details,
    expiresAt: new Date(Date.now() + env.confirmationSeconds * 1000),
  })
  await trackReview(review, 'pending')
  send(res, { reviewId: review._id, ticket, expiresAt: review.expiresAt })
})
automation.post('/dismiss', async (req, res) => {
  const { reviewId } = z.strictObject({ reviewId: z.uuid() }).parse(req.body)
  const review = await Review.findOneAndUpdate(
    {
      _id: reviewId,
      owner: req.user._id,
      action: 'create_ticket',
      state: 'pending',
      expiresAt: { $gt: new Date() },
    },
    { $set: { state: 'edited' } },
  )
  await trackReview(review, 'edited')
  send(res, { dismissed: Boolean(review) })
})
automation.post('/approve', async (req, res) => {
  const { reviewId, ticket } = z
    .strictObject({ reviewId: z.uuid(), ticket: fields, confirmed: z.literal(true) })
    .parse(req.body)
  const owner = req.user._id
  const filter = {
    _id: reviewId,
    owner,
    action: 'create_ticket',
    digest: digest(ticket),
    expiresAt: { $gt: new Date() },
  }
  const review = await Review.findOneAndUpdate(
    { ...filter, state: 'pending' },
    { $set: { state: 'executing' } },
    { returnDocument: 'after' },
  )
  if (!review) {
    const done = await Review.findOne({ ...filter, state: 'completed' })
    if (done) return send(res, { number: done.number })
    throw new HttpError(409, 'Review expired, changed or in progress. Review your ticket again.')
  }
  const { conversationId, requestId, suggestion: details } = review
  try {
    const chat = conversationId ? await owned({ _id: conversationId, owner }) : null
    if (chat && chat.ticketKey !== requestId) throw new HttpError(409, 'Conversation changed.')
    const metadata = {
      ...details,
      reviewId,
      conversationId,
      finalCategory: ticket.category,
      finalPriority: ticket.priority,
      accepted: details
        ? ticket.category === details.suggestedCategory &&
          ticket.priority === details.suggestedPriority
        : undefined,
    }
    const number = await createTicket(req.user, { ...ticket, requestId }, metadata)
    const created = await Ticket.findOne({ number, createdBy: owner }).select('+automation').lean()
    if (created?.automation?.reviewId !== reviewId)
      throw new HttpError(409, 'This request already has a ticket. Check My Tickets.')
    if (chat)
      await Conversation.updateOne(
        { _id: conversationId, owner },
        { $set: { ticketNumber: number } },
      )
    await Review.updateOne({ _id: reviewId }, { $set: { state: 'completed', number } })
    await trackReview(review, 'approved')
    send(res, { number })
  } catch (e) {
    await Review.updateOne({ _id: reviewId }, { $set: { state: 'pending' } })
    throw e
  }
})
