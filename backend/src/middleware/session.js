import jwt from 'jsonwebtoken'
import { env } from '../config/env.js'
import { databaseStatus } from '../config/database.js'
import { User } from '../models/User.js'
import { HttpError } from './errors.js'

const cookieName = env.production ? '__Host-resolveai' : 'resolveai'
const cookie = { httpOnly: true, secure: env.production, sameSite: 'strict', path: '/' }
const claims = { issuer: 'resolveai', audience: 'resolveai-web' }
const lifetime = 8 * 60 * 60

export function writeSession(res, user) {
  const token = jwt.sign({ version: user.sessionVersion }, env.secret, {
    ...claims,
    subject: user.id,
    algorithm: 'HS256',
    expiresIn: lifetime,
  })
  res.cookie(cookieName, token, { ...cookie, maxAge: lifetime * 1000 })
}
export function clearSession(res) {
  res.clearCookie(cookieName, cookie)
}
export function protectWrites(req, res, next) {
  res.set('Cache-Control', 'no-store')
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    if (req.get('origin') !== env.origin || req.get('x-resolveai') !== '1')
      throw new HttpError(403, 'Request origin or security header rejected.')
    const upload =
      req.method === 'POST' && req.baseUrl === '/api/documents' && req.is('multipart/form-data')
    if (!upload && !req.is('application/json')) throw new HttpError(415, 'Send a JSON request.')
  }
  next()
}
function checkAvailability() {
  if (!env.secret || env.secret.length < 32 || databaseStatus() !== 'connected')
    throw new HttpError(
      503,
      'Accounts are unavailable. Check MongoDB and the server signing secret.',
    )
}
export function requireService(_req, _res, next) {
  checkAvailability()
  next()
}
export async function authenticate(req, res, next) {
  let payload
  try {
    payload = jwt.verify(req.cookies[cookieName], env.secret, { ...claims, algorithms: ['HS256'] })
  } catch {
    throw new HttpError(401, 'Please sign in.')
  }
  checkAvailability()
  const user = await User.findOne({
    _id: payload.sub,
    sessionVersion: payload.version,
    status: 'Active',
  })
  if (!user) {
    clearSession(res)
    throw new HttpError(401, 'Session ended. Please sign in again.')
  }
  req.user = user
  next()
}
export function authorize(...roles) {
  return (req, _res, next) => {
    if (!roles.includes(req.user.role)) throw new HttpError(403, 'Access denied.')
    next()
  }
}
