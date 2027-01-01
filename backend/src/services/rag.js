import { createHash, randomUUID } from 'node:crypto'
import { z } from 'zod'
import { env } from '../config/env.js'
import { generalGuidance } from './ai.js'
import { HttpError } from '../middleware/errors.js'
import { KnowledgeDocument as Doc } from '../models/KnowledgeDocument.js'
import { ADMIN, AGENT, EMPLOYEE } from '../../../shared/roles.js'
import {
  READY,
  PUBLIC,
  INDEXED,
  INDEXING,
  INDEX_FAILED,
  PENDING,
} from '../../../shared/knowledge.js'

const count = z.number().int().nonnegative()
const version = z.string().regex(/^[a-f0-9]{16}$/)
const model = z.string().min(1).max(160)
const info = z.object({
  model,
  version,
  records: count,
  loaded: z.boolean(),
  downloaded: z.boolean(),
  dimensions: z.literal(384),
  threshold: z.number().min(0).max(1),
  topK: count.min(1).max(10),
})
const receipt = z.object({
  records: count.min(1).max(3000),
  model,
  version,
  revision: z.string(),
  ms: count,
})
const hit = z.object({
  doc: z.string().regex(/^[a-f0-9]{24}$/),
  revision: z.string(),
  model,
  version,
  chunk: z.string(),
  page: count,
  position: count,
  distance: z.number().min(-0.00001).max(2.00001),
})
const ids = z.array(z.string().regex(/^S([1-9]|10)$/)).max(10)
const generated = z.object({
  intent: z
    .enum(['troubleshooting', 'knowledge', 'follow_up', 'general_it', 'unsupported'])
    .optional(),
  model: model.optional(),
  contextIds: ids,
  ms: count.nullable(),
  usage: z
    .object({ prompt: count.nullable(), output: count.nullable(), total: count.nullable() })
    .nullable(),
  answer: z
    .object({
      answer: z.string().min(1).max(1000),
      sourceIds: ids.min(1),
      grounding: z.literal('knowledge_base'),
      troubleshootingSteps: z.array(z.string().max(400)).max(5),
      suggestEscalation: z.boolean(),
      followUpQuestion: z.string().max(400).nullable(),
    })
    .nullable(),
})
const invalid = () => new HttpError(502, 'The AI service returned invalid references or data.')
async function call(path, schema, body, method = body ? 'POST' : 'GET') {
  if (
    !/^http:\/\/(127\.0\.0\.1|localhost):\d{1,5}\/?$/.test(env.aiUrl) ||
    !/^[A-Za-z0-9._~-]{32,256}$/.test(env.aiToken || '')
  )
    throw new HttpError(503, 'Check local AI service configuration.')
  const signal = AbortSignal.timeout(
    path === 'index' ? 180000 : path === 'generate' ? 100000 : 60000,
  )
  try {
    const res = await fetch(new URL('/api/v1/rag/' + path, env.aiUrl), {
      method,
      signal,
      redirect: 'error',
      headers: { Authorization: 'Bearer ' + env.aiToken, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    const result = await res.json()
    if (!res.ok) {
      const messages = {
        busy: 'Index busy. Try again shortly.',
        model_missing: 'Download MiniLM and restart the Python service.',
        quota: 'Gemini quota reached.',
        missing_key: 'Configure Gemini to generate answers.',
        long_query: 'Shorten the question.',
        citation: 'Gemini returned an unsupported citation.',
        unauthorized: 'Check internal service token pairing.',
        timeout: 'Generation timed out.',
        credentials: 'Check Gemini credentials.',
        blocked: 'Gemini declined the request.',
        network: 'Gemini could not be reached.',
        invalid_output: 'Gemini returned invalid guidance.',
        empty: 'Gemini returned an empty response.',
        model: 'Gemini model unavailable.',
      }
      throw new HttpError(
        [429, 422, 504].includes(res.status) ? res.status : 503,
        messages[result.error?.code] ||
          'AI service unavailable. Check the model, vector storage and Python service.',
      )
    }
    const data = schema.safeParse(result.data)
    if (!data.success || !result.success) throw invalid()
    return data.data
  } catch (e) {
    if (e instanceof HttpError) throw e
    throw new HttpError(
      signal.aborted ? 504 : 503,
      signal.aborted ? 'AI service timed out.' : 'Could not reach the AI service.',
    )
  }
}
export const removeVectors = (id) =>
  call('documents/' + id, z.object({ removed: z.literal(true) }), undefined, 'DELETE')
export const vectorStatus = () => call('status', info)
export const passage = ({ chunkId, chunkIndex, pageNumber, text }) => ({
  chunkId,
  chunkIndex,
  pageNumber,
  text,
})
export const fingerprint = (chunks) =>
  createHash('sha256')
    .update(JSON.stringify(chunks.map(passage)))
    .digest('hex')
export async function recover() {
  await Doc.updateMany(
    { indexStatus: INDEXING, indexStartedAt: { $lt: new Date(Date.now() - 240000) } },
    { $set: { indexStatus: INDEX_FAILED, indexError: 'Indexing interrupted. Retry indexing.' } },
  )
}
export async function indexDocument(id, force = false) {
  const attempt = randomUUID()
  const doc = await Doc.findOneAndUpdate(
    { _id: id, status: READY, indexStatus: { $ne: INDEXING } },
    {
      $set: {
        indexStatus: INDEXING,
        indexAttempt: attempt,
        indexStartedAt: new Date(),
        indexError: null,
        vectorCount: 0,
      },
    },
    { returnDocument: 'after' },
  )
    .select('+chunks')
    .lean()
  if (!doc) throw new HttpError(409, 'Choose a Ready document that is not currently indexing.')
  const revision = fingerprint(doc.chunks)
  const guard = { _id: id, indexAttempt: attempt, indexStatus: INDEXING, status: READY }
  let update
  try {
    const data = await call('index', receipt, {
      doc: String(id),
      revision,
      force,
      chunks: doc.chunks.map(passage),
    })
    if (data.revision !== revision || data.records < doc.chunks.length) throw invalid()
    const current = await Doc.findOne(guard).select('+chunks').lean()
    if (!current || fingerprint(current.chunks) !== revision)
      throw new HttpError(409, 'Document changed during indexing.')
    update = {
      indexStatus: INDEXED,
      indexVersion: data.version,
      indexRevision: revision,
      embeddingModel: data.model,
      indexedAt: new Date(),
      vectorCount: data.records,
      indexMs: data.ms,
    }
  } catch (e) {
    update = {
      indexStatus: INDEX_FAILED,
      indexError: e instanceof HttpError ? e.message : 'Unable to verify index.',
      vectorCount: 0,
    }
  }
  const saved = await Doc.findOneAndUpdate(
    guard,
    { $set: update },
    { returnDocument: 'after' },
  ).lean()
  if (!saved) {
    if (!(await Doc.exists({ _id: id }))) await removeVectors(id).catch(() => {})
    throw new HttpError(409, 'Index operation expired or document removed.')
  }
  return saved
}
export async function stats(reconcile = false) {
  await recover()
  const store = await vectorStatus()
  await Doc.updateMany(
    {
      status: READY,
      indexStatus: INDEXED,
      $or: [
        { indexVersion: { $ne: store.version } },
        { embeddingModel: { $ne: store.model } },
        ...(store.records === 0 ? [{ vectorCount: { $gt: 0 } }] : []),
      ],
    },
    { $set: { indexStatus: PENDING, vectorCount: 0 } },
  )
  if (reconcile) {
    const manifest = await call('manifest', z.record(z.string(), count))
    for await (const d of Doc.find({ status: READY, indexStatus: INDEXED })
      .select('+chunks')
      .lean()
      .cursor()) {
      if (
        manifest[d._id + ':' + d.indexRevision] !== d.vectorCount ||
        fingerprint(d.chunks) !== d.indexRevision
      ) {
        await Doc.updateOne(
          { _id: d._id, indexStatus: INDEXED, updatedAt: d.updatedAt },
          { $set: { indexStatus: PENDING, vectorCount: 0 } },
        )
      }
    }
  }
  const ready = await Doc.find({ status: READY }).select('indexStatus').lean()
  const n = (status) => ready.filter((d) => d.indexStatus === status).length
  return {
    ...store,
    indexed: n(INDEXED),
    indexing: n(INDEXING),
    failed: n(INDEX_FAILED),
    pending: ready.length - n(INDEXED) - n(INDEXING),
  }
}

export function scopeFor(role) {
  if (![ADMIN, AGENT, EMPLOYEE].includes(role)) throw new HttpError(403, 'Access denied.')
  return {
    status: READY,
    indexStatus: INDEXED,
    ...(role === EMPLOYEE ? { visibility: PUBLIC } : {}),
  }
}
async function hydrate(role, hits, store) {
  const docs = await Doc.find({
    ...scopeFor(role),
    _id: { $in: hits.map((h) => h.doc) },
    indexVersion: store.version,
    embeddingModel: store.model,
  })
    .select('+chunks')
    .lean()
  const sources = []
  for (const h of hits) {
    const d = docs.find((row) => String(row._id) === h.doc)
    if (
      !d ||
      d.indexRevision !== h.revision ||
      h.version !== store.version ||
      h.model !== store.model ||
      fingerprint(d.chunks) !== h.revision
    )
      continue
    const c = d.chunks[h.position]
    if (
      !c ||
      c.chunkId !== h.chunk ||
      c.pageNumber !== h.page ||
      c.chunkIndex !== h.position ||
      1 - h.distance < store.threshold
    )
      continue
    if (sources.some((s) => s.chunkId === c.chunkId)) continue
    sources.push({
      ...passage(c),
      title: d.title,
      documentId: h.doc,
      revision: h.revision,
      ref: 'S' + (sources.length + 1),
      distance: h.distance,
      similarity: 1 - h.distance,
    })
  }
  return sources
}
export async function retrieve(role, question) {
  const allowed = scopeFor(role)
  const rows = await Doc.find(allowed)
    .select('indexVersion embeddingModel indexRevision')
    .limit(501)
    .lean()
  if (!rows.length) return { sources: [], empty: true }
  if (rows.length > 500)
    throw new HttpError(503, 'Library exceeds the current 500 document search limit.')
  const store = await vectorStatus()
  const scope = Object.fromEntries(
    rows
      .filter(
        (d) =>
          d.indexVersion === store.version && d.embeddingModel === store.model && d.indexRevision,
      )
      .map((d) => [String(d._id), d.indexRevision]),
  )
  if (!Object.keys(scope).length) return { sources: [] }
  const hits = (
    await call('search', z.array(hit).max(10), { question, scope, version: store.version })
  )
    .filter((h) => scope[h.doc] === h.revision)
    .slice(0, store.topK)
  return { hits, store, sources: await hydrate(role, hits, store) }
}
export async function ask(role, question, generate = false, dialogue) {
  const start = performance.now()
  const plan = dialogue
    ? await call(
        'rewrite',
        z.object({
          query: z.string().min(3).max(600),
          useHistory: z.boolean(),
          clarify: z.boolean(),
        }),
        { question, history: dialogue.history },
      )
    : { query: question }
  const { hits, store, sources, empty } = plan.clarify
    ? { sources: [] }
    : await retrieve(role, plan.query)
  const output = { sources, retrievalMs: Math.round(performance.now() - start) }
  if (!generate) return output
  const fallback = {
    grounding: 'insufficient_context',
    answer: 'The knowledge base does not provide enough information. Contact the support team.',
    troubleshootingSteps: [],
    suggestEscalation: true,
    followUpQuestion: null,
  }
  // Only simple, self-contained peripheral faults qualify for general advice.
  if (
    dialogue &&
    !sources.length &&
    !empty &&
    !plan.clarify &&
    !plan.useHistory &&
    /^(my |the )?(mouse|keyboard|webcam|monitor|printer|microphone|headphones) (is |are )?(not working|won't connect|isn't working|doesn't work|stopped working)[.!?]?$/i.test(
      question,
    )
  ) {
    await dialogue.check()
    return { ...output, ...(await generalGuidance(question)), citations: [], generated: true }
  }
  if (!sources.length)
    return {
      ...output,
      ...fallback,
      citations: [],
      generated: false,
      answer: plan.clarify
        ? 'Which device or service do you mean? Please describe the issue and the last step you tried.'
        : empty
          ? 'There are no indexed guides available to your account. Please contact IT support.'
          : 'I could not find a relevant passage in the available guides. Try adding the service name or contact IT support.',
    }
  if (dialogue) await dialogue.check()
  const result = await call('generate', generated, {
    question,
    ...(plan.useHistory ? { history: dialogue.history } : {}),
    sources: sources.map((s) => ({ ...passage(s), title: s.title })),
  })
  // A permission or content change during generation invalidates the entire answer.
  const current = await hydrate(role, hits, store)
  if (JSON.stringify(current) !== JSON.stringify(sources))
    throw new HttpError(409, 'Sources changed. Please ask again.')
  const context = sources.filter((s) => result.contextIds.includes(s.ref))
  if (context.length !== result.contextIds.length) throw invalid()
  const { sourceIds = [], ...answer } = result.answer || fallback
  if (sourceIds.some((id) => !context.some((s) => s.ref === id))) throw invalid()
  return {
    ...output,
    ...answer,
    sources: context,
    citations: context.filter((s) => sourceIds.includes(s.ref)),
    generated: result.ms !== null,
    usedHistory: Boolean(plan.useHistory),
    model: result.model,
    intent: result.intent,
    usage: result.usage,
    generationMs: result.ms,
    totalMs: Math.round(performance.now() - start),
  }
}
