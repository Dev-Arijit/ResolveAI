import mongoose from 'mongoose'
import { categories, priorities, states, OPEN, limits } from '../../../shared/tickets.js'
const { Schema } = mongoose
const person = { type: Schema.Types.ObjectId, ref: 'User' }
const entry = new Schema(
  {
    actor: { ...person, required: true },
    name: String,
    role: String,
    at: Date,
    type: String,
    from: String,
    to: String,
    description: String,
    body: { type: String, maxLength: limits.message },
    internal: Boolean,
  },
  { _id: false },
)
const schema = new Schema(
  {
    number: { type: String, unique: true, required: true },
    requestId: String,
    automation: {
      type: new Schema(
        {
          conversationId: Schema.Types.ObjectId,
          reviewId: String,
          model: String,
          generatedAt: Date,
          suggestedCategory: String,
          suggestedPriority: String,
          accepted: Boolean,
          finalCategory: String,
          finalPriority: String,
        },
        { _id: false },
      ),
      select: false,
    },
    title: { type: String, required: true, maxLength: limits.title },
    description: { type: String, required: true, maxLength: limits.description },
    category: { type: String, required: true, enum: categories },
    priority: { type: String, required: true, enum: priorities },
    rank: Number,
    status: { type: String, enum: states, default: OPEN },
    createdBy: { ...person, required: true },
    assignedTo: { ...person, default: null },
    assignedAt: Date,
    resolution: String,
    resolvedAt: Date,
    closedAt: Date,
    cancelledAt: Date,
    reopenedAt: Date,
    reopenedBy: person,
    reopenReason: String,
    source: { type: String, enum: ['manual', 'assistant'], default: 'manual' },
    version: { type: Number, default: 0 },
    history: [entry],
  },
  { timestamps: true, autoCreate: false, autoIndex: false, versionKey: false },
)
schema.index({ createdBy: 1, requestId: 1 }, { unique: true })
schema.index({ createdBy: 1, updatedAt: -1 })
schema.index({ assignedTo: 1, status: 1, updatedAt: -1 })
schema.index({ status: 1, priority: 1, createdAt: -1 })
schema.index({ rank: -1, updatedAt: -1 })
schema.index({ createdAt: -1 })
schema.index({ updatedAt: -1 })
export const Ticket = mongoose.model('Ticket', schema)
const Counter = mongoose.model(
  'TicketCounter',
  new Schema({ _id: String, value: Number }, { autoCreate: false }),
)
let indexes
export async function nextNumber() {
  indexes ??= Ticket.createIndexes().catch((err) => {
    indexes = null
    throw err
  })
  await indexes
  const counter = await Counter.findOneAndUpdate(
    { _id: 'tickets' },
    { $inc: { value: 1 } },
    { upsert: true, returnDocument: 'after' },
  )
  return 'RES-' + (1000 + counter.value)
}
