import { Router } from 'express'
import { z } from 'zod'
import { ADMIN, AGENT, EMPLOYEE } from '../../../shared/roles.js'
import { categories, priorities, states, active, OPEN, RESOLVED } from '../../../shared/tickets.js'
import { Ticket } from '../models/Ticket.js'
import { User } from '../models/User.js'
import { objectId } from '../validation.js'
import { authenticate, authorize } from '../middleware/session.js'
import { HttpError } from '../middleware/errors.js'
import { createTicket, changeTicket, getTicket, agentsQuery } from '../services/tickets.js'

export const tickets = Router()
tickets.use(authenticate)
const send = (res, data) => res.json({ success: true, data })
const sorts = {
  recent: { updatedAt: -1 },
  oldest: { createdAt: 1 },
  newest: { createdAt: -1 },
  priority: { rank: -1, updatedAt: -1 },
  resolved: { resolvedAt: -1 },
}
const scope = z.enum(['mine', 'assigned', 'queue'])
const filters = z.strictObject({
  scope: scope.default('mine'),
  status: z.enum(states).optional(),
  priority: z.enum(priorities).optional(),
  category: z.enum(categories).optional(),
  agent: objectId.optional(),
  assignment: z.enum(['assigned', 'unassigned']).optional(),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  q: z.string().trim().max(100).optional(),
  sort: z.enum(Object.keys(sorts)).default('recent'),
  page: z
    .string()
    .regex(/^[1-9]\d{0,5}$/)
    .transform(Number)
    .default(1),
  important: z.literal('yes').optional(),
  working: z.literal('yes').optional(),
})
function audience(user, view) {
  if (view === 'mine') return { createdBy: user._id }
  if (view === 'assigned' && user.role === AGENT) return { assignedTo: user._id }
  if (view === 'queue' && [ADMIN, AGENT].includes(user.role)) return {}
  throw new HttpError(403, 'Access denied.')
}
function queryFor(user, f) {
  const query = audience(user, f.scope)
  for (const key of ['priority', 'category', 'status']) if (f[key]) query[key] = f[key]
  if (f.working) query.status = { $in: active }
  if (f.important) {
    query.priority = { $in: ['High', 'Urgent'] }
    query.status = { $in: active }
  }
  if (f.agent && f.assignment === 'unassigned')
    throw new HttpError(400, 'Choose an agent or unassigned.')
  if (f.agent || f.assignment) {
    if (f.scope === 'assigned' || (f.agent && user.role !== ADMIN))
      throw new HttpError(403, 'Invalid assignment filter.')
    query.assignedTo = f.agent || (f.assignment === 'assigned' ? { $ne: null } : null)
    if (
      f.scope === 'queue' &&
      user.role === AGENT &&
      f.assignment === 'unassigned' &&
      f.status === OPEN
    )
      query.createdBy = { $ne: user._id }
  }
  if (f.from || f.to) {
    if (f.from > f.to) throw new HttpError(400, 'Start date must precede end date.')
    query.createdAt = {}
    if (f.from) query.createdAt.$gte = new Date(f.from)
    if (f.to) query.createdAt.$lt = new Date(Date.parse(f.to) + 86400000)
  }
  if (f.q) {
    const term = new RegExp(f.q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i')
    query.$or = [{ number: term }, { title: term }]
    if (user.role !== AGENT || f.scope !== 'queue') query.$or.push({ description: term })
  }
  return query
}
const summary =
  'number title category priority status assignedTo createdAt updatedAt resolvedAt version'
async function list(query, sort, skip, limit) {
  return Ticket.find(query)
    .sort({ ...sort, _id: -1 })
    .skip(skip)
    .limit(limit)
    .select(summary)
    .populate('assignedTo', 'fullName')
    .lean()
}
tickets.get('/', async (req, res) => {
  const f = filters.parse(req.query)
  const query = queryFor(req.user, f)
  const [items, total] = await Promise.all([
    list(query, sorts[f.sort], (f.page - 1) * 10, 10),
    Ticket.countDocuments(query),
  ])
  send(res, { items, total, page: f.page, pages: Math.ceil(total / 10) })
})
tickets.get('/agents', authorize(ADMIN), async (_req, res) => {
  send(res, await User.find(agentsQuery).select('fullName').sort({ fullName: 1 }).lean())
})
tickets.get('/stats', async (req, res) => {
  const user = req.user
  const { scope: view } = z.strictObject({ scope: scope.optional() }).parse(req.query)
  const chosen =
    view || (user.role === EMPLOYEE ? 'mine' : user.role === AGENT ? 'assigned' : 'queue')
  const query = audience(user, chosen)
  const [groups, recent] = await Promise.all([
    Ticket.aggregate([
      { $match: query },
      {
        $group: {
          _id: { status: '$status', priority: '$priority', agent: '$assignedTo' },
          count: { $sum: 1 },
        },
      },
    ]),
    list(query, sorts.recent, 0, 5),
  ])
  const counts = Object.fromEntries(states.map((s) => [s, 0]))
  const workload = new Map()
  let total = 0,
    urgent = 0,
    working = 0,
    unassigned = 0
  for (const {
    _id: { status, priority, agent },
    count,
  } of groups) {
    counts[status] += count
    total += count
    if (active.includes(status)) {
      working += count
      if (['High', 'Urgent'].includes(priority)) urgent += count
      if (!agent) unassigned += count
      else workload.set(String(agent), (workload.get(String(agent)) || 0) + count)
    }
  }
  const data = { counts, total, working, urgent, unassigned, recent }
  if (chosen === 'assigned') {
    data.available = await Ticket.countDocuments({
      status: OPEN,
      assignedTo: null,
      createdBy: { $ne: user._id },
    })
    data.resolved = await list({ ...query, status: RESOLVED }, sorts.resolved, 0, 5)
  }
  if (user.role === ADMIN && chosen === 'queue') {
    const people = await User.find({ $or: [agentsQuery, { _id: { $in: [...workload.keys()] } }] })
      .select('fullName status role')
      .lean()
    data.workload = people.map((p) => ({
      id: p._id,
      name: p.fullName,
      count: workload.get(String(p._id)) || 0,
      eligible: p.role === AGENT && p.status === 'Active',
    }))
    data.activity = await Ticket.aggregate([
      { $sort: { updatedAt: -1 } },
      { $limit: 8 },
      { $project: { number: 1, history: { $slice: ['$history', -8] } } },
      { $unwind: '$history' },
      { $sort: { 'history.at': -1 } },
      { $limit: 8 },
      {
        $project: {
          number: 1,
          at: '$history.at',
          name: '$history.name',
          description: '$history.description',
        },
      },
    ])
  }
  send(res, data)
})
tickets.post('/', async (req, res) => {
  send(res.status(201), { number: await createTicket(req.user, req.body) })
})
tickets.get('/:number', async (req, res) => send(res, await getTicket(req.user, req.params.number)))
tickets.get('/:number/history', async (req, res) => {
  const ticket = await getTicket(req.user, req.params.number)
  if (!ticket.access.full) throw new HttpError(403, 'Claim this ticket before viewing its history.')
  send(res, ticket.history)
})
for (const [method, path, action] of [
  ['patch', '', 'classify'],
  ['post', '/claim', 'claim'],
  ['patch', '/assignment', 'assign'],
  ['patch', '/status', 'status'],
  ['post', '/messages', 'message'],
]) {
  tickets[method]('/:number' + path, async (req, res) => {
    await changeTicket(req.user, req.params.number, action, req.body)
    send(res, { number: req.params.number })
  })
}
