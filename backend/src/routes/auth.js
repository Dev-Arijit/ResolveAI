import { Router } from 'express'
import { rateLimit } from 'express-rate-limit'
import { User } from '../models/User.js'
import { login, passwordChange, profile } from '../validation.js'
import { z } from 'zod'
import { createAccount, hashPassword, matches } from '../services/accounts.js'
import { authenticate, writeSession, clearSession, requireService } from '../middleware/session.js'
import { HttpError } from '../middleware/errors.js'

export const auth = Router()
const limit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 15,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { success: false, error: { message: 'Too many attempts. Try again in 15 minutes.' } },
})

auth.post('/register', limit, requireService, async (req, res) => {
  const user = await createAccount(req.body)
  res.status(201).json({ success: true, data: { user } })
})
auth.post('/login', limit, requireService, async (req, res) => {
  const { email, password } = login.parse(req.body)
  const candidate = await User.findOne({ email }).select('+passwordHash')
  const invalid = new HttpError(401, 'Invalid email or password.')
  if (!(await matches(candidate, password))) throw invalid
  const user = await User.findOneAndUpdate(
    activeSession(candidate),
    { $set: { lastLoginAt: new Date() } },
    { returnDocument: 'after' },
  )
  if (!user) throw invalid
  writeSession(res, user)
  res.json({ success: true, data: { user } })
})
// Include the original version in each write to reject concurrent revocation.
function activeSession(user) {
  return { _id: user._id, status: 'Active', sessionVersion: user.sessionVersion }
}
auth.use(authenticate)
auth.get('/me', (req, res) => res.json({ success: true, data: { user: req.user } }))
auth.post('/logout', async (req, res) => {
  z.strictObject({}).parse(req.body)
  await User.updateOne(activeSession(req.user), { $inc: { sessionVersion: 1 } })
  clearSession(res)
  res.json({ success: true, data: null })
})
auth.patch('/profile', async (req, res) => {
  const fields = profile.parse(req.body)
  const user = await User.findOneAndUpdate(
    activeSession(req.user),
    { $set: fields },
    { returnDocument: 'after', runValidators: true },
  )
  if (!user) throw new HttpError(401, 'Session ended.')
  res.json({ success: true, data: { user } })
})
auth.patch('/password', limit, async (req, res) => {
  const { currentPassword, password } = passwordChange.parse(req.body)
  const filter = activeSession(req.user)
  const candidate = await User.findOne(filter).select('+passwordHash')
  if (!(await matches(candidate, currentPassword)))
    throw new HttpError(400, 'Current password is incorrect.')
  if (currentPassword === password) throw new HttpError(400, 'Choose a different new password.')
  const result = await User.updateOne(filter, {
    $set: { passwordHash: await hashPassword(password) },
    $inc: { sessionVersion: 1 },
  })
  if (!result.modifiedCount) throw new HttpError(401, 'Session ended.')
  clearSession(res)
  res.json({ success: true, data: null })
})
