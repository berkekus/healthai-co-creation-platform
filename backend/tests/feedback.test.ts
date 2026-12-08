import { describe, it, expect } from 'vitest'
import { api, createUser, createPost, futureDate, type CreatedUser } from './helpers'
import Post from '../models/Post'
import User from '../models/User'
import Notification from '../models/Notification'
import CollaborationFeedback from '../models/CollaborationFeedback'
import { sendDueCheckInReminders, CHECK_IN_DELAY_MS } from '../services/feedbackService'

const bearer = (user: CreatedUser) => ({ Authorization: `Bearer ${user.token}` })

/** A published post, and a requester whose meeting with the owner has a confirmed time. */
async function postWithConfirmedMeeting() {
  const owner = await createUser({ role: 'healthcare_professional' })
  const post = await createPost(owner.token, { domain: 'Cardiology' })
  await api.post(`/api/posts/${post.id}/publish`).set(bearer(owner))

  const partner = await createUser({ role: 'engineer', name: 'Partner Person' })
  await User.updateOne({ _id: partner.user.id }, { $set: { expertiseTags: ['Image processing'] } })
  const slot = { date: futureDate(3), time: '10:00' }
  const meeting = await api.post('/api/meetings').set(bearer(partner)).send({
    postId: post.id,
    message: 'I am very interested in collaborating on this project with you.',
    ndaAccepted: true,
    proposedSlots: [slot],
  })
  const meetingId = meeting.body.data.id as string
  await api.post(`/api/meetings/${meetingId}/accept`).set(bearer(owner))
  await api.post(`/api/meetings/${meetingId}/confirm`).set(bearer(owner)).send({ slot })
  return { owner, partner, post }
}

async function closedWithPartner() {
  const setup = await postWithConfirmedMeeting()
  const res = await api.post(`/api/posts/${setup.post.id}/partner-found`).set(bearer(setup.owner))
    .send({ partnerId: setup.partner.user.id })
  expect(res.status).toBe(200)
  return setup
}

const answers = (overrides: Record<string, unknown> = {}) => ({
  meetingHappened: 'yes',
  collaborationFormed: 'yes',
  rating: 5,
  comment: 'The platform put the right two people in a room.',
  storyConsent: true,
  ...overrides,
})

describe('Partner Found — choosing the partner', () => {
  it('lists the people the author met through the post', async () => {
    const { owner, partner, post } = await postWithConfirmedMeeting()
    const res = await api.get(`/api/posts/${post.id}/partner-candidates`).set(bearer(owner))
    expect(res.status).toBe(200)
    expect(res.body.data).toEqual([{ id: partner.user.id, name: 'Partner Person' }])
  })

  it('refuses the candidate list to anyone but the author', async () => {
    const { partner, post } = await postWithConfirmedMeeting()
    const res = await api.get(`/api/posts/${post.id}/partner-candidates`).set(bearer(partner))
    expect(res.status).toBe(403)
  })

  it('refuses a partner the author never met through the post', async () => {
    const { owner, post } = await postWithConfirmedMeeting()
    const stranger = await createUser()
    const res = await api.post(`/api/posts/${post.id}/partner-found`).set(bearer(owner))
      .send({ partnerId: stranger.user.id })
    expect(res.status).toBe(400)
  })

  it('records the partner without exposing it in the post', async () => {
    const { owner, partner, post } = await closedWithPartner()
    const stored = await Post.findById(post.id).select('+partnerId +partnerFoundAt')
    expect(stored?.partnerId?.toString()).toBe(partner.user.id)
    expect(stored?.partnerFoundAt).toBeInstanceOf(Date)

    const res = await api.get(`/api/posts/${post.id}`).set(bearer(owner))
    expect(res.body.data.partnerId).toBeUndefined()
    expect(res.body.data.partnerName).toBeUndefined()
  })

  it('clears the partner when the post is reopened', async () => {
    const { owner, post } = await closedWithPartner()
    await api.post(`/api/posts/${post.id}/reopen`).set(bearer(owner))
    const stored = await Post.findById(post.id).select('+partnerId +partnerFoundAt')
    expect(stored?.partnerId).toBeUndefined()
    expect(stored?.partnerFoundAt).toBeUndefined()
  })
})

