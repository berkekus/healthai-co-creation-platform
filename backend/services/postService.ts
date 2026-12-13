import Post, { IPost } from '../models/Post'
import { QueryFilter, Types } from 'mongoose'
import Meeting from '../models/Meeting'
import SavedSearch from '../models/SavedSearch'
import CollaborationFeedback from '../models/CollaborationFeedback'
import { pushNotification } from './notificationService'
import { makeError } from '../utils/AppError'
import { MAX_POST_DOMAINS, domainFilterVariants, escapeRegex } from '../constants/domains'
import { matchScore, type MatchablePost, type MatchViewer } from '../utils/matchScore'

/**
 * A post's domains: one to three distinct, non-empty names. Older clients send
 * a single `domain`; newer ones send `domains`, which wins when both are present.
 */
export function resolveDomains(domains: unknown, domain: unknown): string[] {
  const raw: unknown[] = Array.isArray(domains) && domains.length > 0
    ? domains
    : (typeof domain === 'string' && domain.trim() ? [domain] : [])

  const cleaned: string[] = []
  for (const value of raw) {
    if (typeof value !== 'string' || !value.trim()) throw makeError('Each domain must be a non-empty name', 400)
    const name = value.trim()
    if (name.length > 80) throw makeError('Domain names must be 80 characters or fewer', 400)
    if (!cleaned.some(existing => existing.toLowerCase() === name.toLowerCase())) cleaned.push(name)
  }
  if (cleaned.length === 0) throw makeError('Choose at least one domain', 400)
  if (cleaned.length > MAX_POST_DOMAINS) throw makeError(`Choose no more than ${MAX_POST_DOMAINS} domains`, 400)
  return cleaned
}

function postDomains(post: Pick<IPost, 'domain' | 'domains'>): string[] {
  return post.domains?.length ? post.domains : [post.domain]
}

export interface PostFilters {
  domain?: string
  expertise?: string
  city?: string
  country?: string
  /** Free text matched against city or country (partial, case-insensitive). */
  location?: string
  projectStage?: string
  status?: string
  search?: string
  authorRole?: string
  /** Giriş yapan kullanıcının kendi post'larını (draft dahil) görmesi için */
  authorId?: string
}

export type PostSort = 'newest' | 'oldest' | 'expiring' | 'relevance'
export const POST_SORTS: readonly PostSort[] = ['newest', 'oldest', 'expiring', 'relevance']

// Every sort ends on _id so posts sharing a timestamp keep a stable order across pages.
const SORT_SPECS: Record<Exclude<PostSort, 'relevance'>, Record<string, 1 | -1>> = {
  newest:   { createdAt: -1, _id: -1 },
  oldest:   { createdAt: 1, _id: 1 },
  expiring: { expiryDate: 1, _id: 1 },
}

export async function createPost(data: {
  title: string
  authorId: string
  authorName: string
  authorRole: IPost['authorRole']
  domains: string[]
  expertiseRequired: string
  description: string
  projectStage: IPost['projectStage']
  collaborationType: IPost['collaborationType']
  levelOfCommitment: IPost['levelOfCommitment']
  confidentiality: IPost['confidentiality']
  city: string
  country: string
  expiryDate: string
}) {
  const post = await Post.create({
    ...data,
    domain: data.domains[0],
    status: 'draft',
    interestCount: 0,
    meetingCount: 0,
  })
  return post
}

// Serialize before redacting so an edit can never persist the blank description.
function visiblePost(post: IPost, readerId: string, isAdmin = false) {
  const result = post.toJSON()
  if (post.confidentiality !== 'public_pitch' && !isAdmin && String(post.authorId) !== readerId) {
    result.description = ''
  }
  return result
}

export async function getPostById(id: string, requesterId: string, isAdmin: boolean) {
  await expireDuePostsIfStale()
  const post = await Post.findById(id)
  if (!post) throw makeError('Post not found', 404)
  if (post.status === 'draft' && !isAdmin && post.authorId.toString() !== requesterId) {
    throw makeError('Forbidden', 403)
  }
  return visiblePost(post, requesterId, isAdmin)
}

/** Statuses in which a post still looks for a partner; `status=open` lists these. */
export const OPEN_STATUSES: IPost['status'][] = ['active', 'meeting_scheduled']

