import { input, password } from '@inquirer/prompts'
import mongoose from 'mongoose'
import { ZodError } from 'zod'
import { env } from './config/env.js'
import { User } from './models/User.js'
import { ADMIN } from '../../shared/roles.js'
import { createAccount } from './services/accounts.js'

async function bootstrap() {
  if (!env.mongoUri) throw new Error()
  await mongoose.connect(env.mongoUri, { serverSelectionTimeoutMS: 6000 })
  if (await User.exists({ role: ADMIN })) {
    console.info('Administrator already exists. Nothing changed.')
    return
  }
  const fullName = await input({ message: 'Full name' })
  const email = await input({ message: 'Work email' })
  const secret = await password({ message: 'Password (12–128 characters)' })
  if (secret !== (await password({ message: 'Confirm password' }))) {
    console.error('Passwords did not match.')
    process.exitCode = 1
    return
  }
  await createAccount({ fullName, email, password: secret }, ADMIN)
  console.info('Administrator created. Sign in through the web app.')
}
try {
  await bootstrap()
} catch (error) {
  process.exitCode = 1
  if (error.code === 11000) console.error('Email already registered. No account changed.')
  else if (error instanceof ZodError) console.error('Check name, email and password length.')
  else
    console.error(
      'Setup interrupted or unavailable. Check MongoDB and run in an interactive terminal.',
    )
} finally {
  await mongoose.disconnect()
}
