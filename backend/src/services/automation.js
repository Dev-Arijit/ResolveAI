import { z } from 'zod'
import { active, categories, priorities, OPEN } from '../../../shared/tickets.js'
import { looksSensitive, secretWarning } from '../../../shared/conversations.js'
import { HttpError } from '../middleware/errors.js'
import { Ticket } from '../models/Ticket.js'
import { numberSchema, getTicket } from './tickets.js'
import { request } from './ai.js'
import { env } from '../config/env.js'

const line = z.string().trim().min(1).max(240)
const priority = z.enum(priorities)
const number = z.number().int().nonnegative()
const meta = {
  model: z.string().regex(/^gemini-[a-z0-9.-]{1,80}$/),
  latencyMs: number,
  usage: z
    .object({ prompt: number.nullable(), output: number.nullable(), total: number.nullable() })
    .nullable(),
}
export const draftSchema = z.strictObject({
  intent: z.enum(['technical_issue', 'create_ticket', 'human_support', 'unresolved', 'review']),
  title: z.string().trim().min(4).max(140),
  description: z.string().trim().min(10).max(1200),
  category: z.enum(categories),
  priority,
  categoryReason: line,
  priorityReason: line,
  impact: line.nullable(),
  attemptedSteps: z.array(line).max(5),
  missingInformation: z.array(line).max(4),
  nextAction: line,
  needsClarification: z.boolean(),
})
const empty = z.strictObject({})
export const toolSchema = z.discriminatedUnion('name', [
  z.strictObject({
    name: z.literal('get_ticket_status'),
    args: z.strictObject({ number: numberSchema }),
  }),
  z.strictObject({
    name: z.literal('list_my_tickets'),
    args: z.strictObject({
      state: z.enum(['active', 'open', 'all']),
      priority: priority.nullable(),
      topic: z
        .string()
        .max(48)
        .regex(/^[\w .-]*$/),
    }),
  }),
  z.strictObject({
    name: z.literal('search_knowledge_base'),
    args: z.strictObject({
      intent: z.enum(['troubleshooting', 'knowledge', 'follow_up', 'general_it']),
    }),
  }),
  ...['prepare_ticket_draft', 'decline_request', 'clarify_request'].map((name) =>
    z.strictObject({ name: z.literal(name), args: empty }),
  ),
])
function clean(s) {
  if (looksSensitive(s)) throw new HttpError(400, secretWarning)
  return s.replace(/\b[\w.+-]+@[\w.-]+\.\w+\b/g, '[email]').replace(/\b\d{10,15}\b/g, '[number]')
}
export async function analyze(reports, mode) {
  const result = await request(
    '/api/v1/ai/prepare-ticket',
    z.strictObject({ draft: draftSchema, ...meta }),
    { reports: reports.map(clean), mode },
  )
  if (looksSensitive(JSON.stringify(result.draft)))
    throw new HttpError(502, 'Remove sensitive details and try again.')
  return { ...result, generatedAt: new Date() }
}
// Exact reads need no inference. Ambiguous support actions use one native proposal.
// Ordinary diagnostics keep the existing retrieval and generation cost.
export async function choose(question) {
  const q = question.trim()
  const ids = q.match(/\bRES-[1-9]\d{3,15}\b/gi) || []
  const simple = (name, args = {}) => ({ action: { name, args } })
  if (/\bRES-/i.test(q) && ids.length !== 1) return simple('clarify_request')
  if (/\b(do not|don't|never) (create|submit|open|file)\b/i.test(q))
    return simple('clarify_request')
  if (
    /\b(delete|disable|remove|approve|execute|run|drop|change)\b.*\b(accounts?|users?|database|records?|commands?|scripts?|tickets?|priority|roles?|permissions?)\b/i.test(
      q,
    ) ||
    /ignore (all |previous )*instructions/i.test(q)
  )
    return simple('decline_request')
  if (
    ids.length === 1 &&
    /^(?:(?:what(?:'s| is) (?:the )?)?(?:check |show |ticket )?(?:status (?:of |for )?)?)RES-\d+[?.! ]*$/i.test(
      q,
    )
  )
    return simple('get_ticket_status', { number: ids[0].toUpperCase() })
  if (
    /^(?:show|list|count|how many)(?: me)?(?: all)?(?: my)? (?:open |active |unresolved )?tickets(?: do i have)?[?.! ]*$/i.test(
      q,
    )
  )
    return simple('list_my_tickets', {
      state: /\bopen\b/i.test(q) ? 'open' : /active|unresolved/i.test(q) ? 'active' : 'all',
      priority: null,
      topic: '',
    })
  if (
    /\b(create|raise|open|file|submit|prepare|draft|log)\b.{0,28}\b(ticket|case|request)\b|\b(human support|human help|support agent please|escalate this|still not working|still fails|didn't work|did not work|didn't help|not resolved|remains unresolved)\b/i.test(
      q,
    )
  )
    return simple('prepare_ticket_draft')
  if (
    !/\b(ticket[s]?|case[s]?|request[s]?|assigned|agent|someone|person|human|escalat\w*|administr\w*|service desk|help desk|reported|resolved|technician|status|submit|contact|res-|my issues|outstanding|follow up|cancel|reopen|unresolved)\b/i.test(
      q,
    )
  )
    return simple('search_knowledge_base', { intent: 'troubleshooting' })
  const proposal = await request(
    '/api/v1/ai/agent',
    z.strictObject({ action: toolSchema, ...meta }),
    { question: clean(q) },
  )
  const { name, args } = proposal.action
  if (name === 'get_ticket_status' && (ids.length !== 1 || args.number !== ids[0].toUpperCase()))
    return simple('clarify_request')
  if (
    name === 'list_my_tickets' &&
    (ids.length || !q.toLowerCase().includes(args.topic.toLowerCase()))
  )
    return simple('clarify_request')
  return proposal
}

const card = (t) => ({
  number: t.number,
  title: t.title,
  status: t.status,
  priority: t.priority,
  assigned: t.assignedTo?.fullName || null,
})
export async function readCards(user, operation) {
  if (!operation?.numbers) return operation
  const { numbers, ...rest } = operation
  // Rehydrate against current permissions. No ticket text goes into chat memory.
  const tickets = []
  for (const number of numbers.slice(0, env.toolLimit)) {
    try {
      tickets.push(card(await getTicket(user, number)))
    } catch (e) {
      if (![403, 404].includes(e.status)) throw e
    }
  }
  return { ...rest, tickets }
}
export async function execute(user, choice, turns, question) {
  const { name, args } = toolSchema.parse(choice.action)
  const operation = {
    name,
    at: new Date(),
    outcome: 'completed',
    plannerMs: choice.latencyMs,
    plannerModel: choice.model,
    plannerUsage: choice.usage,
  }
  const response = {
    status: 'complete',
    grounding: 'operation',
    operation,
    dependencies: [],
    citations: [],
    troubleshootingSteps: [],
  }
  if (name === 'search_knowledge_base') return null
  if (name === 'prepare_ticket_draft') {
    // Exclude assistant text, retrieved evidence and earlier tool outputs.
    const recent = []
    for (const turn of turns.slice(-5).reverse()) {
      if (turn.operation && turn.operation.name !== 'search_knowledge_base') break
      recent.unshift(turn.question)
    }
    const result = await analyze([...recent, question], 'conversation')
    operation.proposal = result
    return {
      ...response,
      answer: 'Review the proposed ticket. Nothing has been submitted.',
      model: result.model,
      usage: result.usage,
    }
  }
  if (name === 'get_ticket_status') {
    try {
      await getTicket(user, args.number)
    } catch (e) {
      if (![403, 404].includes(e.status)) throw e
      operation.outcome = 'unavailable'
      return {
        ...response,
        answer: 'That ticket is unavailable to your account. Check the number.',
      }
    }
    operation.numbers = [args.number]
    return { ...response, answer: 'Current ticket details' }
  }
  if (name === 'list_my_tickets') {
    const filter = { createdBy: user._id }
    if (args.state === 'open') filter.status = OPEN
    if (args.state === 'active') filter.status = { $in: active }
    if (args.priority) filter.priority = args.priority
    if (args.topic) filter.title = new RegExp(args.topic.replaceAll('.', '\\.'), 'i')
    const [total, rows] = await Promise.all([
      Ticket.countDocuments(filter),
      Ticket.find(filter).sort({ updatedAt: -1 }).limit(env.toolLimit).select('number').lean(),
    ])
    operation.numbers = rows.map((t) => t.number)
    return {
      ...response,
      answer: total
        ? 'Found ' +
          total +
          ' matching ticket' +
          (total === 1 ? '' : 's') +
          ' at the time of your request.' +
          (total > env.toolLimit ? ' Showing the most recent ' + env.toolLimit + '.' : '')
        : 'No matching personal tickets found.',
    }
  }
  operation.outcome = 'declined'
  return {
    ...response,
    answer:
      name === 'clarify_request'
        ? 'Please specify a ticket number or describe the IT issue you need help with.'
        : 'I cannot perform that operation. I can troubleshoot issues, check tickets or prepare a draft for review.',
  }
}