function enumFilter<K extends 'status' | 'authorRole' | 'projectStage'>(field: K, value: string): IPost[K] {
  if (!Post.schema.path(field).options.enum.includes(value)) throw makeError('Invalid ' + field, 400)
  return value as IPost[K]
}

function statusCondition(status: string) {
  return status === 'open' ? { $in: OPEN_STATUSES } : enumFilter('status', status)
}

function buildListQuery(filters: PostFilters, readerId: string, isAdmin: boolean): QueryFilter<IPost> {
  const query: QueryFilter<IPost> = {}
  // Domain, location and search each need an $or; collecting them under $and keeps them from overwriting each other.
  const and: QueryFilter<IPost>[] = []

  if (filters.authorId) {
    query.authorId = filters.authorId
    // When scoped to a specific author, allow further filtering by status
    if (filters.status) query.status = statusCondition(filters.status)
  } else if (filters.status) {
    query.status = statusCondition(filters.status)
  } else {
    query.status = { $ne: 'draft' }
  }

  if (filters.domain) {
    // Match any of the post's domains, and treat merged legacy names as the
    // canonical one. Names contain regex characters, e.g. "Intensive Care (ICU)".
    const names = domainFilterVariants(filters.domain).map(name => new RegExp(`^${escapeRegex(name)}$`, 'i'))
    and.push({ $or: [{ domains: { $in: names } }, { domain: { $in: names } }] })
  }
  if (filters.location?.trim()) {
    const loc = new RegExp(escapeRegex(filters.location.trim()), 'i')
    and.push({ $or: [{ city: loc }, { country: loc }] })
  }
  if (filters.search?.trim()) {
    // Partial, case-insensitive match (what users had with in-browser filtering). $text only
    // matches whole words; move to Atlas Search if the collection grows past ~50k posts.
    const text = new RegExp(escapeRegex(filters.search.trim()), 'i')
    const descriptionMatch: QueryFilter<IPost> = isAdmin
      ? { description: text }
      : { description: text, $or: [{ confidentiality: 'public_pitch' }, { authorId: readerId }] }
    and.push({ $or: [
      { title: text }, descriptionMatch, { expertiseRequired: text },
      { authorName: text }, { domains: text }, { domain: text },
    ] })
  }
  if (filters.expertise) query.expertiseRequired = { $regex: escapeRegex(filters.expertise), $options: 'i' }
  if (filters.city) query.city = { $regex: `^${escapeRegex(filters.city)}$`, $options: 'i' }
  if (filters.country) query.country = { $regex: `^${escapeRegex(filters.country)}$`, $options: 'i' }
  if (filters.projectStage) query.projectStage = enumFilter('projectStage', filters.projectStage)
  if (filters.authorRole) query.authorRole = enumFilter('authorRole', filters.authorRole)

  if (and.length) query.$and = and
  return query
}

/** Newest N posts matching the filters are scored; older posts are not ranked by relevance. */
export const RELEVANCE_CANDIDATES = 1000

/** posts are documents, or plain objects with a matchScore when ranked by relevance; the controller only serialises them. */
export interface PostListResult { posts: unknown[]; total: number; page: number; limit: number; pages: number }

/** Marks open posts whose expiry date has passed as expired. */
export async function expireDuePosts(): Promise<number> {
  const result = await Post.updateMany(
    { status: { $in: OPEN_STATUSES }, expiryDate: { $lt: new Date() } },
    { $set: { status: 'expired' } }
  )
  return result.modifiedCount
}

// The hourly cron alone is not enough: a free-tier server sleeps between visitors and
// its timers stop, so posts stayed "open" for hours past their date. Reads catch up
// too, at most once a minute.
const EXPIRY_CHECK_INTERVAL_MS = 60 * 1000
let lastExpiryCheck = 0

export async function expireDuePostsIfStale(): Promise<void> {
  if (Date.now() - lastExpiryCheck < EXPIRY_CHECK_INTERVAL_MS) return
  lastExpiryCheck = Date.now()
  try {
    await expireDuePosts()
  } catch {
    // A failed catch-up must not fail the read; the next one, or the cron, retries.
    lastExpiryCheck = 0
  }
}

