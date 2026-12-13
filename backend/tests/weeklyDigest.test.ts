import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { prepareEmailQueue, processEmail } from '../services/emailQueue'
import User from '../models/User'
import Post from '../models/Post'
import Meeting from '../models/Meeting'
import { sendWeeklyDigests } from '../src/cron/weeklyDigest'
import { futureDate, uniqueEmail } from './helpers'

interface SentMail { from: string; to: string; subject: string; html: string }

let sent: SentMail[] = []

const person = (overrides: Record<string, unknown> = {}) => User.create({
  name: 'Deniz Reader',
  email: uniqueEmail(),
  password: 'not-used-here',
  role: 'engineer',
  institution: 'Test University',
  city: 'Ankara',
  country: 'Turkey',
  isVerified: true,
  expertiseTags: ['Radiology'],
  notifPrefs: { weeklyDigest: true },
  ...overrides,
})

const post = (authorId: import('mongoose').Types.ObjectId, overrides: Record<string, unknown> = {}) => Post.create({
  title: 'Chest X-ray triage',
  authorId,
  authorName: 'Someone Else',
  authorRole: 'healthcare_professional',
  domain: 'Radiology',
  expertiseRequired: 'Radiology',
  description: 'A description long enough to be a real post about triage.',
  projectStage: 'idea',
  collaborationType: 'advisor',
  levelOfCommitment: 'flexible',
  confidentiality: 'public_pitch',
  city: 'Ankara',
  country: 'Turkey',
  expiryDate: new Date(futureDate(30)),
  status: 'active',
  ...overrides,
})

type Person = Awaited<ReturnType<typeof person>>

const meeting = (requester: Person, owner: Person, overrides: Record<string, unknown> = {}) => Meeting.create({
  postId: owner._id,
  postTitle: 'Meeting about ECG alerts',
  requesterId: requester._id,
  requesterName: requester.name,
  requesterEmail: requester.email,
  ownerId: owner._id,
  ownerName: owner.name,
  ownerEmail: owner.email,
  status: 'pending',
  message: 'Interested in this.',
  ndaAccepted: true,
  proposedSlots: [{ date: futureDate(3), time: '10:00' }],
  ...overrides,
})

describe('weekly digest', () => {
  beforeEach(async () => {
    vi.stubEnv('EMAIL_QUEUE_KEY', 'ab'.repeat(32))
    await prepareEmailQueue()
    sent = []
    process.env.RESEND_API_KEY = 're_test_key'
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init: { body: string }) => {
      sent.push(JSON.parse(init.body) as SentMail)
      return new Response('{"id":"mail_1"}', { status: 200 })
    }))
  })
  afterEach(() => {
    delete process.env.RESEND_API_KEY
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
  })

  it('mails an opted-in user their open meeting and the new posts that match them', async () => {
    const reader = await person()
    const author = await person({ notifPrefs: { weeklyDigest: false } })
    const theirs = await post(author._id)
    await post(reader._id, { title: 'My own radiology idea' })
    await meeting(reader, author, { postId: theirs._id })

    await sendWeeklyDigests()
    await processEmail()

    expect(sent.map(mail => mail.to)).toEqual([reader.email])
    expect(sent[0].html).toContain('Meeting about ECG alerts')
    expect(sent[0].html).toContain('Chest X-ray triage')
    expect(sent[0].html).not.toContain('My own radiology idea')
  })

  it('puts names and titles into the mail as text, not as markup', async () => {
    await person({ name: '<img src=x>' })
    const author = await person({ notifPrefs: { weeklyDigest: false } })
    await post(author._id, { title: '<a href="https://evil.test">Claim your prize</a>' })

    await sendWeeklyDigests()
    await processEmail()

    expect(sent).toHaveLength(1)
    expect(sent[0].html).not.toContain('<img src=x>')
    expect(sent[0].html).not.toContain('href="https://evil.test"')
    expect(sent[0].html).toContain('&lt;a href=&quot;https://evil.test&quot;&gt;Claim your prize&lt;/a&gt;')
  })

  it('still works when an expertise tag has regex characters in it', async () => {
    await person({ expertiseTags: ['C++'] })
    const author = await person({ notifPrefs: { weeklyDigest: false } })
    await post(author._id, { title: 'Signal processing in C++', expertiseRequired: 'Embedded C++' })

    await sendWeeklyDigests()
    await processEmail()

    expect(sent).toHaveLength(1)
    expect(sent[0].html).toContain('Signal processing in C++')
  })

  it('lists a confirmed meeting only while its date is still ahead', async () => {
    const reader = await person()
    const author = await person({ notifPrefs: { weeklyDigest: false } })
    const confirmed = (postTitle: string, daysFromNow: number) => meeting(reader, author, {
      postTitle,
      status: 'confirmed',
      confirmedSlot: { date: futureDate(daysFromNow), time: '10:00' },
    })
    await confirmed('Held last month', -30)
    await confirmed('Planned for next week', 7)

    await sendWeeklyDigests()
    await processEmail()

    expect(sent).toHaveLength(1)
    expect(sent[0].html).toContain('Planned for next week')
    expect(sent[0].html).not.toContain('Held last month')
  })

  it('sends nothing to someone who has nothing new, so the mail quota is not spent', async () => {
    await person()

    await sendWeeklyDigests()
    await processEmail()

    expect(sent).toEqual([])
  })
})
