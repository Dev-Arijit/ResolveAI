import { Router } from 'express'
import { ADMIN, managedRoles } from '../../../shared/roles.js'
import { User } from '../models/User.js'
import { accountUpdate, adminCreate, filters, objectId } from '../validation.js'
import { createAccount } from '../services/accounts.js'
import { authenticate, authorize } from '../middleware/session.js'
import { HttpError } from '../middleware/errors.js'

export const users = Router()
users.use(authenticate, authorize(ADMIN))
users.get('/', async (req, res) => {
  const { role, status, q, page } = filters.parse(req.query)
  const query = {}
  if (role) query.role = role
  if (status) query.status = status
  if (q) {
    const literal = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i')
    query.$or = [{ fullName: literal }, { email: literal }]
  }
  const size = 10
  const [items, total] = await Promise.all([
    User.find(query)
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * size)
      .limit(size),
    User.countDocuments(query),
  ])
  res.json({ success: true, data: { items, total, page, pages: Math.ceil(total / size) } })
})
users.post('/', async (req, res) => {
  const { role, ...fields } = adminCreate.parse(req.body)
  const user = await createAccount(fields, role)
  res.status(201).json({ success: true, data: { user } })
})
users.patch('/:id', async (req, res) => {
  const id = objectId.parse(req.params.id)
  const fields = accountUpdate.parse(req.body)
  // Administrators are immutable through this API, including the caller.
  const user = await User.findOneAndUpdate(
    { _id: id, role: { $in: managedRoles } },
    { $set: fields, $inc: { sessionVersion: 1 } },
    { returnDocument: 'after', runValidators: true },
  )
  if (!user)
    throw new HttpError(403, 'Only existing employee and support agent accounts can be changed.')
  res.json({ success: true, data: { user } })
})