export async function dashboardPosts(userId: string) {
  await expireDuePostsIfStale()
  const authorId = new Types.ObjectId(userId)
  const [posts, counts] = await Promise.all([
    Post.find({ authorId }).sort(SORT_SPECS.newest).limit(5),
    Post.aggregate<{ _id: IPost['status']; count: number }>([
      { $match: { authorId } },
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]),
  ])
  const count = (status: IPost['status']) => counts.find(row => row._id === status)?.count ?? 0
  return {
    posts, total: counts.reduce((sum, row) => sum + row.count, 0),
    open: count('active') + count('meeting_scheduled'), drafts: count('draft'),
  }
}

export async function listPosts(
  readerId: string, isAdmin: boolean, filters: PostFilters, page = 1, limit = 20, sort: PostSort = 'newest', viewer?: MatchViewer,
): Promise<PostListResult> {
  await expireDuePostsIfStale()
  const query = buildListQuery(filters, readerId, isAdmin)
  const skip = (page - 1) * limit
  const hasProfile = Boolean(viewer && (viewer.expertiseTags?.length || viewer.city || viewer.country))

  // Two-stage ranking: take a bounded candidate set, score it, then page through the scored list.
  if (sort === 'relevance' && viewer && hasProfile) {
    const candidates = await Post.find(query).sort(SORT_SPECS.newest).limit(RELEVANCE_CANDIDATES)
    const ranked = candidates
      .map(doc => visiblePost(doc, readerId, isAdmin))
      .map(doc => ({ doc, score: matchScore(doc as unknown as MatchablePost, viewer) }))
      .sort((a, b) => b.score - a.score) // stable: equal scores keep newest-first
    const total = ranked.length
    const posts = ranked.slice(skip, skip + limit).map(({ doc, score }) => ({ ...doc, matchScore: score }))
    return { posts, total, page, limit, pages: Math.ceil(total / limit) }
  }

  // Without a profile to match against, "best match" means nothing; newest is the honest fallback.
  const spec = SORT_SPECS[sort === 'relevance' ? 'newest' : sort]
  const [posts, total] = await Promise.all([
    Post.find(query).sort(spec).skip(skip).limit(limit),
    Post.countDocuments(query),
  ])
  return { posts: posts.map(doc => visiblePost(doc, readerId, isAdmin)), total, page, limit, pages: Math.ceil(total / limit) }
}

const UPDATABLE_FIELDS = [
  'title', 'expertiseRequired', 'description',
  'projectStage', 'collaborationType', 'levelOfCommitment', 'confidentiality',
  'city', 'country', 'expiryDate',
] as const

type UpdatableField = typeof UPDATABLE_FIELDS[number]

export async function updatePost(id: string, requesterId: string, isAdmin: boolean, data: Partial<IPost>) {
  const post = await Post.findById(id)
  if (!post) throw makeError('Post not found', 404)
  if (!isAdmin && post.authorId.toString() !== requesterId) throw makeError('Forbidden', 403)

  if ('domains' in data || 'domain' in data) {
    const domains = resolveDomains(data.domains, data.domain)
    post.set('domains', domains)
    post.set('domain', domains[0])
  }
  for (const field of UPDATABLE_FIELDS) {
    if (field in data) post.set(field, data[field as UpdatableField])
  }
  await post.save()
  return post
}

async function notifySavedSearchSubscribers(post: IPost) {
  const domains = postDomains(post)
  const searches = await SavedSearch.find({ userId: { $ne: post.authorId } }).lean()

  await Promise.all(searches.map(async (search) => {
    const f = search.filters
    if (f.domain) {
      const wanted = domainFilterVariants(f.domain).map(name => name.toLowerCase())
      if (!domains.some(domain => wanted.includes(domain.toLowerCase()))) return
    }
    if (f.projectStage && f.projectStage !== post.projectStage) return
    if (f.authorRole && f.authorRole !== post.authorRole) return
    if (f.country && post.country.toLowerCase() !== f.country.toLowerCase()) return
    if (f.expertise && !post.expertiseRequired.toLowerCase().includes(f.expertise.toLowerCase())) return
    if (f.search) {
      const hay = [post.title, post.confidentiality === 'public_pitch' ? post.description : '', post.expertiseRequired, ...domains].join(' ').toLowerCase()
      if (!hay.includes(f.search.toLowerCase())) return
    }
    pushNotification({
      userId: search.userId.toString(),
      type: 'interest_received',
      contentKey: 'saved_search_match',
      metadata: { searchName: search.name, postTitle: post.title },
      title: 'Kayıtlı aramanızla eşleşen yeni ilan',
      body: `"${search.name}" — ${post.title}`,
      linkTo: `/posts/${post.id}`,
    }).catch(() => {})
  }))
}

