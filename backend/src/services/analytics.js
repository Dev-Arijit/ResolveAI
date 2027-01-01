import mongoose from 'mongoose'
import { z } from 'zod'
import { Ticket } from '../models/Ticket.js'
import { User } from '../models/User.js'
import { Usage, ReviewActivity } from '../models/Usage.js'
import { Conversation } from '../models/Conversation.js'
import { KnowledgeDocument } from '../models/KnowledgeDocument.js'

import { vectorStatus } from './rag.js'
import { objectId } from '../validation.js'
import { ADMIN, AGENT } from '../../../shared/roles.js'
import {
  categories,
  priorities,
  states,
  active,
  RESOLVED,
  CLOSED,
  CANCELLED,
  OPEN,
} from '../../../shared/tickets.js'
import { READY, FAILED, STAFF, PUBLIC, INDEXED, INDEX_FAILED } from '../../../shared/knowledge.js'

const range = z.strictObject({
  range: z.enum(['7', '30', '90', 'all', 'custom']).default('30'),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  download: z.literal('json').optional(),
})
export function filters(input, support = false, now = new Date()) {
  const { download, ...f } = (
    support
      ? range.extend({
          agent: objectId.optional(),
          status: z.enum(states).optional(),
          category: z.enum(categories).optional(),
          priority: z.enum(priorities).optional(),
        })
      : range
  )
    .refine(
      (x) =>
        x.range === 'custom'
          ? x.from && x.to && x.from <= x.to && x.to < '9999-12-31'
          : !x.from && !x.to,
      'Select a valid UTC date range.',
    )
    .parse(input)
  const day = 86400000
  const end = f.to ? Date.parse(f.to) + day : Math.floor(+now / day) * day + day
  const start = f.from ? Date.parse(f.from) : end - Number(f.range) * day
  const span = f.range === 'all' ? {} : { $gte: new Date(start), $lt: new Date(end) }
  return {
    download,
    filters: {
      ...f,
      from: span.$gte?.toISOString().slice(0, 10),
      to: span.$lt ? new Date(end - day).toISOString().slice(0, 10) : undefined,
    },
    span,
    unit: f.range === 'all' || end - start > 100 * day ? '%Y-%m' : '%Y-%m-%d',
  }
}
const eq = (a, b) => ({ $eq: [a, b] })
const count = (expr) => ({ $sum: { $cond: [expr, 1, 0] } })
const group = (fields) => ({ $group: { _id: null, ...fields } })
const by = (field) => [
  { $group: { _id: field, count: { $sum: 1 } } },
  { $sort: { count: -1, _id: 1 } },
]
const run = (model, pipeline) =>
  model.aggregate(pipeline).option({ maxTimeMS: 12000, allowDiskUse: true })
