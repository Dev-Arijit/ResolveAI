import { z } from 'zod'
import { env } from '../config/env.js'
import { HttpError } from '../middleware/errors.js'

const model = z.string().regex(/^gemini-[a-z0-9.-]{1,80}$/)
const count = z.number().int().nonnegative()
const health = z.object({
  online: z.literal(true),
  version: z.string().max(24),
  configured: z.boolean(),
  ready: z.boolean(),
  model,
  lastSuccess: z.iso.datetime().nullable(),
  latencyMs: count.nullable(),
})
const step = z.string().trim().min(1).max(400)
const result = z.object({
  answer: z.string().trim().min(1).max(1000),
  troubleshootingSteps: z.array(step).max(5),
  followUpQuestion: step.nullable(),
  suggestEscalation: z.boolean(),
  grounding: z.literal('general_knowledge'),
  model,
  latencyMs: count,
  usage: z
    .object({ prompt: count.nullable(), output: count.nullable(), total: count.nullable() })
    .nullable(),
})

// Only relay known error categories. Provider bodies may contain sensitive details.
const failures = new Map([
  ['unauthorized', [502, 'AI service authentication failed. Check the server token pairing.']],
  ['token_missing', [503, 'The Python service needs an internal token.']],
  ['missing_key', [503, 'Add the Gemini key to the Python service and restart it.']],
  ['model', [502, 'Check the configured model and project access.']],
  ['credentials', [502, 'Gemini rejected the key or project permissions.']],
  ['limited', [429, 'AI test limit reached. Wait a minute.']],
  ['quota', [429, 'Gemini quota or rate limit reached. Check your project limits.']],
  ['timeout', [504, 'Gemini timed out. Try again later.']],
  ['network', [503, 'Python could not reach Gemini. Check its internet connection.']],
  ['blocked', [422, 'Gemini blocked this test.']],
  ['invalid_output', [502, 'Gemini returned incomplete or invalid guidance.']],
  ['empty', [502, 'Gemini returned no answer.']],
])
export async function request(path, schema, body) {
  if (
    !/^http:\/\/(127\.0\.0\.1|localhost):\d{1,5}\/?$/.test(env.aiUrl) ||
    !/^[A-Za-z0-9._~-]{32,256}$/.test(env.aiToken || '') ||
    !Number.isInteger(env.aiTimeout) ||
    env.aiTimeout < 1 ||
    env.aiTimeout > 100
  )
    throw new HttpError(503, 'Check the local AI service URL, token and timeout.')
  const signal = AbortSignal.timeout(1000 * (body ? env.aiTimeout : 5))
  try {
    const response = await fetch(new URL(path, env.aiUrl), {
      redirect: 'error',
      signal,
      method: body ? 'POST' : 'GET',
      headers: { Authorization: 'Bearer ' + env.aiToken, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    })
    const payload = await response.json()
    if (!response.ok) {
      const [status, message] = failures.get(payload?.error?.code) || [
        502,
        'AI service request failed. Check Python and Gemini availability.',
      ]
      throw new HttpError(status, message)
    }
    const parsed = schema.safeParse(payload?.data)
    if (payload?.success !== true || !parsed.success)
      throw new HttpError(502, 'Unexpected response from the AI service.')
    return parsed.data
  } catch (error) {
    if (error instanceof HttpError) throw error
    if (signal.aborted) throw new HttpError(504, 'AI service timed out.')
    if (error instanceof SyntaxError) throw new HttpError(502, 'Invalid AI service response.')
    throw new HttpError(503, 'Python service is unreachable. Start the AI service and refresh.')
  }
}
export const aiStatus = () => request('/api/v1/status', health)
export const generalGuidance = (message) => request('/api/v1/ai/troubleshoot', result, { message })
export const testConnection = () =>
  request('/api/v1/ai/troubleshoot', result, {
    message:
      'My laptop is connected to Wi-Fi but websites do not load. Give two brief, safe checks.',
  })
