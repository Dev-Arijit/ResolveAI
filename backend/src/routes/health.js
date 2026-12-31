import { Router } from 'express'
import { databaseStatus } from '../config/database.js'

export const health = Router()
// Liveness is independent of the optional database.
health.get('/', (_req, res) => {
  res.set('Cache-Control', 'no-store').json({
    success: true,
    data: {
      status: 'online',
      database: databaseStatus(),
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.floor(process.uptime()),
    },
  })
})
