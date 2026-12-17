import { describe, it, expect, vi, afterEach } from 'vitest'
import { api, createUser, createPost, futureDate, uniqueEmail } from './helpers'
import User from '../models/User'
import Notification from '../models/Notification'
import { clearAiCaches } from '../utils/aiCache'
import { DAILY_ALLOWANCE_MESSAGE, resetGeminiPause } from '../utils/geminiClient'

// Things one person (or one script) must not be able to do to everyone else:
// spend the site's daily mail allowance, slow down sign-in, flood someone with
// notices, or use up the shared Gemini quota.

const bearer = (token: string) => ({ Authorization: `Bearer ${token}` })

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
  clearAiCaches()
  resetGeminiPause()
})

/** An account that registered but has not opened its link; the link went out `minutesAgo`. */
async function pendingAccount(minutesAgo = 5) {
  const email = uniqueEmail()
  const res = await api.post('/api/auth/register').send({
    name: 'Pending', email, password: 'password123', role: 'engineer',
    institution: 'Test University', city: 'Ankara', country: 'Turkey',
  })
  expect(res.status).toBe(201)
  await sentMinutesAgo(email, minutesAgo)
  return email
}

function sentMinutesAgo(email: string, minutes: number) {
  return User.updateOne(
    { email: email.toLowerCase() },
    { verifyTokenExpires: new Date(Date.now() + 86400_000 - minutes * 60_000) },
  )
}

const resend = (email: string) => api.post('/api/auth/resend-verification').send({ email })

/** The current link's hash: it changes exactly when a new link is mailed. */
async function linkOf(email: string) {
  return (await User.findOne({ email: email.toLowerCase() }).select('verifyToken'))?.verifyToken
}

describe('re-sending the verification link', () => {
  it('answers the same for unknown, verified and unverified addresses', async () => {
    const verified = await createUser()
    const pending = await pendingAccount()

    const answers = await Promise.all([resend(uniqueEmail()), resend(verified.email), resend(pending)])
    for (const res of answers) {
      expect(res.status).toBe(200)
      expect(res.body).toEqual(answers[0].body)
    }
  })

  it('does not send again moments after the last link', async () => {
    const email = await pendingAccount(0)
    const first = await linkOf(email)

    await resend(email)
    expect(await linkOf(email)).toBe(first)

    await sentMinutesAgo(email, 3)
    await resend(email)
    expect(await linkOf(email)).not.toBe(first)
  })

  it('sends at most three links a day to one account', async () => {
    const email = await pendingAccount()
    const links = new Set([await linkOf(email)])

    for (let i = 0; i < 5; i++) {
      expect((await resend(email)).status).toBe(200)
      links.add(await linkOf(email))
      await sentMinutesAgo(email, 5)
    }
    // The registration mail plus two re-sends.
    expect(links.size).toBe(3)
  })

  it('stops re-sends for everyone once the site has sent its daily share', async () => {
    vi.stubEnv('VERIFY_RESEND_DAILY_LIMIT', '2')
    const accounts = [await pendingAccount(), await pendingAccount(), await pendingAccount()]
    const before = await Promise.all(accounts.map(linkOf))

    for (const email of accounts) await resend(email)
    const after = await Promise.all(accounts.map(linkOf))
    expect(after.filter((link, i) => link !== before[i])).toHaveLength(2)
  })

  it('lets an admin re-send a link without those limits', async () => {
    const admin = await createUser({ role: 'admin' })
    const member = await createUser()
    const email = await pendingAccount(0)
    const user = await User.findOne({ email: email.toLowerCase() })

    const res = await api.post(`/api/auth/users/${user?.id}/resend-verification`).set(bearer(admin.token))
    expect(res.status).toBe(200)
    expect(await linkOf(email)).not.toBe(user?.verifyToken)

    const notAdmin = await api.post(`/api/auth/users/${user?.id}/resend-verification`).set(bearer(member.token))
    expect(notAdmin.status).toBe(403)
  })
})