export async function publishPost(id: string, requesterId: string) {
  const post = await Post.findById(id)
  if (!post) throw makeError('Post not found', 404)
  if (post.authorId.toString() !== requesterId) throw makeError('Forbidden', 403)

  post.status = 'active'
  await post.save()
  notifySavedSearchSubscribers(post).catch(() => {})
  return post
}

/** Meetings that actually took place or have a time agreed: the people the author may have partnered with. */
const PARTNER_MEETING_STATUSES = ['confirmed', 'completed'] as const

/**
 * The people the author met through this post, one entry each, for the "who did you
 * partner with?" choice when marking it Partner Found.
 */
export async function partnerCandidates(id: string, requesterId: string) {
  const post = await Post.findById(id).select('authorId')
  if (!post) throw makeError('Post not found', 404)
  if (post.authorId.toString() !== requesterId) throw makeError('Forbidden', 403)

  const meetings = await Meeting.find({ postId: id, status: { $in: PARTNER_MEETING_STATUSES } })
    .select('requesterId requesterName updatedAt')
    .sort({ updatedAt: -1 })
    .lean()
  const seen = new Set<string>()
  const candidates: { id: string; name: string }[] = []
  for (const meeting of meetings) {
    const userId = meeting.requesterId.toString()
    if (seen.has(userId) || userId === requesterId) continue
    seen.add(userId)
    candidates.push({ id: userId, name: meeting.requesterName })
  }
  return candidates
}

export interface PartnerChoice {
  /** A person the author met through this post. */
  partnerId?: unknown
  /** The partner is not on the platform, or did not meet through this post. */
  external?: unknown
  /** Optional name for an external partner. */
  partnerName?: unknown
}

const PARTNER_NAME_MAX = 100

async function resolvePartner(postId: string, authorId: string, choice: PartnerChoice | undefined) {
  if (!choice || (choice.partnerId === undefined && choice.external === undefined)) return null
  if (choice.external === true) {
    const name = typeof choice.partnerName === 'string' ? choice.partnerName.trim() : ''
    if (name.length > PARTNER_NAME_MAX) throw makeError('Partner name is too long', 400)
    return { partnerIsExternal: true, partnerName: name || undefined }
  }
  if (typeof choice.partnerId !== 'string' || !Types.ObjectId.isValid(choice.partnerId)) {
    throw makeError('Choose who you partnered with', 400)
  }
  const candidate = (await partnerCandidates(postId, authorId)).find(c => c.id === choice.partnerId)
  if (!candidate) throw makeError('Choose someone you met through this post', 400)
  return { partnerId: new Types.ObjectId(candidate.id), partnerName: candidate.name, partnerIsExternal: false }
}

export async function markPartnerFound(id: string, requesterId: string, choice?: PartnerChoice) {
  const post = await Post.findById(id)
  if (!post) throw makeError('Post not found', 404)
  if (post.authorId.toString() !== requesterId) throw makeError('Forbidden', 403)
  if (!['active', 'meeting_scheduled', 'expired'].includes(post.status)) {
    throw makeError('Only a published post can be marked as Partner Found', 400)
  }
  // Older clients send no choice; the post is then closed without a recorded partner.
  const partner = await resolvePartner(id, requesterId, choice)

  post.status = 'partner_found'
  await post.save()
  const unset: Record<string, 1> = { checkInReminderSentAt: 1 }
  if (!partner?.partnerId) unset.partnerId = 1
  if (!partner?.partnerName) unset.partnerName = 1
  if (!partner) unset.partnerIsExternal = 1
  const set: Record<string, unknown> = { partnerFoundAt: new Date() }
  if (partner) {
    for (const [key, value] of Object.entries(partner)) if (value !== undefined) set[key] = value
  }
  await Post.updateOne({ _id: id }, { $set: set, $unset: unset })

  // Close requests still waiting on the owner and tell each requester. A meeting
  // that already has a confirmed time is left alone — it is often the very
  // meeting with the partner who was found, and the owner can still cancel it.
  const openRequests = await Meeting.find({
    postId: id,
    status: { $in: ['pending', 'time_proposed'] },
  })
  await Promise.all(openRequests.map(async (meeting) => {
    meeting.status = 'cancelled'
    await meeting.save()
    pushNotification({
      userId: meeting.requesterId.toString(),
      type: 'partner_found',
      contentKey: 'partner_found',
      metadata: { postTitle: post.title },
      title: 'İşbirliği tamamlandı',
      body: `"${post.title}" için zaten bir işbirliği ortağı bulundu.`,
      linkTo: `/posts/${id}`,
    }).catch(() => {})
  }))

  return post
}