describe('Feedback — giving it', () => {
  it('opens the form for both people right after Partner Found', async () => {
    const { owner, partner, post } = await closedWithPartner()

    const ownerView = await api.get('/api/feedback/mine').set(bearer(owner))
    expect(ownerView.body.data).toEqual([expect.objectContaining({
      postId: post.id, role: 'owner', counterpartName: 'Partner Person', counterpartOnPlatform: true, feedback: null,
    })])

    const partnerView = await api.get('/api/feedback/mine').set(bearer(partner))
    expect(partnerView.body.data).toEqual([expect.objectContaining({
      postId: post.id, role: 'partner', counterpartName: owner.user.name,
    })])
  })

  it('saves the answers and lets the person change them later', async () => {
    const { owner, post } = await closedWithPartner()
    const first = await api.put(`/api/feedback/posts/${post.id}`).set(bearer(owner)).send(answers())
    expect(first.status).toBe(200)
    expect(first.body.data).toMatchObject({ status: 'submitted', rating: 5, storyConsent: true })

    await api.put(`/api/feedback/posts/${post.id}`).set(bearer(owner)).send(answers({ rating: null, collaborationFormed: 'discussing' }))
    const stored = await CollaborationFeedback.findOne({ postId: post.id, respondentId: owner.user.id })
    expect(stored?.rating).toBeUndefined()
    expect(stored?.collaborationFormed).toBe('discussing')
  })

  it('rejects missing answers and a comment over 200 characters', async () => {
    const { owner, post } = await closedWithPartner()
    const missing = await api.put(`/api/feedback/posts/${post.id}`).set(bearer(owner)).send(answers({ meetingHappened: undefined }))
    expect(missing.status).toBe(400)
    const long = await api.put(`/api/feedback/posts/${post.id}`).set(bearer(owner)).send(answers({ comment: 'x'.repeat(201) }))
    expect(long.status).toBe(400)
  })

  it('refuses people outside the collaboration', async () => {
    const { post } = await closedWithPartner()
    const stranger = await createUser()
    const res = await api.put(`/api/feedback/posts/${post.id}`).set(bearer(stranger)).send(answers())
    expect(res.status).toBe(403)
  })

  it('lets the author give feedback on an outside partner, but never as a story', async () => {
    const { owner, post } = await postWithConfirmedMeeting()
    await api.post(`/api/posts/${post.id}/partner-found`).set(bearer(owner)).send({ external: true, partnerName: 'Dr. Outside' })

    const mine = await api.get('/api/feedback/mine').set(bearer(owner))
    expect(mine.body.data[0]).toMatchObject({ counterpartName: 'Dr. Outside', counterpartOnPlatform: false })

    const res = await api.put(`/api/feedback/posts/${post.id}`).set(bearer(owner)).send(answers())
    expect(res.body.data.storyConsent).toBe(false)
  })
})

describe('Feedback — the four-week reminder', () => {
  async function fourWeeksLater(postId: string) {
    await Post.updateOne({ _id: postId }, { $set: { partnerFoundAt: new Date(Date.now() - CHECK_IN_DELAY_MS - 1000) } })
  }
  const reminders = (userId: string) => Notification.countDocuments({ userId, type: 'feedback_reminder' })

  it('reminds both people once, four weeks after Partner Found', async () => {
    const { owner, partner, post } = await closedWithPartner()
    await sendDueCheckInReminders()
    expect(await reminders(owner.user.id)).toBe(0)

    await fourWeeksLater(post.id)
    await sendDueCheckInReminders()
    await sendDueCheckInReminders()
    expect(await reminders(owner.user.id)).toBe(1)
    expect(await reminders(partner.user.id)).toBe(1)
  })

  it('does not remind someone who skipped, or who turned check-ins off', async () => {
    const { owner, partner, post } = await closedWithPartner()
    await api.post(`/api/feedback/posts/${post.id}/skip`).set(bearer(owner))
    const prefs = await api.put('/api/auth/me/notif-prefs').set(bearer(partner)).send({ checkIns: false })
    expect(prefs.status).toBe(200)

    await fourWeeksLater(post.id)
    await sendDueCheckInReminders()
    expect(await reminders(owner.user.id)).toBe(0)
    expect(await reminders(partner.user.id)).toBe(0)
  })

  it('keeps the form open after a skip', async () => {
    const { owner, post } = await closedWithPartner()
    await api.post(`/api/feedback/posts/${post.id}/skip`).set(bearer(owner))
    const res = await api.put(`/api/feedback/posts/${post.id}`).set(bearer(owner)).send(answers())
    expect(res.body.data.status).toBe('submitted')
  })
})

