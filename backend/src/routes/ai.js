import { Router } from 'express'
import { measure } from '../models/Usage.js'
import { rateLimit } from 'express-rate-limit'
import { z } from 'zod'
import { ADMIN } from '../../../shared/roles.js'
import { authenticate, authorize } from '../middleware/session.js'
import { aiStatus, testConnection } from '../services/ai.js'

export const ai = Router()
ai.use(authenticate, authorize(ADMIN))
ai.get('/status', async (_req, res) => res.json({ success: true, data: await aiStatus() }))
const limit = rateLimit({
  windowMs: 60000,
  limit: 3,
  keyGenerator: (req) => req.user.id,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { success: false, error: { message: 'Three tests per minute allowed. Please wait.' } },
})
ai.post('/test', limit, async (req, res) => {
  z.strictObject({}).parse(req.body)
  res.json({ success: true, data: await measure('Connection test', testConnection) })
})
