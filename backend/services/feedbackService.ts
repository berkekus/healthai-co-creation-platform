import { Types } from 'mongoose'
import Post, { IPost } from '../models/Post'
import User from '../models/User'
import CollaborationFeedback, {
  FEEDBACK_COMMENT_MAX,
  ICollaborationFeedback,
  type CollaborationFormed,
  type MeetingHappened,
  type StoryStatus,
} from '../models/CollaborationFeedback'
import { pushNotification } from './notificationService'
import { makeError } from '../utils/AppError'

/** The reminder goes out four weeks after the post is marked Partner Found. */
export const CHECK_IN_DELAY_MS = 28 * 24 * 60 * 60 * 1000

const PARTNER_FIELDS = '+partnerId +partnerName +partnerIsExternal +partnerFoundAt'
const MEETING_HAPPENED: MeetingHappened[] = ['yes', 'no', 'scheduled']
const COLLABORATION_FORMED: CollaborationFormed[] = ['yes', 'no', 'discussing']

type Role = 'owner' | 'partner'

function roleIn(post: IPost, userId: string): Role | null {
  if (post.authorId.toString() === userId) return 'owner'
  if (post.partnerId && post.partnerId.toString() === userId) return 'partner'
  return null
}

/** Whether the other side of the collaboration is a platform user who can consent to a story. */
function counterpartOnPlatform(post: IPost, role: Role) {
  return role === 'partner' || Boolean(post.partnerId)
}

function counterpartName(post: IPost, role: Role) {
  return role === 'partner' ? post.authorName : (post.partnerName ?? null)
}

function toAnswers(feedback: ICollaborationFeedback | null) {
  if (!feedback) return null
  return {
    status: feedback.status,
    meetingHappened: feedback.meetingHappened ?? null,
    collaborationFormed: feedback.collaborationFormed ?? null,
    rating: feedback.rating ?? null,
    comment: feedback.comment ?? '',
    storyConsent: feedback.storyConsent,
    submittedAt: feedback.submittedAt ?? null,
  }
}

/** Every Partner Found post the user can give feedback on, with what they have answered so far. */
export async function listMine(userId: string) {
  const id = new Types.ObjectId(userId)
  const posts = await Post.find({ status: 'partner_found', $or: [{ authorId: id }, { partnerId: id }] })
    .select(PARTNER_FIELDS)
    .sort({ updatedAt: -1 })
    .limit(200)
  const feedback = await CollaborationFeedback.find({ respondentId: id, postId: { $in: posts.map(p => p._id) } })
  const byPost = new Map(feedback.map(f => [f.postId.toString(), f]))

  return posts.map(post => {
    const role = roleIn(post, userId) as Role
    return {
      postId: post.id as string,
      postTitle: post.title,
      role,
      counterpartName: counterpartName(post, role),
      counterpartOnPlatform: counterpartOnPlatform(post, role),
      partnerFoundAt: post.partnerFoundAt ?? null,
      feedback: toAnswers(byPost.get(post.id as string) ?? null),
    }
  })
}

async function participation(postId: string, userId: string) {
  if (!Types.ObjectId.isValid(postId)) throw makeError('Post not found', 404)
  const post = await Post.findById(postId).select(PARTNER_FIELDS)
  if (!post) throw makeError('Post not found', 404)
  const role = roleIn(post, userId)
  if (!role) throw makeError('Only the people in this collaboration can give feedback', 403)
  if (post.status !== 'partner_found') throw makeError('Feedback opens once the post is marked Partner Found', 400)
  return { post, role }
}

export interface FeedbackInput {
  meetingHappened?: unknown
  collaborationFormed?: unknown
  rating?: unknown
  comment?: unknown
  storyConsent?: unknown
}