describe('Feedback — admin review and stories', () => {
  async function bothAnswered(ownerConsent = true, partnerConsent = true) {
    const setup = await closedWithPartner()
    await api.put(`/api/feedback/posts/${setup.post.id}`).set(bearer(setup.owner)).send(answers({ storyConsent: ownerConsent }))
    await api.put(`/api/feedback/posts/${setup.post.id}`).set(bearer(setup.partner))
      .send(answers({ comment: 'Four months in, still collaborating.', storyConsent: partnerConsent }))
    const admin = await createUser({ role: 'admin' })
    const list = await api.get('/api/feedback').set(bearer(admin))
    const ownerFeedback = list.body.data.feedback.find(
      (f: { respondentRole: string; postId: string }) => f.respondentRole === 'owner' && f.postId === setup.post.id,
    )
    return { ...setup, admin, list, ownerFeedback }
  }

  it('lists every answer for the admin, with whether both agreed to a story', async () => {
    const { list, ownerFeedback } = await bothAnswered()
    expect(list.status).toBe(200)
    expect(ownerFeedback).toMatchObject({ storyConsent: true, counterpartConsent: true, canPublish: true, storyStatus: 'pending' })
  })

  it('keeps the list from people who are not admins', async () => {
    const { owner } = await closedWithPartner()
    const res = await api.get('/api/feedback').set(bearer(owner))
    expect(res.status).toBe(403)
  })

  it('publishes an approved story without names, labelled with the domain and the engineer\'s field', async () => {
    const { admin, ownerFeedback } = await bothAnswered()
    const approve = await api.patch(`/api/feedback/${ownerFeedback.id}/story`).set(bearer(admin)).send({ storyStatus: 'approved' })
    expect(approve.status).toBe(200)

    const stories = await api.get('/api/feedback/stories')
    expect(stories.status).toBe(200)
    const story = stories.body.data.find((s: { id: string }) => s.id === ownerFeedback.id)
    expect(story).toMatchObject({
      quote: 'The platform put the right two people in a room.',
      tags: ['Cardiology', 'Image processing'],
    })
    expect(JSON.stringify(story)).not.toContain('Partner Person')
  })

  it('will not approve a story the other person did not agree to', async () => {
    const { admin, ownerFeedback } = await bothAnswered(true, false)
    expect(ownerFeedback.canPublish).toBe(false)
    const res = await api.patch(`/api/feedback/${ownerFeedback.id}/story`).set(bearer(admin)).send({ storyStatus: 'approved' })
    expect(res.status).toBe(400)
  })

  it('takes a story down when the other person withdraws consent', async () => {
    const { admin, partner, post, ownerFeedback } = await bothAnswered()
    await api.patch(`/api/feedback/${ownerFeedback.id}/story`).set(bearer(admin)).send({ storyStatus: 'approved' })
    await api.put(`/api/feedback/posts/${post.id}`).set(bearer(partner))
      .send(answers({ comment: 'Four months in, still collaborating.', storyConsent: false }))

    const stories = await api.get('/api/feedback/stories')
    expect(stories.body.data.find((s: { id: string }) => s.id === ownerFeedback.id)).toBeUndefined()
  })
})
