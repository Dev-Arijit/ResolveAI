import express from 'express'
import cors from 'cors'
import helmet from 'helmet'
import morgan from 'morgan'
import { env } from './config/env.js'
import { health } from './routes/health.js'
import { notFound, handleError } from './middleware/errors.js'

export const app = express()
app.disable('x-powered-by')
app.use(helmet())
app.use(cors({ origin: env.origin }))
if (env.development) app.use(morgan('dev'))
app.use(express.json({ limit: '100kb' }))
app.use('/api/health', health)
app.use(notFound, handleError)
