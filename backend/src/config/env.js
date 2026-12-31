import dotenv from 'dotenv'
dotenv.config({ quiet: true })

const port = Number(process.env.PORT || 4000)
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid PORT')

export const env = {
  port,
  origin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
  mongoUri: process.env.MONGODB_URI?.trim(),
  development: (process.env.NODE_ENV || 'development') === 'development',
}
