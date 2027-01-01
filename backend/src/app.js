import express from 'express'
import cookieParser from 'cookie-parser'
import { protectWrites } from './middleware/session.js'
import { auth } from './routes/auth.js'
import { users } from './routes/users.js'
import { tickets } from './routes/tickets.js'
import { documents } from './routes/documents.js'
import { rag } from './routes/rag.js'
import { analytics } from './routes/analytics.js'
import { automation } from './routes/automation.js'
import { conversations } from './routes/conversations.js'
import { ai } from './routes/ai.js'
import cors from 'cors'
import helmet from 'helmet'
import morgan from 'morgan'
import { env } from './config/env.js'
import { health } from './routes/health.js'
import { notFound, handleError } from './middleware/errors.js'

export const app = express()
app.disable('x-powered-by')
app.use(helmet())
app.use(
  cors({ origin: env.origin, credentials: true, allowedHeaders: ['Content-Type', 'X-ResolveAI'] }),
)
if (env.development) app.use(morgan(':method :status :response-time ms'))
app.use(express.json({ limit: '100kb' }))
app.use('/api/health', health)
app.use(
  [
    '/api/auth',
    '/api/users',
    '/api/tickets',
    '/api/ai',
    '/api/documents',
    '/api/rag',
    '/api/automation',
    '/api/analytics',
    '/api/conversations',
  ],
  cookieParser(),
  protectWrites,
)
app.use('/api/rag', rag)
app.use('/api/analytics', analytics)
app.use('/api/automation', automation)
app.use('/api/conversations', conversations)
app.use('/api/documents', documents)
app.use('/api/ai', ai)
app.use('/api/tickets', tickets)
app.use('/api/auth', auth)
app.use('/api/users', users)
app.use(notFound, handleError)
