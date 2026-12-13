import { createHash } from 'node:crypto'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { sendVerificationEmail, sendPasswordResetEmail, sendAccountDeletedEmail, sendWeeklyDigestEmail } from '../services/emailService'
import { emailInterval, prepareEmailQueue, processEmail } from '../services/emailQueue'
import { EmailJob, EmailGate } from '../models/EmailJob'
import User from '../models/User'
import { api } from './helpers'

const to = 'student@example.edu'
const token = 'raw-token-for-a-test-message'
const hash = createHash('sha256').update(token).digest('hex')
const accepted = () => new Response('{"id":"mail_1"}', { status: 200 })
const request = vi.fn()
const verify = () => sendVerificationEmail(to, token, 'Student')
const reset = () => sendPasswordResetEmail(to, token, 'Student')
const digest = () => sendWeeklyDigestEmail(to, '<p>Digest</p>')

function advance(ms: number) {
  vi.setSystemTime(Date.now() + ms)
}

describe('durable Resend delivery', () => {
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2035-01-09T12:00:00Z'))
    vi.stubEnv('RESEND_API_KEY', 're_test_key')
    vi.stubEnv('EMAIL_QUEUE_KEY', 'ab'.repeat(32))
    vi.stubEnv('RESEND_REQUESTS_PER_SECOND', '8')
    vi.stubGlobal('fetch', request.mockReset().mockImplementation(accepted))
    await prepareEmailQueue()
    await User.create({
      name: 'Student', email: to, role: 'engineer', password: 'unused', isVerified: false,
      institution: 'Test University', city: 'Ankara', country: 'Turkey', notifPrefs: { weeklyDigest: true },
      verifyToken: hash, verifyTokenExpires: new Date(Date.now() + 86400_000),
      resetToken: hash, resetTokenExpires: new Date(Date.now() + 3600_000),
    })
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  it('accepts the actual verification and password reset links delivered by the queue', async () => {
    const email = 'enrolled@test.edu'
    const password = 'test-account-password'
    const registration = await api.post('/api/auth/register').send({
      email, name: 'Enrolled', password, role: 'engineer', institution: 'Test', city: 'Ankara', country: 'Turkey',
    })
    expect(registration.status).toBe(201)
    expect(await EmailJob.countDocuments({ state: 'pending' })).toBe(1)
    expect(request).not.toHaveBeenCalled()
    const readLink = async () => {
      await processEmail()
      const { html } = JSON.parse(request.mock.lastCall![1].body)
      const href = html.match(/href="([^"]+)"/)[1]
      return new URL(href).searchParams.get('token')
    }
    const verified = await api.post('/api/auth/verify-email').send({ token: await readLink(), password })
    expect(verified.status).toBe(200)
    expect((await api.post('/api/auth/forgot-password').send({ email })).status).toBe(200)
    advance(125)
    const changed = await api.post('/api/auth/reset-password').send({
      token: await readLink(), newPassword: 'updated-test-password',
    })
    expect(changed.status).toBe(200)
    expect(request).toHaveBeenCalledTimes(2)
  })

  it('preserves jobs during a key configuration error and recovers after correction', async () => {
    await verify()
    vi.stubEnv('EMAIL_QUEUE_KEY', 'cd'.repeat(32))
    await processEmail()
    expect(request).not.toHaveBeenCalled()
    expect((await EmailJob.findOne())?.lastError).toBe('decryption')
    vi.stubEnv('EMAIL_QUEUE_KEY', 'ab'.repeat(32))
    advance(60_001)
    await processEmail()
    expect(request).toHaveBeenCalledTimes(1)
    expect((await EmailJob.findOne())?.lastError).toBeUndefined()
  })

  it('persists encrypted content once, then removes it after provider acceptance', async () => {
    await Promise.all([verify(), verify()])
    expect(request).not.toHaveBeenCalled()
    const jobs = await EmailJob.find().lean()
    expect(jobs).toHaveLength(1)
    for (const secret of [to, token, 'Student']) expect(JSON.stringify(jobs)).not.toContain(secret)
    await prepareEmailQueue()
    await Promise.all([processEmail(), processEmail()])
    expect(request).toHaveBeenCalledTimes(1)
    expect(request.mock.calls[0][1].body).toContain(token)
    expect((await EmailJob.findOne())?.state).toBe('accepted')
    expect((await EmailJob.findOne())?.payload).toBeUndefined()
    await verify()
    advance(1000)
    await processEmail()
    expect(request).toHaveBeenCalledTimes(1)
  })

  it('paces requests across workers and starts account mail ahead of digests', async () => {
    await digest()
    await sendAccountDeletedEmail('former@example.edu', 'Former', 'former-id')
    await verify()
    await reset()
    for (let i = 0; i < 4; i++) {
      await processEmail()
      advance(124)
      await processEmail()
      expect(request).toHaveBeenCalledTimes(i + 1)
      advance(1)
    }
    expect(request.mock.calls.map(([, init]) => JSON.parse(init.body).subject)).toEqual([
      'Reset your HEALTH AI password', 'Verify your HEALTH AI account',
      'Your HEALTH AI account has been deleted', 'Your HEALTH AI Weekly Digest',
    ])
  })

  it('recovers a lease after a crash and retries a timeout with the same provider key', async () => {
    await verify()
    await EmailJob.updateOne({}, { availableAt: new Date(Date.now() + 60_000), attempts: 1 })
    await processEmail()
    expect(request).not.toHaveBeenCalled()
    advance(60_001)
    request.mockRejectedValueOnce(new Error('timeout'))
    await processEmail()
    advance(2000)
    await processEmail()
    expect(request).toHaveBeenCalledTimes(2)
    const [a, b] = request.mock.calls.map(([, init]) => init)
    expect(a.headers['Idempotency-Key']).toMatch(/^healthai\//)
    expect(a.headers['Idempotency-Key']).toBe(b.headers['Idempotency-Key'])
    expect(a.body).toBe(b.body)
  })

  it('honors Retry-After for the whole queue across restarts', async () => {
    request.mockResolvedValueOnce(new Response('{}', { status: 429, headers: { 'retry-after': '5' } }))
    await verify()
    await processEmail()
    await reset()
    await prepareEmailQueue()
    advance(4999)
    await processEmail()
    expect(request).toHaveBeenCalledTimes(1)
    advance(1)
    await processEmail()
    expect(request).toHaveBeenCalledTimes(2)
    expect(request.mock.calls[1][1].body).toContain('reset-password')
  })

  it('holds the queue until UTC midnight on daily quota and skips expired reset links', async () => {
    request.mockResolvedValueOnce(new Response('{"name":"daily_quota_exceeded"}', { status: 429 }))
    await reset()
    await verify()
    await processEmail()
    expect((await EmailGate.findById('resend'))?.nextAt.toISOString()).toBe('2035-01-10T00:00:00.000Z')
    advance(12 * 3600_000)
    await processEmail()
    expect(request.mock.calls[1][1].body).toContain('verify-email')
    expect((await EmailJob.findOne({ kind: 'reset' }))?.state).toBe('failed')
  })

  it('does not send a replaced reset link or a digest after opt-out', async () => {
    await reset()
    await digest()
    await User.updateOne({ email: to }, { resetToken: 'new', 'notifPrefs.weeklyDigest': false })
    await processEmail()
    advance(125)
    await processEmail()
    expect(request).not.toHaveBeenCalled()
    expect(await EmailJob.countDocuments({ state: 'obsolete' })).toBe(2)
  })

  it('stops permanent failures immediately and bounds transient retries', async () => {
    request.mockResolvedValueOnce(new Response('{}', { status: 422 }))
      .mockImplementation(() => new Response('{}', { status: 503 }))
    await reset()
    await verify()
    for (let i = 0; i < 9; i++) {
      await processEmail()
      advance(60_000)
    }
    expect(request).toHaveBeenCalledTimes(7)
    expect(await EmailJob.countDocuments({ state: 'failed', payload: { $exists: false } })).toBe(2)
  })

  it('rejects bad configuration instead of storing cleartext or bypassing pacing', async () => {
    vi.stubEnv('EMAIL_QUEUE_KEY', '')
    await expect(verify()).rejects.toThrow('EMAIL_QUEUE_KEY')
    vi.stubEnv('RESEND_REQUESTS_PER_SECOND', '0')
    expect(emailInterval).toThrow('RESEND_REQUESTS_PER_SECOND')
  })

  it('escapes names in all account emails', async () => {
    const name = '<a href="https://evil.test">Claim your prize</a>'
    await sendVerificationEmail(to, token, name)
    await sendPasswordResetEmail(to, token, name)
    await sendAccountDeletedEmail(to, name, 'user-id')
    for (let i = 0; i < 3; i++) {
      await processEmail()
      advance(125)
    }
    expect(request).toHaveBeenCalledTimes(3)
    for (const [, init] of request.mock.calls) {
      const html = JSON.parse(init.body).html
      expect(html).not.toContain('href="https://evil.test"')
      expect(html).toContain('&lt;a href=&quot;https://evil.test&quot;&gt;Claim your prize&lt;/a&gt;')
    }
  })
})
