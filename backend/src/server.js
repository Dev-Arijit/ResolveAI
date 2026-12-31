import { app } from './app.js'
import { env } from './config/env.js'
import { connectDatabase, disconnectDatabase } from './config/database.js'

const server = app.listen(env.port, 'localhost', () => {
  console.info(`ResolveAI API listening at http://localhost:${env.port}`)
  void connectDatabase()
})
server.on('error', (error) => {
  console.error('API startup failed', error.code)
  process.exitCode = 1
})

let stopping = false
function shutdown() {
  if (stopping) return
  stopping = true
  console.info('Closing ResolveAI API...')
  setTimeout(() => process.exit(1), 10000).unref()
  server.close(async () => {
    try {
      await disconnectDatabase()
    } catch {
      console.error('Database shutdown failed')
      process.exitCode = 1
    }
  })
}
process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
