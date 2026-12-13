// Run after npm run build. Only synthetic addresses, local MongoDB and a fake HTTP transport.
import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { setTimeout as wait } from 'node:timers/promises'
import mongoose from 'mongoose'
import { MongoMemoryServer } from 'mongodb-memory-server'
import User from '../models/User'
import { EmailJob } from '../models/EmailJob'
import { sendVerificationEmail } from '../services/emailService'
import { startEmailWorker } from '../services/emailQueue'

async function run() {
  const db = await MongoMemoryServer.create()
  let stop: (() => void) | undefined
  try {
    process.env.RESEND_API_KEY = 'local-test'
    process.env.EMAIL_QUEUE_KEY = randomBytes(32).toString('hex')
    process.env.RESEND_REQUESTS_PER_SECOND = '8'
    const recipients = new Set<string>()
    let requests = 0
    global.fetch = async (_url, options) => {
      requests++
      recipients.add(JSON.parse(String(options?.body)).to)
      await wait(200)
      return Response.json({ id: 'simulated' })
    }
    await mongoose.connect(db.getUri())
    const users = Array.from({ length: 200 }, (_, i) => ({
      email: 'student' + i + '@example.invalid', name: 'Test ' + i,
      password: 'unused', institution: 'Test University', city: 'Ankara', country: 'Turkey',
      role: 'engineer', isVerified: false,
      verifyToken: createHash('sha256').update('test-' + i).digest('hex'),
      verifyTokenExpires: new Date(Date.now() + 3600_000),
    }))
    await User.insertMany(users)
    await Promise.all(users.map((user, i) => sendVerificationEmail(user.email, 'test-' + i, user.name)))
    const start = Date.now()
    stop = await startEmailWorker()
    while (await EmailJob.countDocuments({ state: 'accepted' }) !== users.length) {
      if (Date.now() - start > 60_000) throw new Error('Timed out waiting for 200 accepted emails')
      await wait(100)
    }
    assert.equal(requests, 200)
    assert.equal(recipients.size, 200)
    console.log({ requests, recipients: recipients.size, elapsedMs: Date.now() - start })
  } finally {
    stop?.()
    await mongoose.disconnect()
    await db.stop()
  }
}
run().catch(error => { console.error(error); process.exitCode = 1 })
