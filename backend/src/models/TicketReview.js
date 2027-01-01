import mongoose from 'mongoose'
import { randomUUID } from 'node:crypto'
// No prompt or ticket text in this short-lived receipt.
const schema = new mongoose.Schema(
  {
    _id: { type: String, default: randomUUID },
    owner: { type: mongoose.Schema.Types.ObjectId, required: true },
    conversationId: mongoose.Schema.Types.ObjectId,
    action: { type: String, enum: ['analysis', 'create_ticket'], required: true },
    state: {
      type: String,
      enum: ['pending', 'executing', 'completed', 'edited'],
      default: 'pending',
    },
    activityId: { type: String, default: randomUUID },
    expiresAt: { type: Date, required: true, index: { expires: 0 } },
    digest: String,
    requestId: String,
    number: String,
    suggestion: { type: mongoose.Schema.Types.Mixed },
  },
  { timestamps: true },
)
export const TicketReview = mongoose.model('TicketReview', schema)
