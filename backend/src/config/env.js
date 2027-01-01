import dotenv from 'dotenv'
dotenv.config({ quiet: true })

const port = Number(process.env.PORT || 4000)
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid PORT')

export const env = {
  toolLimit: Number(process.env.AI_AGENT_MAX_TICKETS || 5),
  turnSeconds: Number(process.env.AI_AGENT_TIMEOUT_SECONDS || 180),
  confirmationSeconds: Number(process.env.AI_ACTION_CONFIRMATION_TTL_SECONDS || 300),
  chatRate: Number(process.env.AI_GENERATIONS_PER_MINUTE || 6),
  aiUrl: process.env.AI_SERVICE_URL || 'http://127.0.0.1:8000',
  aiToken: process.env.AI_SERVICE_TOKEN?.trim(),
  aiTimeout: Number(process.env.AI_SERVICE_TIMEOUT_SECONDS || 35),
  secret: process.env.JWT_SECRET?.trim(),
  production: process.env.NODE_ENV === 'production',
  port,
  origin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
  mongoUri: process.env.MONGODB_URI?.trim(),
  development: (process.env.NODE_ENV || 'development') === 'development',
}
if (!Number.isInteger(env.toolLimit) || env.toolLimit < 1 || env.toolLimit > 5)
  throw new Error('Invalid ticket result limit')
if (!Number.isInteger(env.turnSeconds) || env.turnSeconds < 10 || env.turnSeconds > 240)
  throw new Error('Invalid turn deadline')
if (
  !Number.isInteger(env.confirmationSeconds) ||
  env.confirmationSeconds < 15 ||
  env.confirmationSeconds > 900
)
  throw new Error('Invalid confirmation lifetime')
if (!Number.isInteger(env.chatRate) || env.chatRate < 1 || env.chatRate > 60)
  throw new Error('Invalid AI_GENERATIONS_PER_MINUTE')
if (new URL(env.origin).origin !== env.origin || !/^https?:\/\//.test(env.origin))
  throw new Error('CLIENT_ORIGIN must be an exact HTTP or HTTPS origin.')
if (
  env.production &&
  (!env.origin.startsWith('https://') || !env.secret || env.secret.length < 32 || !env.mongoUri)
)
  throw new Error('Production requires HTTPS CLIENT_ORIGIN, MONGODB_URI and a strong JWT_SECRET.')
