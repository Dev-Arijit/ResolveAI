import mongoose from 'mongoose'
import { randomUUID } from 'node:crypto'
const schema = new mongoose.Schema(
  {
    _id: { type: String, default: randomUUID },
    at: { type: Date, index: true },
    feature: String,
    model: String,
    success: Boolean,
    latencyMs: Number,
    tokens: Number,
    grounding: String,
    retrieved: Number,
    error: String,
  },
  { versionKey: false },
)
export const Usage = mongoose.model('Usage', schema)
// Keep only an independent random correlation ID and dates after the receipt expires.
export const ReviewActivity = mongoose.model(
  'ReviewActivity',
  new mongoose.Schema(
    {
      _id: String,
      at: { type: Date, index: true },
      expiresAt: Date,
      outcome: { type: String, enum: ['pending', 'edited', 'approved'] },
    },
    { versionKey: false },
  ),
)
export async function trackReview(review, outcome) {
  if (!review?.activityId) return
  try {
    await ReviewActivity.updateOne(
      { _id: review.activityId },
      { $set: { outcome, at: review.createdAt, expiresAt: review.expiresAt } },
      { upsert: true, maxTimeMS: 1000 },
    )
  } catch {
    /* Telemetry must not prevent review or approval. */
  }
}

// Direct UI actions only. Chat turns already have an idempotent record.
export async function measure(feature, work) {
  const at = new Date()
  const event = { feature, at }
  try {
    const data = await work()
    Object.assign(event, {
      success: true,
      model: data.model,
      tokens: data.usage?.total,
      grounding: data.grounding,
      retrieved: data.sources?.length,
    })
    return data
  } catch (error) {
    Object.assign(event, { success: false, error: String(error.status || 500) })
    throw error
  } finally {
    event.latencyMs = Date.now() - at.getTime()
    if (mongoose.connection.readyState === 1) Usage.create(event).catch(() => {})
  }
}
