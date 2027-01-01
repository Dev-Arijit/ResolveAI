import { z } from 'zod'
import { env } from '../config/env.js'
import { HttpError } from '../middleware/errors.js'

function setting(name, defaultValue, max = defaultValue, min = 1) {
  const n = Number(process.env['DOCUMENT_' + name] ?? defaultValue)
  if (!Number.isInteger(n) || n < min || n > max) throw new Error('Check DOCUMENT_' + name)
  return n
}
export const maxBytes = setting('MAX_FILE_SIZE_MB', 10) * 1024 ** 2
export const timeout = setting('PROCESSING_TIMEOUT_SECONDS', 60, 120)
const size = setting('CHUNK_SIZE', 1000, 2000, 10)
const overlap = setting('CHUNK_OVERLAP', 150, size - 1, 0)
const pages = setting('MAX_PAGES', 100),
  chars = setting('MAX_EXTRACTED_CHARACTERS', 200000),
  count = setting('MAX_CHUNKS', 500)
const natural = z.number().int().nonnegative()
const report = z.object({
  pageCount: natural.min(1).max(pages),
  readablePageCount: natural.min(1).max(pages),
  characterCount: natural.min(1).max(chars),
  chunkCount: natural.min(1).max(count),
  warnings: z.array(z.string().max(600)).max(2),
  chunks: z
    .array(
      z.object({
        chunkIndex: natural,
        chunkId: z.string().max(100),
        pageNumber: natural.min(1),
        start: natural,
        end: natural,
        characterCount: natural.min(1).max(size),
        text: z
          .string()
          .min(1)
          .max(size * 2),
      }),
    )
    .min(1)
    .max(count),
})
const invalid = () =>
  new HttpError(502, 'Invalid processing result. Check matching document settings on both servers.')
export function validateReport(payload, hash) {
  const result = report.safeParse(payload?.data)
  if (!result.success || payload.success !== true) throw invalid()
  const data = result.data
  let total = 0,
    readable = 0,
    previous
  for (const [index, c] of data.chunks.entries()) {
    const same = previous?.pageNumber === c.pageNumber
    const text = Array.from(c.text)
    if (
      c.chunkIndex !== index ||
      c.pageNumber > data.pageCount ||
      c.pageNumber < previous?.pageNumber ||
      c.chunkId !== [hash, c.pageNumber, c.start, c.end].join(':') ||
      !c.text.trim() ||
      c.characterCount !== text.length ||
      c.end - c.start !== text.length ||
      c.start !== (same ? previous.end - overlap : 0) ||
      (same &&
        (c.end <= previous.end ||
          (overlap &&
            text.slice(0, overlap).join('') !==
              Array.from(previous.text).slice(-overlap).join(''))))
    )
      throw invalid()
    if (!same) readable++
    total += text.length - (same ? overlap : 0)
    previous = c
  }
  if (
    total !== data.characterCount ||
    readable !== data.readablePageCount ||
    data.chunkCount !== data.chunks.length
  )
    throw invalid()
  return data
}
async function boundedJson(response) {
  const parts = []
  let bytes = 0
  for await (const part of response.body) {
    bytes += part.length
    if (bytes > 6000000) throw invalid()
    parts.push(part)
  }
  try {
    return JSON.parse(Buffer.concat(parts).toString('utf8'))
  } catch {
    throw invalid()
  }
}
export async function processPdf(buffer, hash) {
  if (
    !/^http:\/\/(127\.0\.0\.1|localhost):\d{1,5}\/?$/.test(env.aiUrl) ||
    !/^[A-Za-z0-9._~-]{32,256}$/.test(env.aiToken || '')
  )
    throw new HttpError(503, 'Check the Python URL and service token.')
  const body = new FormData()
  body.append('file', new Blob([buffer], { type: 'application/pdf' }), 'source.pdf')
  const signal = AbortSignal.timeout((timeout + 5) * 1000)
  try {
    const response = await fetch(new URL('/api/v1/documents/process', env.aiUrl), {
      method: 'POST',
      body,
      signal,
      redirect: 'error',
      headers: { Authorization: 'Bearer ' + env.aiToken },
    })
    const payload = await boundedJson(response)
    if (response.ok) return validateReport(payload, hash)
    if (
      [422, 413].includes(response.status) &&
      payload.error?.code === 'document' &&
      typeof payload.error.message === 'string'
    )
      throw new HttpError(response.status, payload.error.message.slice(0, 180))
    if (response.status === 429)
      throw new HttpError(429, 'Processor busy. Retry with the same PDF shortly.')
    if (response.status === 504) throw new HttpError(504, 'PDF processing timed out.')
    if (response.status === 401 || payload.error?.code === 'token_missing')
      throw new HttpError(502, 'Check the internal service token pairing.')
    throw new HttpError(502, 'Python could not process this PDF. Check the document service.')
  } catch (e) {
    if (e instanceof HttpError) throw e
    if (signal.aborted) throw new HttpError(504, 'PDF processing timed out.')
    throw new HttpError(503, 'Python service unavailable. Start it and retry with the same PDF.')
  }
}
