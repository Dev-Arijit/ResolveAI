import mongoose from 'mongoose'
import { roles, statuses, EMPLOYEE } from '../../../shared/roles.js'

const schema = new mongoose.Schema(
  {
    fullName: { type: String, required: true, trim: true, maxLength: 90 },
    email: { type: String, required: true, lowercase: true, trim: true, unique: true },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: roles, required: true, default: EMPLOYEE },
    department: { type: String, default: '', maxLength: 80 },
    avatar: { type: String, default: '' },
    status: { type: String, enum: statuses, required: true, default: 'Active' },
    lastLoginAt: { type: Date, default: null },
    sessionVersion: { type: Number, default: 0, required: true },
  },
  { timestamps: true, bufferCommands: false, autoCreate: false, autoIndex: false },
)
// Explicit allowlist also protects responses when a login query selected the hash.
schema.set('toJSON', {
  transform: (doc) => ({
    id: doc.id,
    fullName: doc.fullName,
    email: doc.email,
    role: doc.role,
    department: doc.department,
    avatar: doc.avatar,
    status: doc.status,
    lastLoginAt: doc.lastLoginAt,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  }),
})
export const User = mongoose.model('User', schema)