/**
 * Undoes "Partner Found". Requests that were closed stay closed; the post simply
 * accepts new ones again. An expired post needs a new future expiry date.
 */
export async function reopenPost(id: string, requesterId: string, newExpiryDate?: unknown) {
  const post = await Post.findById(id)
  if (!post) throw makeError('Post not found', 404)
  if (post.authorId.toString() !== requesterId) throw makeError('Forbidden', 403)
  if (post.status !== 'partner_found') throw makeError('Only a post marked as Partner Found can be reopened', 400)

  if (newExpiryDate !== undefined) {
    const parsed = typeof newExpiryDate === 'string' ? new Date(newExpiryDate) : new Date(NaN)
    if (Number.isNaN(parsed.getTime()) || parsed <= new Date()) {
      throw makeError('expiryDate must be a valid future date', 400)
    }
    post.expiryDate = parsed
  }
  if (post.expiryDate <= new Date()) {
    throw makeError('This post has expired. Choose a new expiry date to reopen it.', 400)
  }

  const scheduled = await Meeting.exists({ postId: id, status: 'confirmed' })
  post.status = scheduled ? 'meeting_scheduled' : 'active'
  await post.save()
  // The partner choice belongs to the closing that was undone. Feedback already given stays.
  await Post.updateOne({ _id: id }, {
    $unset: { partnerId: 1, partnerName: 1, partnerIsExternal: 1, partnerFoundAt: 1, checkInReminderSentAt: 1 },
  })
  return post
}

export async function expressInterest(id: string, requesterId: string, requesterName: string) {
  const post = await Post.findById(id)
  if (!post) throw makeError('Post not found', 404)
  if (post.status !== 'active') throw makeError('Post is not accepting interest', 400)
  if (post.authorId.toString() === requesterId) throw makeError('Cannot express interest in your own post', 400)

  // $addToSet prevents duplicates; only increment count when user is newly added
  const updated = await Post.findOneAndUpdate(
    { _id: id, interestedUserIds: { $ne: new Types.ObjectId(requesterId) } },
    { $addToSet: { interestedUserIds: requesterId }, $inc: { interestCount: 1 } },
    { returnDocument: 'after' }
  )

  // null means user already expressed interest — return unchanged post
  if (!updated) return visiblePost(post, requesterId)

  pushNotification({
    userId: post.authorId.toString(),
    type: 'interest_received',
    contentKey: 'post_interest_received',
    metadata: { actorName: requesterName, postTitle: post.title },
    title: 'Yeni ilgi',
    body: `${requesterName} "${post.title}" postunuza ilgi gösterdi.`,
    linkTo: `/posts/${id}`,
  }).catch(() => {})

  return visiblePost(updated, requesterId)
}

export async function deletePost(id: string, requesterId: string, isAdmin: boolean) {
  const post = await Post.findById(id)
  if (!post) throw makeError('Post not found', 404)
  if (!isAdmin && post.authorId.toString() !== requesterId) throw makeError('Forbidden', 403)

  await post.deleteOne()
  await CollaborationFeedback.deleteMany({ postId: id })
}

// Yalnızca sayacı artır — durum değişikliği meetingService tarafından yönetilir
export async function incrementMeetingCount(postId: string) {
  await Post.findByIdAndUpdate(postId, { $inc: { meetingCount: 1 } })
}

// Mevcut meeting'lere bakarak post durumunu hesaplar ve günceller
export async function recomputePostStatus(postId: string) {
  const post = await Post.findById(postId)
  if (!post) return
  // Terminal durumları ve taslakları değiştirme
  if (post.status === 'partner_found' || post.status === 'expired' || post.status === 'draft') return

  const active = await Meeting.exists({
    postId,
    status: 'confirmed',
  })

  if (active) {
    post.status = 'meeting_scheduled'
  } else if (post.status === 'meeting_scheduled') {
    // Onaylı meeting kalmadıysa active'e geri dön
    post.status = 'active'
  }
  await post.save()
}