const match = (span, field = 'createdAt') => (span.$gte ? { [field]: span } : {})
const percent = (a, b) => (b ? (100 * a) / b : null)
// Exact median using the middle one or two ordered observations. No client-side raw samples.
export function timing(field) {
  return [
    { $match: { [field]: { $gte: 0 } } },
    { $project: { value: '$' + field } },
    {
      $setWindowFields: {
        sortBy: { value: 1 },
        output: {
          rank: { $documentNumber: {} },
          n: { $count: {}, window: { documents: ['unbounded', 'unbounded'] } },
        },
      },
    },
    group({
      n: { $sum: 1 },
      mean: { $avg: '$value' },
      median: {
        $avg: {
          $cond: [
            {
              $lte: [
                { $abs: { $subtract: [{ $multiply: [2, '$rank'] }, { $add: ['$n', 1] }] } },
                1,
              ],
            },
            '$value',
            null,
          ],
        },
      },
      p95: {
        $max: {
          $cond: [
            { $and: [{ $gte: ['$n', 20] }, eq('$rank', { $ceil: { $multiply: ['$n', 0.95] } })] },
            '$value',
            null,
          ],
        },
      },
    }),
  ]
}
const done = { $in: ['$status', [RESOLVED, CLOSED]] }
const working = { $in: ['$status', active] }
const event = (cond, last = false) => ({
  $arrayElemAt: [{ $filter: { input: '$history', as: 'h', cond } }, last ? -1 : 0],
})
export async function support({ span, unit, filters: f }) {
  const query = match(span)
  for (const k of ['category', 'priority', 'status']) if (f[k]) query[k] = f[k]
  if (f.agent) query.assignedTo = new mongoose.Types.ObjectId(f.agent)
  const date = (field, measured = false) => [
    { $match: { [field]: { $type: 'date' } } },
    {
      $group: {
        _id: { $dateToString: { format: unit, date: '$' + field, timezone: 'UTC' } },
        count: { $sum: 1 },
        ...(measured ? { hours: { $avg: { $divide: ['$elapsed', 3600000] } } } : {}),
      },
    },
    { $sort: { _id: 1 } },
    { $limit: 500 },
  ]
  const perAgent = (field, duration) => [
    { $match: { [field]: { $ne: null }, ...(duration ? { [duration]: { $gte: 0 } } : {}) } },
    {
      $group: {
        _id: '$' + field,
        count: { $sum: 1 },
        ...(duration ? { ms: { $avg: '$' + duration } } : {}),
      },
    },
    { $limit: 501 },
  ]
  const [data] = await run(Ticket, [
    { $match: query },
    {
      $project: {
        createdAt: 1,
        priority: 1,
        category: 1,
        status: 1,
        assignedTo: 1,
        cancelledAt: 1,
        reopenedAt: 1,
        automation: 1,
        resolvedAt: { $cond: [done, '$resolvedAt', null] },
        first: event({
          $and: [
            eq('$$h.type', 'reply'),
            { $ne: ['$$h.internal', true] },
            { $in: ['$$h.role', [AGENT, ADMIN]] },
            { $ne: ['$$h.actor', '$createdBy'] },
          ],
        }),
        resolver: event(eq('$$h.type', RESOLVED), true),
      },
    },
    {
      $set: {
        elapsed: { $subtract: ['$resolvedAt', '$createdAt'] },
        reply: { $subtract: ['$first.at', '$createdAt'] },
      },
    },
    {
      $facet: {
        totals: [
          group({
            created: { $sum: 1 },
            open: count(eq('$status', OPEN)),
            active: count(working),
            resolved: count(eq('$status', RESOLVED)),
            closed: count(eq('$status', CLOSED)),
            cancelled: count(eq('$status', CANCELLED)),
            unassigned: count({ $and: [working, eq('$assignedTo', null)] }),
            reopened: count({ $gt: ['$reopenedAt', null] }),
          }),
        ],
        status: by('$status'),
        category: by('$category'),
        priority: by('$priority'),
        created: date('createdAt'),
        resolved: date('resolvedAt', true),
        cancelled: date('cancelledAt'),
        resolution: timing('elapsed'),
        response: timing('reply'),
        workload: [{ $match: { status: { $in: active } } }, ...perAgent('assignedTo')],
        solved: perAgent('resolver.actor', 'elapsed'),
        responded: perAgent('first.actor', 'reply'),
        automation: [
          { $match: { 'automation.reviewId': { $exists: true } } },
          group({
            confirmed: { $sum: 1 },
            escalated: count({ $gt: ['$automation.conversationId', null] }),
          }),
        ],
        assisted: [
          { $match: { 'automation.suggestedCategory': { $type: 'string' } } },
          group({
            total: { $sum: 1 },
            category: count(eq('$automation.suggestedCategory', '$automation.finalCategory')),
            priority: count(eq('$automation.suggestedPriority', '$automation.finalPriority')),
          }),
        ],
      },
    },
  ])
  const agents = await User.find({ role: AGENT })
    .select('fullName status')
    .sort({ fullName: 1 })
    .limit(501)
    .lean()
  const find = (key, id) => data[key].find((r) => String(r._id) === String(id))
  const totals = data.totals[0] || {
    created: 0,
    open: 0,
    active: 0,
    resolved: 0,
    closed: 0,
    cancelled: 0,
    unassigned: 0,
    reopened: 0,
  }
  totals.rate = percent(totals.resolved + totals.closed, totals.created - totals.cancelled)
  const charts = {}
  for (const name of ['created', 'resolved', 'cancelled'])
    for (const row of data[name]) {
      const bucket = (charts[row._id] ??= { date: row._id, created: 0, resolved: 0, cancelled: 0 })
      bucket[name] = row.count
      if (row.hours != null) bucket.hours = row.hours
    }
  return {
    totals,
    status: data.status,
    category: data.category,
    priority: data.priority,
    trend: Object.values(charts).sort((a, b) => a.date.localeCompare(b.date)),
    resolution: data.resolution[0],
    response: data.response[0],
    automation: data.automation[0] || { confirmed: 0, escalated: 0 },
    assisted: data.assisted[0] || { total: 0, category: 0, priority: 0 },
    agents: agents.slice(0, 500).map((a) => ({
      id: a._id,
      name: a.fullName,
      status: a.status,
      active: find('workload', a._id)?.count || 0,
      solved: find('solved', a._id),
      responded: find('responded', a._id),
    })),
    limited: agents.length > 500,
  }
}

