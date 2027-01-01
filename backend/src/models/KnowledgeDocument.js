import mongoose from 'mongoose'
import {
  indexStates,
  PENDING,
  categories,
  visibilities,
  statuses,
  STAFF,
  PROCESSING,
} from '../../../shared/knowledge.js'
const chunk = new mongoose.Schema(
  {
    chunkId: String,
    chunkIndex: Number,
    pageNumber: Number,
    text: String,
    start: Number,
    end: Number,
    characterCount: Number,
  },
  { _id: false },
)
const schema = new mongoose.Schema(
  {
    title: { type: String, required: true, index: true, maxlength: 150 },
    description: { type: String, maxlength: 1000 },
    category: { type: String, enum: categories, index: true, required: true },
    visibility: { type: String, enum: visibilities, index: true, default: STAFF },
    filename: String,
    fileSize: Number,
    fileType: String,
    fileHash: { type: String, unique: true, required: true, select: false },
    uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    status: { type: String, enum: statuses, default: PROCESSING, index: true },
    indexStatus: { type: String, enum: indexStates, default: PENDING, index: true },
    indexVersion: String,
    indexRevision: String,
    embeddingModel: String,
    indexedAt: Date,
    indexError: String,
    indexAttempt: { type: String, select: false },
    indexStartedAt: Date,
    vectorCount: { type: Number, default: 0 },
    indexMs: Number,
    processingError: String,
    completedAt: Date,
    warnings: [String],
    pageCount: Number,
    readablePageCount: Number,
    characterCount: Number,
    chunkCount: Number,
    chunks: { type: [chunk], select: false, validate: (value) => value.length <= 500 },
  },
  { timestamps: true },
)
schema.index({ createdAt: -1, _id: -1 })
export const KnowledgeDocument = mongoose.model('KnowledgeDocument', schema)