export async function submit(postId: string, userId: string, input: FeedbackInput) {
  const { post, role } = await participation(postId, userId)

  if (!MEETING_HAPPENED.includes(input.meetingHappened as MeetingHappened)) {
    throw makeError('Say whether your first meeting took place', 400)
  }
  if (!COLLABORATION_FORMED.includes(input.collaborationFormed as CollaborationFormed)) {
    throw makeError('Say whether a collaboration formed', 400)
  }
  let rating: number | undefined
  if (input.rating !== undefined && input.rating !== null) {
    if (typeof input.rating !== 'number' || !Number.isInteger(input.rating) || input.rating < 1 || input.rating > 5) {
      throw makeError('Rating must be a whole number from 1 to 5', 400)
    }
    rating = input.rating
  }
  if (input.comment !== undefined && input.comment !== null && typeof input.comment !== 'string') {
    throw makeError('Comment must be text', 400)
  }
  const comment = typeof input.comment === 'string' ? input.comment.trim() : ''
  if (comment.length > FEEDBACK_COMMENT_MAX) {
    throw makeError(`Comment must be ${FEEDBACK_COMMENT_MAX} characters or fewer`, 400)
  }
  // A story needs both people's consent, so it cannot come from a collaboration whose
  // other side is not on the platform.
  const storyConsent = input.storyConsent === true && comment.length > 0 && counterpartOnPlatform(post, role)

  const existing = await CollaborationFeedback.findOne({ postId, respondentId: userId })
  const feedback = existing ?? new CollaborationFeedback({ postId, respondentId: userId, respondentRole: role })
  // A changed comment or a withdrawn consent needs a fresh look before it can be shown.
  const needsReview = existing?.status === 'submitted' && (existing.comment ?? '') !== comment
  if (needsReview || !storyConsent) {
    feedback.storyStatus = 'pending'
    feedback.storyTags = []
  }

  feedback.respondentRole = role
  feedback.status = 'submitted'
  feedback.meetingHappened = input.meetingHappened as MeetingHappened
  feedback.collaborationFormed = input.collaborationFormed as CollaborationFormed
  feedback.rating = rating
  feedback.comment = comment || undefined
  feedback.storyConsent = storyConsent
  feedback.submittedAt = new Date()
  await feedback.save()
  return toAnswers(feedback)
}

/** Dismissing the form stops the reminder; the form stays open for later. */
export async function skip(postId: string, userId: string) {
  const { role } = await participation(postId, userId)
  const existing = await CollaborationFeedback.findOne({ postId, respondentId: userId })
  if (existing) return toAnswers(existing)
  const feedback = await CollaborationFeedback.create({
    postId, respondentId: userId, respondentRole: role, status: 'skipped',
  })
  return toAnswers(feedback)
}

/** postId → ids of the people on that post who agreed to show their comment. */
async function consentsByPost(postIds: Types.ObjectId[]) {
  const consents = await CollaborationFeedback.find({
    postId: { $in: postIds }, status: 'submitted', storyConsent: true,
  }).select('postId respondentId').lean()
  const map = new Map<string, Set<string>>()
  for (const c of consents) {
    const key = c.postId.toString()
    if (!map.has(key)) map.set(key, new Set())
    map.get(key)!.add(c.respondentId.toString())
  }
  return map
}

function bothConsented(consents: Map<string, Set<string>>, feedback: Pick<ICollaborationFeedback, 'postId' | 'respondentId'>) {
  const ids = consents.get(feedback.postId.toString())
  if (!ids || !ids.has(feedback.respondentId.toString())) return false
  return [...ids].some(id => id !== feedback.respondentId.toString())
}

