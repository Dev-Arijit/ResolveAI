import mongoose from 'mongoose'
import { randomUUID } from 'node:crypto'
const { Schema } = mongoose
// One atomic turn holds two distinct messages. Their IDs are requestId and _id.
const turn = new Schema({
  requestId: { type: String, required: true },
  question: { type: String, required: true, maxlength: 600 },
  createdAt: Date,
  startedAt: Date,
  completedAt: Date,
  attempt: String,
  status: { type: String, enum: ['pending', 'complete', 'failed'] },
  answer: String,
  troubleshootingSteps: [String],
  followUpQuestion: String,
  suggestEscalation: Boolean,
  grounding: String,
  operation: { type: Schema.Types.Mixed },
  model: String,
  latencyMs: Number,
  usage: { prompt: Number, output: Number, total: Number },
  // All context documents, including uncited passages and inherited dependencies.
  dependencies: [{ _id: false, documentId: String, revision: String }],
  citations: [
    { _id: false, documentId: String, chunkId: String, chunkIndex: Number, pageNumber: Number },
  ],
  feedback: { value: String, reason: String, at: Date },
})
const schema = new Schema(
  {
    owner: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    title: { type: String, default: 'New conversation', maxlength: 80 },
    status: { type: String, default: 'active', enum: ['active', 'full'] },
    lastMessageAt: { type: Date, default: Date.now },
    ticketKey: { type: String, default: randomUUID },
    ticketNumber: String,
    turns: { type: [turn], validate: (items) => items.length <= 60 },
  },
  { timestamps: true },
)
schema.index({ owner: 1, lastMessageAt: -1, _id: -1 })
schema.index({ createdAt: 1 })
schema.index({ 'turns.createdAt': 1 })
export const Conversation = mongoose.model('Conversation', schema)
