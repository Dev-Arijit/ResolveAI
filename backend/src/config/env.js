import dotenv from 'dotenv'
dotenv.config({ quiet: true })

const port = Number(process.env.PORT || 4000)
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid PORT')

export const env = {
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
if (new URL(env.origin).origin !== env.origin || !/^https?:\/\//.test(env.origin))
  throw new Error('CLIENT_ORIGIN must be an exact HTTP or HTTPS origin.')
if (
  env.production &&
  (!env.origin.startsWith('https://') || !env.secret || env.secret.length < 32 || !env.mongoUri)
)
  throw new Error('Production requires HTTPS CLIENT_ORIGIN, MONGODB_URI and a strong JWT_SECRET.')