export async function adminList(page: number, limit: number) {
  const query = { status: 'submitted' as const }
  const [items, total] = await Promise.all([
    CollaborationFeedback.find(query).sort({ submittedAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit),
    CollaborationFeedback.countDocuments(query),
  ])
  const postIds = items.map(f => f.postId)
  const [posts, users, consents] = await Promise.all([
    Post.find({ _id: { $in: postIds } }).select(`title authorName ${PARTNER_FIELDS}`).lean(),
    User.find({ _id: { $in: items.map(f => f.respondentId) } }).select('name role').lean(),
    consentsByPost(postIds),
  ])
  const postById = new Map(posts.map(p => [p._id.toString(), p]))
  const userById = new Map(users.map(u => [u._id.toString(), u]))

  const feedback = items.map(f => {
    const post = postById.get(f.postId.toString())
    const respondent = userById.get(f.respondentId.toString())
    const counterpart = f.respondentRole === 'owner' ? (post?.partnerName ?? null) : (post?.authorName ?? null)
    const counterpartConsent = bothConsented(consents, f)
    return {
      id: f.id as string,
      postId: f.postId.toString(),
      postTitle: post?.title ?? null,
      respondentName: respondent?.name ?? null,
      respondentUserRole: respondent?.role ?? null,
      respondentRole: f.respondentRole,
      counterpartName: counterpart,
      meetingHappened: f.meetingHappened,
      collaborationFormed: f.collaborationFormed,
      rating: f.rating ?? null,
      comment: f.comment ?? '',
      storyConsent: f.storyConsent,
      counterpartConsent,
      storyStatus: f.storyStatus,
      canPublish: Boolean(f.comment) && f.storyConsent && counterpartConsent,
      submittedAt: f.submittedAt,
    }
  })
  return { feedback, total, page, limit, pages: Math.ceil(total / limit) }
}

/**
 * Anonymised labels for a story card: the post's main domain, and what the engineer on the
 * collaboration works on (their first expertise tag), else the post's second domain.
 */
async function storyTagsFor(post: Pick<IPost, 'domain' | 'domains' | 'authorId' | 'partnerId'>) {
  const domains = post.domains?.length ? post.domains : [post.domain]
  const people = await User.find({ _id: { $in: post.partnerId ? [post.authorId, post.partnerId] : [post.authorId] } })
    .select('role expertiseTags').lean()
  const engineerTag = people.find(p => p.role === 'engineer')?.expertiseTags?.[0]
  const tags = [domains[0], engineerTag ?? domains[1]].filter((t): t is string => Boolean(t && t.trim()))
  return [...new Set(tags)]
}

export async function setStoryStatus(id: string, status: unknown) {
  if (!['approved', 'rejected', 'pending'].includes(status as string)) {
    throw makeError('Status must be approved, rejected or pending', 400)
  }
  if (!Types.ObjectId.isValid(id)) throw makeError('Feedback not found', 404)
  const feedback = await CollaborationFeedback.findById(id)
  if (!feedback || feedback.status !== 'submitted') throw makeError('Feedback not found', 404)

  if (status === 'approved') {
    const consents = await consentsByPost([feedback.postId])
    if (!feedback.comment || !bothConsented(consents, feedback)) {
      throw makeError('A story can be published only when both people agreed to it', 400)
    }
    const post = await Post.findById(feedback.postId).select('domain domains authorId +partnerId')
    if (!post) throw makeError('Post not found', 404)
    feedback.storyTags = await storyTagsFor(post)
  }
  feedback.storyStatus = status as StoryStatus
  await feedback.save()
  return { id: feedback.id as string, storyStatus: feedback.storyStatus, storyTags: feedback.storyTags }
}

/** Approved stories whose both people still agree to them, newest first. No names, no titles. */
export async function publicStories(limit = 24) {
  const approved = await CollaborationFeedback.find({ status: 'submitted', storyStatus: 'approved', storyConsent: true })
    .sort({ submittedAt: -1, _id: -1 })
    .limit(limit * 2)
  const consents = await consentsByPost(approved.map(f => f.postId))
  return approved
    .filter(f => f.comment && bothConsented(consents, f))
    .slice(0, limit)
    .map(f => ({ id: f.id as string, quote: f.comment as string, tags: f.storyTags, date: f.submittedAt }))
}

/**
 * Four weeks after Partner Found, reminds each person on the collaboration who has neither
 * answered nor skipped the check-in, unless they turned check-in reminders off. Each post
 * is reminded once.
 */
export async function sendDueCheckInReminders(now = new Date()) {
  const due = await Post.find({
    status: 'partner_found',
    partnerFoundAt: { $lte: new Date(now.getTime() - CHECK_IN_DELAY_MS) },
    checkInReminderSentAt: { $exists: false },
  }).select(PARTNER_FIELDS).limit(200)

  let sent = 0
  for (const post of due) {
    const participants = [post.authorId, post.partnerId].filter((p): p is Types.ObjectId => Boolean(p))
    const [answered, users] = await Promise.all([
      CollaborationFeedback.find({ postId: post._id, respondentId: { $in: participants } }).select('respondentId').lean(),
      User.find({ _id: { $in: participants } }).select('notifPrefs').lean(),
    ])
    const answeredIds = new Set(answered.map(a => a.respondentId.toString()))
    for (const user of users) {
      if (answeredIds.has(user._id.toString()) || user.notifPrefs?.checkIns === false) continue
      await pushNotification({
        userId: user._id.toString(),
        type: 'feedback_reminder',
        contentKey: 'feedback_reminder',
        metadata: { postTitle: post.title },
        title: 'İşbirliğiniz nasıl gidiyor?',
        body: `"${post.title}" için kısa bir geri bildirim formu sizi bekliyor.`,
        linkTo: `/posts/${post.id}?feedback=1`,
      }).catch(() => {})
      sent++
    }
    await Post.updateOne({ _id: post._id }, { $set: { checkInReminderSentAt: now } })
  }
  return sent
}