describe('with rate limits on', () => {
  afterEach(() => { delete process.env.RATE_LIMIT_ENABLED })

  it('caps password confirmations per account, right or wrong', async () => {
    const member = await createUser()
    const other = await createUser()
    process.env.RATE_LIMIT_ENABLED = 'true'

    const change = (token: string) => api.put('/api/auth/me/password').set(bearer(token))
      .send({ oldPassword: 'wrong-password', newPassword: 'new-password-1' })
    const statuses: number[] = []
    for (let i = 0; i < 6; i++) statuses.push((await change(member.token)).status)
    expect(statuses.slice(0, 5)).toEqual(Array(5).fill(400))
    expect(statuses[5]).toBe(429)

    const deletion = await api.delete('/api/auth/me').set(bearer(member.token)).send({ password: 'wrong-password' })
    expect(deletion.status).toBe(429)
    expect((await change(other.token)).status).toBe(400)
  })

  it('stops a burst of comments and the notices that come with it', async () => {
    const owner = await createUser({ role: 'healthcare_professional' })
    const post = await createPost(owner.token)
    await api.post(`/api/posts/${post.id}/publish`).set(bearer(owner.token))
    const spammer = await createUser()
    process.env.RATE_LIMIT_ENABLED = 'true'

    const statuses = await Promise.all(Array.from({ length: 20 }, (_, i) => api
      .post(`/api/posts/${post.id}/comments`).set(bearer(spammer.token)).send({ content: `Spam ${i}` })
      .then(res => res.status)))

    expect(statuses.filter(s => s === 201)).toHaveLength(5)
    expect(statuses.filter(s => s === 429)).toHaveLength(15)
    expect(await Notification.countDocuments({ userId: owner.user.id, isRead: false })).toBeLessThanOrEqual(5)
  })

  it('stops a burst of chat messages and keeps one unread notice per conversation', async () => {
    const owner = await createUser({ role: 'healthcare_professional' })
    const post = await createPost(owner.token)
    await api.post(`/api/posts/${post.id}/publish`).set(bearer(owner.token))
    const requester = await createUser()
    const meeting = (await api.post('/api/meetings').set(bearer(requester.token)).send({
      postId: post.id, message: 'I am very interested in collaborating on this project with you.',
      ndaAccepted: true, proposedSlots: [{ date: futureDate(2), time: '10:00' }],
    })).body.data
    await api.post(`/api/meetings/${meeting.id}/accept`).set(bearer(owner.token))
    const conversation = (await api.get(`/api/conversations/by-meeting/${meeting.id}`).set(bearer(requester.token))).body.data
    await Notification.deleteMany({})
    process.env.RATE_LIMIT_ENABLED = 'true'

    const statuses: number[] = []
    for (let i = 0; i < 21; i++) {
      statuses.push((await api.post(`/api/conversations/${conversation.id ?? conversation._id}/messages`)
        .set(bearer(requester.token)).send({ content: `Message ${i}` })).status)
    }

    expect(statuses.slice(0, 20).every(s => s === 201)).toBe(true)
    expect(statuses[20]).toBe(429)
    const notices = await Notification.find({ userId: owner.user.id, type: 'new_message' })
    expect(notices).toHaveLength(1)
    expect(notices[0].body).toBe('Message 19')
  })
})

describe('the daily Gemini allowance per member', () => {
  const geminiReply = (text: string) => new Response(
    JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }),
    { status: 200, headers: { 'Content-Type': 'application/json' } },
  )

  it('stops one member after their share, but not others and not cached answers', async () => {
    vi.stubEnv('AI_CALLS_PER_USER_PER_DAY', '2')
    vi.stubEnv('GEMINI_API_KEY', 'test-key')
    const [heavy, other] = await Promise.all([createUser(), createUser()])
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => geminiReply('Merhaba'))
    const translate = (token: string, text: string) =>
      api.post('/api/ai/translate').set(bearer(token)).send({ text, targetLang: 'tr' })

    expect((await translate(heavy.token, 'one')).status).toBe(200)
    expect((await translate(heavy.token, 'two')).status).toBe(200)
    const third = await translate(heavy.token, 'three')
    expect(third.status).toBe(429)
    expect(third.body.message).toBe(DAILY_ALLOWANCE_MESSAGE)
    expect(fetchSpy).toHaveBeenCalledTimes(2)

    // Already translated for someone: served from the cache, nothing spent.
    expect((await translate(heavy.token, 'one')).status).toBe(200)
    expect((await translate(other.token, 'three')).status).toBe(200)
  })

  it('falls back to the rule-based profile score once the share is used', async () => {
    vi.stubEnv('AI_CALLS_PER_USER_PER_DAY', '1')
    vi.stubEnv('GEMINI_API_KEY', 'test-key')
    const { token, user } = await createUser()
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => geminiReply('{"score": 60, "suggestions": []}'))

    expect((await api.get('/api/ai/profile-score').set(bearer(token))).body.data.source).toBe('ai')
    await User.updateOne({ _id: user.id }, { bio: 'Changed, so the cached score no longer applies.' })
    const res = await api.get('/api/ai/profile-score').set(bearer(token))
    expect(res.status).toBe(200)
    expect(res.body.data.source).toBe('rules')
  })
})
