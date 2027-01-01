import { KnowledgeDocument as Doc } from '../models/KnowledgeDocument.js'
import { User } from '../models/User.js'
import { Conversation } from '../models/Conversation.js'
import { scopeFor, ask, fingerprint } from './rag.js'
import { HttpError } from '../middleware/errors.js'
import { choose, execute, readCards } from './automation.js'

export const summary = ({ _id, title, status, lastMessageAt, ticketNumber }) => ({
  _id,
  title,
  status,
  lastMessageAt,
  ticketNumber,
})
export async function owned(filter) {
  const chat = await Conversation.findOne(filter).lean()
  if (!chat) throw new HttpError(404, 'Conversation unavailable.')
  return chat
}
const key = (d) => d.documentId + ':' + d.revision
// Load current metadata in one query. Text is read only for an explicit preview.
async function accessible(role, turns) {
  const refs = turns.flatMap((t) => t.dependencies)
  const docs = refs.length
    ? await Doc.find({ ...scopeFor(role), _id: { $in: refs.map((d) => d.documentId) } })
        .select('title indexRevision')
        .lean()
    : []
  const current = new Map(docs.map((d) => [String(d._id), d]))
  return (t) =>
    t.dependencies.every((d) => current.get(d.documentId)?.indexRevision === d.revision)
      ? current
      : null
}
export async function messages(user, chat, page) {
  const end = Math.max(0, chat.turns.length - (page - 1) * 10)
  const turns = chat.turns.slice(Math.max(0, end - 10), end)
  const allowed = await accessible(user.role, turns)
  return {
    ...summary(chat),
    initialQuestion: chat.turns[0]?.question,
    more: end > 10,
    items: await Promise.all(
      turns.map(async (t) => {
        const base = {
          _id: t._id,
          question: t.question,
          requestId: t.requestId,
          createdAt: t.createdAt,
          status: t.status,
        }
        if (t.status === 'pending' && Date.now() - t.startedAt > 300000)
          return { ...base, status: 'failed', answer: 'The request was interrupted. Please retry.' }
        const docs = allowed(t)
        if (!docs)
          return {
            ...base,
            status: 'restricted',
            answer: 'This answer is unavailable because access to its sources changed.',
          }
        return {
          ...base,
          answer: t.answer,
          operation: await readCards(user, t.operation),
          troubleshootingSteps: t.troubleshootingSteps,
          followUpQuestion: t.followUpQuestion,
          suggestEscalation: t.suggestEscalation,
          grounding: t.grounding,
          feedback: t.feedback,
          completedAt: t.completedAt,
          model: t.model,
          latencyMs: t.latencyMs,
          usage: t.usage,
          citations: t.citations.map((c) => ({
            title: docs.get(c.documentId).title,
            page: c.pageNumber,
          })),
        }
      }),
    ),
  }
}
export async function preview(role, t, i) {
  const c = t?.citations[i]
  if (c && (await accessible(role, [t]))(t)) {
    const doc = await Doc.findOne({
      ...scopeFor(role),
      _id: c.documentId,
      indexRevision: t.dependencies.find((d) => d.documentId === c.documentId).revision,
    })
      .select('+chunks')
      .lean()
    const chunk = doc?.chunks[c.chunkIndex]
    if (chunk?.chunkId === c.chunkId && fingerprint(doc.chunks) === doc.indexRevision)
      return { title: doc.title, page: chunk.pageNumber, text: chunk.text, category: doc.category }
  }
  throw new HttpError(404, 'This source is no longer available.')
}
export async function memory(role, turns) {
  const recent = turns.slice(-4)
  const allowed = await accessible(role, recent)
  let budget = 4800
  const history = [],
    refs = []
  for (const t of recent.reverse()) {
    if (t.status !== 'complete' || !allowed(t) || t.grounding !== 'knowledge_base') break
    const response = [t.answer, ...t.troubleshootingSteps, t.followUpQuestion]
      .filter(Boolean)
      .join(' ')
      .slice(0, 1400)
    budget -= response.length + t.question.length
    if (budget < 0) break
    history.unshift({ question: t.question, response })
    refs.push(...t.dependencies)
  }
  return { history, refs }
}
export async function generate(user, filter, turns, question) {
  const start = Date.now()
  const { history, refs } = await memory(user.role, turns)
  async function check() {
    if (
      !(await User.exists({
        _id: user._id,
        role: user.role,
        status: 'Active',
        sessionVersion: user.sessionVersion,
      })) ||
      !(await Conversation.exists({
        ...filter,
        turns: { $elemMatch: { attempt: filter['turns.attempt'], status: 'pending' } },
      })) ||
      !(await accessible(user.role, [{ dependencies: refs }]))({ dependencies: refs })
    )
      throw new HttpError(409, 'Access changed.')
  }
  const choice = await choose(question)
  await check()
  const action = await execute(user, choice, turns, question)
  if (action) {
    await check()
    return { ...action, latencyMs: Date.now() - start }
  }
  const result = await ask(user.role, question, true, { history, check })
  await check()
  const {
    answer,
    troubleshootingSteps,
    followUpQuestion,
    suggestEscalation,
    grounding,
    model,
    usage,
    citations,
  } = result
  const all = [...(result.usedHistory ? refs : []), ...result.sources]
  const dependencies = [
    ...new Map(
      all.map((d) => [key(d), { documentId: d.documentId, revision: d.revision }]),
    ).values(),
  ]
  if (dependencies.length > 50) throw new HttpError(409, 'Please start a new conversation.')
  return {
    status: 'complete',
    operation: {
      name: 'search_knowledge_base',
      intent: result.intent || (result.usedHistory ? 'follow_up' : choice.action.args.intent),
      at: new Date(),
      outcome: 'completed',
      plannerMs: choice.latencyMs,
      plannerUsage: choice.usage,
      retrieved: result.sources.length,
    },
    answer,
    troubleshootingSteps,
    followUpQuestion,
    suggestEscalation,
    grounding,
    model,
    usage,
    dependencies,
    citations: citations.map(({ documentId, chunkId, chunkIndex, pageNumber }) => ({
      documentId,
      chunkId,
      chunkIndex,
      pageNumber,
    })),
    latencyMs: Date.now() - start,
  }
}
