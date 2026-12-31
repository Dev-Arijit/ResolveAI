import { hash, verify, Algorithm } from '@node-rs/argon2'
import { randomBytes } from 'node:crypto'
import { User } from '../models/User.js'
import { registration } from '../validation.js'
import { EMPLOYEE } from '../../../shared/roles.js'

export function hashPassword(password) {
  return hash(password, {
    algorithm: Algorithm.Argon2id,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
  })
}
// Spend roughly the same verification time for an unknown address.
const fallback = hashPassword(randomBytes(32).toString('hex'))
export async function matches(user, password) {
  const valid = await verify(user?.passwordHash || (await fallback), password)
  return valid && user?.status === 'Active'
}

let indexes
export async function createAccount(input, role = EMPLOYEE) {
  const { password, ...fields } = registration.parse(input)
  // Wait for MongoDB's unique email index before accepting the first insert.
  indexes ??= User.createIndexes().catch((error) => {
    indexes = undefined
    throw error
  })
  await indexes
  return User.create({ ...fields, role, passwordHash: await hashPassword(password) })
}