export async function ai({ span }) {
  const [data] = await run(Conversation, [
    { $match: match(span, 'turns.createdAt') },
    { $unwind: '$turns' },
    {
      $match: {
        ...match(span, 'turns.createdAt'),
        'turns.status': { $in: ['failed', 'complete'] },
      },
    },
    {
      $project: {
        _id: 0,
        at: '$turns.createdAt',
        success: eq('$turns.status', 'complete'),
        latencyMs: '$turns.latencyMs',
        grounding: '$turns.grounding',
        feedback: '$turns.feedback.value',
        tool: '$turns.operation.outcome',
        feature: { $ifNull: ['$turns.operation.name', 'Chat'] },
        planner: '$turns.operation.plannerMs',
        tokens: '$turns.usage.total',
        plannerTokens: '$turns.operation.plannerUsage.total',
        chat: { $literal: true },
      },
    },
    { $unionWith: { coll: Usage.collection.name, pipeline: [{ $match: match(span, 'at') }] } },
    {
      $facet: {
        timing: timing('latencyMs'),
        features: by('$feature'),
        grounding: [
          {
            $match: {
              grounding: { $in: ['general_knowledge', 'knowledge_base', 'insufficient_context'] },
            },
          },
          ...by('$grounding'),
        ],
        totals: [
          group({
            requests: { $sum: 1 },
            drafts: count({ $and: [eq('$feature', 'prepare_ticket_draft'), '$success'] }),
            successful: count('$success'),
            rated: count({ $in: ['$feedback', ['helpful', 'unhelpful']] }),
            helpful: count(eq('$feedback', 'helpful')),
            chat: count({ $and: ['$chat', '$success'] }),
            planners: count({ $isNumber: '$planner' }),
            tools: count(eq('$tool', 'completed')),
            denied: count(eq('$tool', 'unavailable')),
            declined: count(eq('$tool', 'declined')),
            failed: count(eq('$tool', 'failed')),
            tokens: {
              $sum: { $add: [{ $ifNull: ['$tokens', 0] }, { $ifNull: ['$plannerTokens', 0] }] },
            },
            measured: count({ $or: [{ $isNumber: '$tokens' }, { $isNumber: '$plannerTokens' }] }),
          }),
        ],
      },
    },
  ])
  const t = data.totals[0] || {
    requests: 0,
    drafts: 0,
    successful: 0,
    chat: 0,
    rated: 0,
    helpful: 0,
    planners: 0,
    tools: 0,
    denied: 0,
    declined: 0,
    failed: 0,
  }
  const [conversations, tracking, expired, edited] = await Promise.all([
    Conversation.countDocuments(match(span)),
    Usage.findOne().sort({ at: 1 }).select('at').lean(),
    ReviewActivity.countDocuments({
      outcome: 'pending',
      expiresAt: { $lte: new Date() },
      ...match(span, 'at'),
    }),
    ReviewActivity.countDocuments({ outcome: 'edited', ...match(span, 'at') }),
  ])
  return {
    ...t,
    expired,
    edited,
    conversations,
    tracking: tracking?.at,
    tokens: t.measured ? t.tokens : null,
    features: data.features,
    grounding: data.grounding,
    timing: data.timing[0],
    successRate: percent(t.successful, t.requests),
    feedbackRate: percent(t.rated, t.chat),
    helpfulRate: percent(t.helpful, t.rated),
  }
}

export async function knowledge({ span }) {
  const [stats] = await run(KnowledgeDocument, [
    { $match: match(span) },
    {
      $facet: {
        category: by('$category'),
        totals: [
          group({
            documents: { $sum: 1 },
            ready: count(eq('$status', READY)),
            failed: count(eq('$status', FAILED)),
            indexed: count(eq('$indexStatus', INDEXED)),
            pending: count({
              $and: [
                eq('$status', READY),
                { $not: [{ $in: ['$indexStatus', [INDEXED, INDEX_FAILED]] }] },
              ],
            }),
            indexFailures: count(eq('$indexStatus', INDEX_FAILED)),
            employee: count(eq('$visibility', PUBLIC)),
            staff: count(eq('$visibility', STAFF)),
            chunks: { $sum: '$chunkCount' },
            vectors: { $sum: '$vectorCount' },
          }),
        ],
      },
    },
  ])
  const store = await vectorStatus().catch(() => null)
  return {
    category: stats.category,
    ...(stats.totals[0] || {
      documents: 0,
      ready: 0,
      failed: 0,
      indexed: 0,
      pending: 0,
      indexFailures: 0,
      employee: 0,
      staff: 0,
      chunks: 0,
      vectors: 0,
    }),
    records: store?.records ?? null,
  }
}
