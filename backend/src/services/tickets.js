import { z } from 'zod'
import { ADMIN, AGENT } from '../../../shared/roles.js'
import {
  categories,
  priorities,
  states,
  limits,
  active,
  transitions,
  OPEN,
  PROGRESS,
  WAITING,
  RESOLVED,
  CLOSED,
  CANCELLED,
} from '../../../shared/tickets.js'
import { Ticket, nextNumber } from '../models/Ticket.js'
import { User } from '../models/User.js'
import { objectId } from '../validation.js'
import { HttpError } from '../middleware/errors.js'

const text = (min, max) => z.string().trim().min(min).max(max)
const fields = { priority: z.enum(priorities), category: z.enum(categories) }
export const creation = z.strictObject({
  ...fields,
  title: text(4, limits.title),
  description: text(10, limits.description),
  requestId: z.uuid(),
})
const version = z.number().int().nonnegative()
const body = text(1, limits.message)
const actions = {
  classify: z.strictObject({
    version,
    priority: fields.priority.optional(),
    category: fields.category.optional(),
  }),
  assign: z.strictObject({ version, agent: objectId }),
  claim: z.strictObject({ version }),
  status: z.strictObject({ version, status: z.enum(states), body: body.optional() }),
  message: z.strictObject({ version, body, internal: z.boolean().default(false) }),
}
const conflict = () =>
  new HttpError(409, 'Ticket changed. Refresh and review the latest details before retrying.')
function check(allowed, message = 'You cannot perform this action.', status = 403) {
  if (!allowed) throw new HttpError(status, message)
}
function event(user, type, description, extra = {}) {
  return {
    actor: user._id,
    name: user.fullName,
    role: user.role,
    at: new Date(),
    type,
    description,
    ...extra,
  }
}
export async function createTicket(user, input, automation) {
  const data = creation.parse(input)
  const key = { createdBy: user._id, requestId: data.requestId }
  const existing = await Ticket.findOne(key).select('number')
  if (existing) return existing.number
  try {
    const ticket = await Ticket.create({
      ...data,
      ...key,
      ...(automation ? { source: 'assistant', automation } : {}),
      number: await nextNumber(),
      rank: priorities.indexOf(data.priority),
      history: [event(user, 'created', 'Created ticket', { to: OPEN })],
    })
    return ticket.number
  } catch (error) {
    if (error.code === 11000) {
      const previous = await Ticket.findOne(key).select('number')
      if (previous) return previous.number
    }
    throw error
  }
}
export const numberSchema = z.string().regex(/^RES-[1-9]\d{3,15}$/)
const same = (id, user) => String(id) === user.id
export function permissions(t, user) {
  const owner = same(t.createdBy, user)
  const admin = user.role === ADMIN
  const agent = user.role === AGENT
  const assigned = agent && same(t.assignedTo, user)
  const staff = admin || assigned
  const working = active.includes(t.status)
  const claim = agent && !owner && !t.assignedTo && t.status === OPEN
  const allowed = transitions[t.status].filter((next) => {
    if (next === CANCELLED) return admin || (owner && !t.assignedTo)
    if (t.status === RESOLVED) return admin || owner
    return staff && !!t.assignedTo
  })
  return {
    full: owner || staff,
    staff,
    claim,
    assign: admin && working,
    classify: staff && working,
    reply: (staff || owner) && (working || t.status === RESOLVED),
    allowed,
  }
}
export const agentsQuery = { role: AGENT, status: 'Active' }
export async function getTicket(user, number) {
  const t = await Ticket.findOne({ number: numberSchema.parse(number) })
    .select('-requestId')
    .lean()
  if (!t) throw new HttpError(404, 'Ticket not found.')
  const access = permissions(t, user)
  check(access.full || user.role === AGENT)
  if (!access.full) {
    const { title, status, priority, category, createdAt, updatedAt, version } = t
    const assignedTo = t.assignedTo
      ? await User.findById(t.assignedTo).select('fullName').lean()
      : null
    return {
      number,
      title,
      status,
      priority,
      category,
      createdAt,
      updatedAt,
      version,
      assignedTo,
      access,
    }
  }
  if (!access.staff) t.history = t.history.filter((item) => !item.internal)
  await Ticket.populate(t, {
    path: 'createdBy assignedTo',
    select: 'fullName role status',
    options: { lean: true },
  })
  return { ...t, access }
}

