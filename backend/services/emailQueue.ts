import { createCipheriv, createDecipheriv, createHmac, createHash, randomBytes } from 'node:crypto'
import { EmailJob, EmailGate, priorities, type EmailKind } from '../models/EmailJob'
import User from '../models/User'
import logger from '../src/logger'

const HOUR = 3600_000
const MAX_ATTEMPTS = 6
const LEASE_MS = 60_000
const GATE = 'resend'
type Mail = { from: string; to: string; subject: string; html: string }

function encryptionKey() {
  const hex = process.env.EMAIL_QUEUE_KEY?.trim() ?? ''
  if (!/^[0-9a-f]{64}$/i.test(hex)) throw new Error('EMAIL_QUEUE_KEY must contain 64 hex characters')
  return Buffer.from(hex, 'hex')
}

export function emailInterval() {
  const rate = Number(process.env.RESEND_REQUESTS_PER_SECOND ?? '8')
  if (!Number.isInteger(rate) || rate < 1 || rate > 10) {
    throw new Error('RESEND_REQUESTS_PER_SECOND must be an integer from 1 to 10')
  }
  return Math.ceil(1000 / rate)
}

function seal(id: string, mail: Mail, eventId: string) {
  const nonce = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(), nonce)
  cipher.setAAD(Buffer.from(id))
  const encrypted = Buffer.concat([cipher.update(JSON.stringify({ mail, eventId })), cipher.final()])
  return Buffer.concat([nonce, cipher.getAuthTag(), encrypted]).toString('base64')
}

function open(id: string, payload: string) {
  const bytes = Buffer.from(payload, 'base64')
  const cipher = createDecipheriv('aes-256-gcm', encryptionKey(), bytes.subarray(0, 12))
  cipher.setAAD(Buffer.from(id))
  cipher.setAuthTag(bytes.subarray(12, 28))
  const content = Buffer.concat([cipher.update(bytes.subarray(28)), cipher.final()])
  return JSON.parse(content.toString('utf8')) as { mail: Mail; eventId: string }
}

// A newer reset, account removal or preference change can invalidate a queued email.
async function stillRelevant(kind: string, to: string, eventId: string) {
  if (kind === 'deletion') return true
  if (kind === 'digest') {
    return User.exists({ email: to, isSuspended: false, 'notifPrefs.weeklyDigest': true })
  }
  const hash = createHash('sha256').update(eventId).digest('hex')
  const valid = { $gt: new Date() }
  if (kind === 'reset') return User.exists({ email: to, resetToken: hash, resetTokenExpires: valid })
  return User.exists({ email: to, isVerified: false, $or: [
    { verifyToken: hash, verifyTokenExpires: valid },
    { previousVerifyTokens: { $elemMatch: { hash, expires: valid } } },
  ] })
}

let wake: (() => void) | undefined

export async function enqueueEmail(kind: EmailKind, mail: Mail, eventId: string) {
  const id = createHmac('sha256', encryptionKey()).update(JSON.stringify([kind, mail.to, eventId])).digest('hex')
  const now = new Date()
  const expiresAt = new Date(now.getTime() + (kind === 'reset' ? HOUR : 24 * HOUR))
  // Retries of the same logical event must keep the original body and provider key.
  await EmailJob.updateOne({ _id: id }, { $setOnInsert: {
    kind, priority: priorities[kind], payload: seal(id, mail, eventId), availableAt: now,
    expiresAt, purgeAt: expiresAt,
  } }, { upsert: true })
  wake?.()
}

type Failure = { reason: string; retry: boolean; pauseMs?: number }

async function submit(id: string, body: string): Promise<Failure | null> {
  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      signal: AbortSignal.timeout(10_000),
      headers: {
        Authorization: 'Bearer ' + process.env.RESEND_API_KEY,
        'Content-Type': 'application/json',
        'Idempotency-Key': 'healthai/' + id,
      },
      body,
    })
    const data = await response.json().catch(() => null) as { name?: string } | null
    if (response.ok) return null
    const status = response.status
    const reason = 'http_' + status
    if (status === 429) {
      const now = new Date()
      const midnight = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1)
      const daily = data?.name === 'daily_quota_exceeded'
      const monthly = data?.name === 'monthly_quota_exceeded'
      const retryAfter = Number(response.headers.get('retry-after'))
      const minimum = daily ? midnight - now.getTime() : monthly ? HOUR : 1000
      return {
        reason: daily ? 'daily_quota' : monthly ? 'monthly_quota' : reason,
        retry: true, pauseMs: Math.max(minimum, Number.isFinite(retryAfter) ? retryAfter * 1000 : 0),
      }
    }
    return { reason, retry: status >= 500 || status === 408 ||
      (status === 409 && data?.name === 'concurrent_idempotent_requests') }
  } catch {
    return { reason: 'network', retry: true }
  }
}

