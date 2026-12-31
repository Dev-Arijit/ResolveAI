import { z } from 'zod'
import { roles, managedRoles, statuses } from '../../shared/roles.js'

const text = z
  .string()
  .trim()
  .regex(/^[^\p{Cc}]*$/u, 'Remove control characters.')
const email = z
  .string()
  .trim()
  .toLowerCase()
  .max(254)
  .pipe(z.email({ error: 'Enter a valid email address.' }))
const password = z
  .string()
  .min(12, 'Use at least 12 characters.')
  .max(128, 'Use at most 128 characters.')
  .refine((value) => value.trim().length >= 12, 'Use 12 characters excluding surrounding spaces.')
const nameFields = {
  fullName: text.min(2, 'Enter your full name.').max(90),
  department: text.max(80).optional(),
}
export const registration = z.strictObject({ ...nameFields, email, password })
export const adminCreate = registration.extend({ role: z.enum(managedRoles) })
export const login = z.strictObject({ email, password: z.string().min(1).max(128) })
export const profile = z.strictObject({
  ...nameFields,
  avatar: z.enum(['', 'blue', 'teal', 'violet']).optional(),
})
export const passwordChange = z.strictObject({
  currentPassword: z.string().min(1).max(128),
  password,
})
export const accountUpdate = z
  .strictObject({ role: z.enum(managedRoles).optional(), status: z.enum(statuses).optional() })
  .refine((value) => Object.keys(value).length > 0)
export const filters = z.strictObject({
  q: text.max(80).optional(),
  role: z.enum(roles).optional(),
  status: z.enum(statuses).optional(),
  page: z
    .string()
    .regex(/^[1-9]\d{0,5}$/)
    .transform(Number)
    .default(1),
})
export const objectId = z.string().regex(/^[\da-f]{24}$/i)
