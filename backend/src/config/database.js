import mongoose from 'mongoose'
import { env } from './env.js'

const states = ['disconnected', 'connected', 'connecting', 'disconnecting']
export function databaseStatus() {
  if (!env.mongoUri) return 'unconfigured'
  return states[mongoose.connection.readyState] || 'disconnected'
}

export async function connectDatabase() {
  if (!env.mongoUri) {
    console.info('MongoDB is unconfigured. Running without persistence.')
    return
  }
  mongoose.connection.on('error', () => console.error('MongoDB connection error.'))
  mongoose.connection.on('connected', () => console.info('MongoDB connected.'))
  mongoose.connection.on('disconnected', () => console.warn('MongoDB disconnected.'))
  try {
    await mongoose.connect(env.mongoUri, { serverSelectionTimeoutMS: 5000 })
  } catch {
    // Driver errors can include credentials or host details.
    console.error('MongoDB unavailable. Check MONGODB_URI and restart to retry.')
  }
}

export function disconnectDatabase() {
  return mongoose.disconnect()
}
