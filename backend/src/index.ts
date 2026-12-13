import dotenv from 'dotenv'
dotenv.config()

import http from 'http'
import { validTurnstileSecret } from '../utils/verifyTurnstile'
import logger from './logger'
import connectDB from '../config/db'
import app from './app'
import { startEmailWorker } from '../services/emailQueue'
import { startCronJobs } from './cron'
import { initSocket } from './socket'
import { clearMissingDiskAvatars } from '../services/avatarService'

const REQUIRED_ENV = ['JWT_SECRET', 'MONGO_URI'] as const
for (const key of REQUIRED_ENV) {
  if (!process.env[key]) {
    logger.fatal(`Fatal: missing required env var ${key}`)
    process.exit(1)
  }
}

if ((process.env.JWT_SECRET as string).length < 32) {
  logger.fatal('Fatal: JWT_SECRET must be at least 32 characters')
  process.exit(1)
}

if (process.env.NODE_ENV === 'production') {
  if (process.env.JWT_SECRET === 'replace_with_64_char_random_hex_string') {
    logger.fatal('Replace the example JWT_SECRET before deployment')
    process.exit(1)
  }
  if (!validTurnstileSecret(process.env.TURNSTILE_SECRET_KEY)) {
    logger.fatal('Production requires a non-test TURNSTILE_SECRET_KEY')
    process.exit(1)
  }
  if (!process.env.CLIENT_ORIGIN?.trim()) {
    logger.fatal('Production requires CLIENT_ORIGIN')
    process.exit(1)
  }
}

const PORT = process.env.PORT || 5000

const httpServer = http.createServer(app)
initSocket(httpServer)

connectDB().then(async () => {
  await startEmailWorker()
  startCronJobs()
  clearMissingDiskAvatars().catch(err => logger.error({ err }, 'Failed to clear lost profile photos'))
  httpServer.listen(PORT, () => {
    logger.info({ port: PORT }, 'Server running')
  })
}).catch((error: Error) => {
  logger.fatal({ message: error.message }, 'API startup failed')
  process.exit(1)
})