export async function prepareEmailQueue() {
  encryptionKey()
  emailInterval()
  await EmailJob.init()
  await EmailGate.updateOne({ _id: GATE }, { $setOnInsert: { nextAt: new Date(0) } }, { upsert: true })
}

// Return the next useful polling delay. No network operation holds a MongoDB transaction.
export async function processEmail(): Promise<number> {
  if (!process.env.RESEND_API_KEY) throw new Error('Missing RESEND_API_KEY')
  const interval = emailInterval()
  const now = new Date()
  const eligible = { state: 'pending' as const, availableAt: { $lte: now }, expiresAt: { $gt: now } }
  if (!await EmailJob.exists(eligible)) {
    const next = await EmailJob.findOne({ state: 'pending', expiresAt: { $gt: now } })
      .sort({ availableAt: 1 }).select('availableAt').lean()
    return next ? Math.max(interval, next.availableAt.getTime() - Date.now()) : 10_000
  }
  const slot = await EmailGate.findOneAndUpdate({ _id: GATE, nextAt: { $lte: now } },
    { $set: { nextAt: new Date(now.getTime() + interval) } })
  if (!slot) {
    const gate = await EmailGate.findById(GATE).lean()
    return Math.max(interval, (gate?.nextAt.getTime() ?? 0) - Date.now())
  }
  const job = await EmailJob.findOneAndUpdate(eligible, {
    $set: { availableAt: new Date(Date.now() + LEASE_MS) }, $inc: { attempts: 1 },
  }, { sort: { priority: -1, availableAt: 1, _id: 1 }, returnDocument: 'after' }).lean()
  if (!job) return interval

  // An old worker must never overwrite the result of a newer lease.
  const claim = { _id: job._id, state: 'pending' as const, attempts: job.attempts }
  const finish = async (state: 'failed' | 'accepted' | 'obsolete', lastError?: string) => {
    await EmailJob.updateOne(claim, {
      $set: { state, lastError, purgeAt: new Date(Date.now() + 7 * 24 * HOUR) },
      $unset: { payload: 1, ...(lastError ? {} : { lastError: 1 }) },
    })
    if (lastError) logger.error({ kind: job.kind, reason: lastError }, 'Email delivery stopped')
  }

  let event: ReturnType<typeof open>
  try {
    event = open(job._id, job.payload ?? '')
  } catch {
    // Preserve ciphertext until expiry so an operator can restore the correct key.
    logger.error({ kind: job.kind }, 'Cannot decrypt email, check EMAIL_QUEUE_KEY')
    await EmailJob.updateOne(claim, { $set: { lastError: 'decryption' }, $inc: { attempts: -1 } })
    return interval
  }
  if (!await stillRelevant(job.kind, event.mail.to, event.eventId)) {
    await finish('obsolete')
    return interval
  }
  const failure = await submit(job._id, JSON.stringify(event.mail))
  if (!failure) {
    await finish('accepted')
    return interval
  }
  const pause = failure.pauseMs ?? 0
  if (pause) await EmailGate.updateOne({ _id: GATE }, { $max: { nextAt: new Date(Date.now() + pause) } })
  const delay = Math.max(pause, 1000 * 2 ** (job.attempts - 1))
  const availableAt = new Date(Date.now() + delay)
  if (!failure.retry || job.attempts >= MAX_ATTEMPTS || availableAt >= job.expiresAt) {
    await finish('failed', failure.reason)
  } else {
    await EmailJob.updateOne(claim, { $set: { availableAt, lastError: failure.reason } })
    logger.warn({ kind: job.kind, reason: failure.reason, availableAt }, 'Email retry scheduled')
  }
  return Math.max(interval, pause)
}

export async function startEmailWorker() {
  if (!process.env.RESEND_API_KEY) return
  await prepareEmailQueue()
  const interval = emailInterval()
  let active = 0
  let timer: ReturnType<typeof setTimeout>
  let idle = false
  let generation = 0
  let stopped = false
  const schedule = (delay: number) => {
    if (stopped) return
    clearTimeout(timer)
    timer = setTimeout(tick, delay)
    timer.unref()
  }
  function tick() {
    idle = false
    schedule(interval)
    if (active >= 8) return
    active++
    const observed = generation
    processEmail().then(delay => {
      if (delay > interval && active === 1 && observed === generation) {
        idle = true
        schedule(Math.min(delay, 10_000))
      }
    }).catch(() => {
      logger.error('Email queue unavailable, retrying')
      schedule(5000)
    }).finally(() => { active-- })
  }
  wake = () => {
    generation++
    if (idle) tick()
  }
  tick()
  return () => {
    stopped = true
    clearTimeout(timer)
    wake = undefined
  }
}