export async function changeTicket(user, number, action, input) {
  const data = actions[action].parse(input)
  const t = await Ticket.findOne({ number: numberSchema.parse(number) })
    .select('-history -description')
    .lean()
  if (!t) throw new HttpError(404, 'Ticket not found.')
  const access = permissions(t, user)
  check(access.full || (user.role === AGENT && action === 'claim'))
  if (t.version !== data.version) throw conflict()
  const changes = {},
    events = []
  const record = (type, label, extra) => events.push(event(user, type, label, extra))
  const now = new Date()
  if (action === 'assign' || action === 'claim') {
    check(access[action])
    const id = action === 'claim' ? user.id : data.agent.toLowerCase()
    check(
      id !== String(t.createdBy) && id !== String(t.assignedTo),
      'Choose another agent who is not the requester.',
      400,
    )
    const agent = await User.findOne({ _id: id, ...agentsQuery }).select('fullName')
    check(agent, 'Choose an active support agent.', 400)
    changes.assignedTo = agent._id
    changes.assignedAt = now
    record(t.assignedTo ? 'reassigned' : 'assigned', 'Assigned to ' + agent.fullName, {
      from: t.assignedTo?.toString(),
      to: id,
    })
  } else if (action === 'classify') {
    check(access.classify)
    for (const key of ['priority', 'category']) {
      if (data[key] && data[key] !== t[key]) {
        changes[key] = data[key]
        record(key, 'Changed ' + key + ' from ' + t[key] + ' to ' + data[key], {
          from: t[key],
          to: data[key],
        })
      }
    }
    if (changes.priority) changes.rank = priorities.indexOf(changes.priority)
  } else if (action === 'message') {
    check(access.reply && (!data.internal || access.staff))
    record(data.internal ? 'note' : 'reply', data.internal ? 'Internal note' : 'Public reply', {
      body: data.body,
      internal: data.internal,
    })
  } else {
    const next = data.status
    check(transitions[t.status].includes(next), 'Invalid ticket transition.', 400)
    check(access.allowed.includes(next))
    const reopening = t.status === RESOLVED && next === PROGRESS
    if (reopening || next === RESOLVED || next === WAITING)
      check(data.body, 'Provide a reason, question or resolution summary.', 400)
    changes.status = next
    if (next === RESOLVED) Object.assign(changes, { resolution: data.body, resolvedAt: now })
    if (next === CLOSED) changes.closedAt = now
    if (next === CANCELLED) changes.cancelledAt = now
    if (reopening)
      Object.assign(changes, {
        reopenedAt: now,
        reopenedBy: user._id,
        reopenReason: data.body,
        resolution: null,
        resolvedAt: null,
      })
    const label = reopening
      ? 'Reopened ticket'
      : next === WAITING
        ? 'Requested more information'
        : 'Changed status to ' + next
    record(reopening ? 'reopened' : next, label, { from: t.status, to: next, body: data.body })
  }
  check(events.length, 'No changes to save.', 400)
  // A bounded embedded log keeps each change and its history atomic on standalone MongoDB.
  const limit = action === 'message' ? 900 : 1000
  const result = await Ticket.updateOne(
    {
      _id: t._id,
      version: data.version,
      ['history.' + (limit - events.length)]: { $exists: false },
    },
    { $set: changes, $inc: { version: 1 }, $push: { history: { $each: events } } },
    { runValidators: true },
  )
  if (!result.modifiedCount) {
    if (await Ticket.exists({ _id: t._id, version: data.version }))
      throw new HttpError(409, 'History limit reached. Contact an administrator.')
    throw conflict()
  }
}
