import jwt from 'jsonwebtoken'
import crypto from 'crypto'
import mongoose from 'mongoose'
import User, { IUser } from '../models/User'
import Post from '../models/Post'
import Meeting from '../models/Meeting'
import Notification from '../models/Notification'
import Avatar from '../models/Avatar'
import CollaborationFeedback from '../models/CollaborationFeedback'
import { sendVerificationEmail, sendAccountDeletedEmail, sendPasswordResetEmail } from './emailService'
import { pushNotification } from './notificationService'
import { deleteAvatarFile } from '../middleware/uploadMiddleware'
import { makeError } from '../utils/AppError'
import { hashPassword, verifyPassword } from '../utils/passwordHash'
import { normalizeProfessionalFields } from '../utils/profileFields'
import { escapeRegex } from '../constants/domains'
import { emailDomainAcceptsMail } from '../utils/emailDomain'
import { withSharedEmailsOnly } from '../utils/meetingEmails'
import { TERMS_VERSION } from '../constants/terms'
import { takeFromDailyBudget } from '../models/DailyCounter'
import logger from '../src/logger'
const VERIFY_TOKEN_TTL_MS = 24 * 60 * 60 * 1000 // 24 hours

function generateVerifyToken(): string {
  return crypto.randomBytes(32).toString('hex')
}

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex')
}

// How many earlier, still-unexpired links keep working after a new one is sent.
const MAX_PREVIOUS_VERIFY_TOKENS = 4

/**
 * Gives the user a fresh verification link and returns its raw token. The link
 * it replaces keeps working until it expires: verification emails can arrive
 * late, and people who asked for a second one often click the first.
 */
function issueVerifyToken(user: IUser): string {
  const now = new Date()
  const previous = (user.previousVerifyTokens ?? []).filter(t => t.expires > now)
  if (user.verifyToken && user.verifyTokenExpires && user.verifyTokenExpires > now) {
    previous.push({ hash: user.verifyToken, expires: user.verifyTokenExpires })
  }
  user.previousVerifyTokens = previous.slice(-MAX_PREVIOUS_VERIFY_TOKENS)

  const rawToken = generateVerifyToken()
  user.verifyToken = hashToken(rawToken)
  user.verifyTokenExpires = new Date(now.getTime() + VERIFY_TOKEN_TTL_MS)
  return rawToken
}

function signToken(user: IUser): string {
  return jwt.sign(
    { id: user.id as string, role: user.role, tokenVersion: user.tokenVersion ?? 0 },
    process.env.JWT_SECRET as string,
    { expiresIn: (process.env.JWT_EXPIRES_IN ?? '7d') as jwt.SignOptions['expiresIn'] }
  )
}

function sanitize(user: IUser) {
  return {
    id: user.id as string,
    name: user.name,
    email: user.email,
    role: user.role,
    institution: user.institution,
    city: user.city,
    country: user.country,
    bio: user.bio,
    avatarUrl: user.avatarUrl,
    expertiseTags: user.expertiseTags,
    position: user.position,
    department: user.department,
    orcid: user.orcid,
    institutionWebsite: user.institutionWebsite,
    contactEmail: user.contactEmail,
    linkedinUrl: user.linkedinUrl,
    githubId: user.githubId,
    githubUsername: user.githubUsername,
    linkedinId: user.linkedinId,
    notifPrefs: user.notifPrefs,
    termsAccepted: user.termsAcceptedVersion === TERMS_VERSION,
    isVerified: user.isVerified,
    isSuspended: user.isSuspended,
    lastActive: user.lastActive,
    createdAt: user.createdAt,
  }
}

function publicSanitize(user: IUser) {
  return {
    id: user.id as string,
    name: user.name,
    role: user.role,
    institution: user.institution,
    city: user.city,
    country: user.country,
    bio: user.bio,
    avatarUrl: user.avatarUrl,
    expertiseTags: user.expertiseTags,
    position: user.position,
    department: user.department,
    orcid: user.orcid,
    institutionWebsite: user.institutionWebsite,
    contactEmail: user.contactEmail,
    linkedinUrl: user.linkedinUrl,
    lastActive: user.lastActive,
    createdAt: user.createdAt,
  }
}

export async function registerUser(data: {
  name: string
  email: string
  password: string
  role: IUser['role']
  institution: string
  city: string
  country: string
}) {
  const existing = await User.findOne({ email: data.email.toLowerCase() })
  if (existing?.isVerified) throw makeError('Email already registered', 409)
  if (existing) {
    // A registration was started but never verified (expired link, lost email).
    // Send a fresh link instead of blocking the person. The pending account's
    // password and details stay untouched: nothing yet proves the caller owns
    // this inbox, so letting a second registration overwrite them would let a
    // stranger plant a password on someone else's pending account.
    await sendAnotherVerification(existing)
    return { email: existing.email, requiresVerification: true, pendingVerification: true }
  }

  if (!(await emailDomainAcceptsMail(data.email))) {
    throw makeError('This email domain does not appear to exist. Please check the address for typos.', 422)
  }

  const hashed = await hashPassword(data.password)
  const user = new User({ ...data, password: hashed, isVerified: false })
  const rawToken = issueVerifyToken(user)
  await user.save()

  await sendVerificationEmail(user.email, rawToken, user.name)

  return { user: sanitize(user), requiresVerification: true }
}

export async function verifyEmail(token: string, password: unknown) {
  const hash = hashToken(token)
  const now = new Date()
  const user = await User.findOne({
    $or: [
      { verifyToken: hash, verifyTokenExpires: { $gt: now } },
      { previousVerifyTokens: { $elemMatch: { hash, expires: { $gt: now } } } },
    ],
  }).select('+password')
  if (!user) throw makeError('This verification link is invalid or has expired', 400)
  // The links are kept until they expire, so opening one again (a second click,
  // a mail scanner that got there first) explains itself instead of failing.
  // It does not sign anyone in a second time.
  if (user.isVerified) throw makeError('This email address is already verified', 409)

  // The inbox owner must also know the password set during registration.
  if (typeof password !== 'string' || !password || !await verifyPassword(password, user.password)) {
    throw makeError('Confirm the registration password or reset it by email', 422)
  }
  const verified = await User.findOneAndUpdate(
    { _id: user._id, isVerified: false, password: user.password },
    { $set: { isVerified: true } },
    { returnDocument: 'after' },
  )
  if (!verified) throw makeError('This email address is already verified', 409)
  return { user: sanitize(verified), token: signToken(verified) }
}

// Repeated verification mails. The mail provider allows only so many mails a day for the
// whole site, so a repeat is refused quietly once an account or the site has had its share.
const VERIFY_RESEND_COOLDOWN_MS = 2 * 60 * 1000
// Links live for 24 hours, so the links still alive are the ones sent in the last 24 hours.
const MAX_VERIFY_MAILS_PER_ACCOUNT_PER_DAY = 3
const DEFAULT_VERIFY_RESENDS_PER_DAY = 30

function verifyResendsPerDay(): number {
  const configured = Number(process.env.VERIFY_RESEND_DAILY_LIMIT)
  return Number.isInteger(configured) && configured >= 0 ? configured : DEFAULT_VERIFY_RESENDS_PER_DAY
}

/** Sends a new link unless this account had one moments ago or has had its share today. */
async function sendAnotherVerification(user: IUser, { byAdmin = false } = {}): Promise<boolean> {
  if (!byAdmin) {
    const now = Date.now()
    const lastSentAt = user.verifyTokenExpires ? user.verifyTokenExpires.getTime() - VERIFY_TOKEN_TTL_MS : 0
    if (now - lastSentAt < VERIFY_RESEND_COOLDOWN_MS) return false
    const linksAlive = [...(user.previousVerifyTokens ?? []).map(t => t.expires), user.verifyTokenExpires]
      .filter(expires => expires && expires.getTime() > now).length
    if (linksAlive >= MAX_VERIFY_MAILS_PER_ACCOUNT_PER_DAY) return false
    if (!await takeFromDailyBudget('verification-resend', verifyResendsPerDay())) {
      logger.warn('Daily budget for repeated verification mails is used up')
      return false
    }
  }
  const rawToken = issueVerifyToken(user)
  await user.save()
  await sendVerificationEmail(user.email, rawToken, user.name)
  return true
}

export async function resendVerification(email: string) {
  // Same outcome for an unknown, a verified and an unverified address: the caller must not
  // be able to tell them apart.
  const user = await User.findOne({ email: email.toLowerCase() })
  if (!user || user.isVerified) return
  await sendAnotherVerification(user)
}

/** An admin re-sending the link from the pending-verification list; not counted against the limits. */
export async function resendVerificationForUser(userId: string) {
  const user = mongoose.isValidObjectId(userId) ? await User.findById(userId) : null
  if (!user) throw makeError('User not found', 404)
  if (user.isVerified) throw makeError('Account is already verified', 400)
  await sendAnotherVerification(user, { byAdmin: true })
}

export async function loginUser(email: string, password: string) {
  const user = await User.findOne({ email: email.toLowerCase() }).select('+password')
  if (!user) throw makeError('Invalid credentials', 401)

  if (user.isSuspended) throw makeError('Account suspended', 403)

  const match = await verifyPassword(password, user.password)
  if (!match) throw makeError('Invalid credentials', 401)

  if (!user.isVerified) throw makeError('Email not verified. Please check your inbox or request a new verification link.', 403)

  user.lastActive = new Date()
  await user.save()

  const token = signToken(user)
  return { user: sanitize(user), token }
}

/**
 * Records that the user accepted the current Terms of Use. The client names the version it showed, so a
 * page left open across a new version cannot accept text the user never saw. Accepting again (a second
 * tab) keeps the first date; `recorded` tells the caller whether anything changed.
 */
export async function acceptTerms(userId: string, version: unknown) {
  if (version !== TERMS_VERSION) throw makeError('These terms are out of date. Please reload the page.', 409)
  const updated = await User.findOneAndUpdate(
    { _id: userId, termsAcceptedVersion: { $ne: TERMS_VERSION } },
    { $set: { termsAcceptedVersion: TERMS_VERSION, termsAcceptedAt: new Date() } },
    { returnDocument: 'after' },
  )
  if (updated) return { user: sanitize(updated), recorded: true }
  return { user: await getUserById(userId), recorded: false }
}

export async function updateNotifPrefs(
  userId: string,
  prefs: Partial<IUser['notifPrefs']>
) {
  const update: Record<string, unknown> = {}
  const allowed: (keyof IUser['notifPrefs'])[] = ['meetingRequests', 'meetingUpdates', 'interestReceived', 'adminMessages', 'messages', 'weeklyDigest', 'checkIns']
  for (const key of allowed) {
    if (typeof prefs[key] === 'boolean') update[`notifPrefs.${key}`] = prefs[key]
  }
  const user = await User.findByIdAndUpdate(userId, { $set: update }, { returnDocument: 'after' })
  if (!user) throw makeError('User not found', 404)
  return sanitize(user)
}

export async function updateUserProfile(
  userId: string,
  data: Partial<Pick<IUser, 'name' | 'institution' | 'city' | 'country' | 'bio' | 'avatarUrl' | 'expertiseTags'>>,
  professional: Record<string, unknown> = {},
) {
  const { set, unset } = normalizeProfessionalFields(professional)
  const defined = Object.fromEntries(Object.entries(data).filter(([, value]) => value !== undefined))
  const update: Record<string, unknown> = { $set: { ...defined, ...set } }
  if (unset.length) update.$unset = Object.fromEntries(unset.map(field => [field, 1]))
  const user = await User.findByIdAndUpdate(
    userId,
    update,
    { returnDocument: 'after', runValidators: true }
  )
  if (!user) throw makeError('User not found', 404)
  return sanitize(user)
}

export async function getUserById(userId: string) {
  const user = await User.findById(userId)
  if (!user) throw makeError('User not found', 404)
  return sanitize(user)
}

export async function getPublicUserById(userId: string) {
  const user = await User.findById(userId)
  if (!user) throw makeError('User not found', 404)
  return publicSanitize(user)
}

export async function getAllUsers(opts: {
  role?: string
  search?: string
  isVerified?: string
  /** The admin Users tab lists members only. */
  excludeAdmins?: boolean
  page?: number
  limit?: number
}) {
  const { role, search, isVerified, excludeAdmins, page = 1, limit = 20 } = opts
  const query: Record<string, unknown> = {}

  if (role) query.role = role
  else if (excludeAdmins) query.role = { $ne: 'admin' }
  if (isVerified === 'false') query.isVerified = false
  if (isVerified === 'true') query.isVerified = true
  if (search?.trim()) {
    // Literal, case-insensitive text: the input never runs as a regex.
    const text = new RegExp(escapeRegex(search.trim()), 'i')
    query.$or = [{ name: text }, { email: text }, { institution: text }]
  }

  const skip = (page - 1) * limit
  const [users, total] = await Promise.all([
    User.find(query).sort({ createdAt: -1 }).skip(skip).limit(limit),
    User.countDocuments(query),
  ])

  return {
    users: users.map(sanitize),
    total,
    page,
    limit,
    pages: Math.ceil(total / limit),
  }
}

export async function changePassword(userId: string, oldPassword: string, newPassword: string) {
  if (newPassword.length < 8) throw makeError('Password must be at least 8 characters', 400)

  const user = await User.findById(userId).select('+password')
  if (!user) throw makeError('User not found', 404)

  const match = await verifyPassword(oldPassword, user.password)
  if (!match) throw makeError('Current password is incorrect', 400)

  user.password = await hashPassword(newPassword)
  user.passwordChangedAt = new Date()
  user.tokenVersion = (user.tokenVersion ?? 0) + 1
  await user.save()

  pushNotification({
    userId: user.id as string,
    type: 'account_activity',
    contentKey: 'password_changed',
    metadata: {},
    title: 'Şifre değiştirildi',
    body: 'Hesabınızın şifresi başarıyla değiştirildi. Bu işlemi siz yapmadıysanız hemen destek ekibiyle iletişime geçin.',
  }).catch(() => {})
}

export async function exportUserData(userId: string) {
  const [user, posts, meetings, logs] = await Promise.all([
    User.findById(userId).lean(),
    Post.find({ authorId: userId }).lean(),
    Meeting.find({ $or: [{ requesterId: userId }, { ownerId: userId }] }).lean(),
    (await import('./logService')).getLogs({ userId, limit: 200 }),
  ])
  if (!user) throw makeError('User not found', 404)

  const {
    password: _pw, verifyToken: _vt, verifyTokenExpires: _vte,
    resetToken: _rt, resetTokenExpires: _rte, previousVerifyTokens: _prior, ...safeUser
  } = user
  return {
    exportedAt: new Date().toISOString(),
    gdprNote: 'Exported per GDPR Article 20 — Right to Data Portability.',
    profile: safeUser,
    posts,
    // The other side's address belongs in the export only once it was shared with this user.
    meetings: meetings.map(withSharedEmailsOnly),
    auditLogs: logs.logs,
  }
}

async function cascadeDeleteUser(
  userId: string,
  notifyBody: string,
  session: mongoose.ClientSession
) {
  const activeMeetings = await Meeting.find(
    { $or: [{ requesterId: userId }, { ownerId: userId }], status: { $in: ['pending', 'time_proposed', 'confirmed'] } },
    null,
    { session }
  )

  const cancellationNotifications: Array<Parameters<typeof pushNotification>[0]> = []

  // MongoDB does not support parallel operations on the same transaction
  // session. Keep these writes sequential so the transaction can be retried
  // safely by withTransaction().
  for (const m of activeMeetings) {
    m.status = 'cancelled'
    await m.save({ session })
    const otherUserId = m.requesterId.toString() === userId ? m.ownerId.toString() : m.requesterId.toString()
    cancellationNotifications.push({
      userId: otherUserId,
      type: 'meeting_cancelled',
      contentKey: 'meeting_cancelled_account_deleted',
      metadata: { postTitle: m.postTitle },
      title: 'Toplantı iptal edildi',
      body: notifyBody.replace('{title}', m.postTitle),
      linkTo: '/meetings',
    })
  }

  await Meeting.updateMany(
    { requesterId: userId },
    { $set: { requesterName: 'Deleted user', requesterEmail: '' } },
    { session }
  )
  await Meeting.updateMany(
    { ownerId: userId },
    { $set: { ownerName: 'Deleted user', ownerEmail: '' } },
    { session }
  )
  // Check-ins are personal data: the person's own answers go, and so do the answers
  // others gave on the posts that are deleted with this account.
  const ownPostIds = await Post.find({ authorId: userId }, { _id: 1 }, { session }).distinct('_id')
  await CollaborationFeedback.deleteMany(
    { $or: [{ respondentId: userId }, { postId: { $in: ownPostIds } }] },
    { session },
  )
  await Post.updateMany(
    { partnerId: userId },
    { $set: { partnerName: 'Deleted user' }, $unset: { partnerId: 1 } },
    { session },
  )
  await Post.deleteMany({ authorId: userId }, { session })
  await Notification.deleteMany({ userId }, { session })
  await Avatar.deleteMany({ userId }, { session })

  // Use a fresh model query instead of reusing a document instance across a
  // possible transaction retry. Mongoose document.deleteOne() marks the
  // instance as deleted and may skip a later retry.
  const deletion = await User.deleteOne({ _id: userId }, { session })
  if (deletion.deletedCount !== 1) {
    throw makeError('Account could not be deleted. Please try again.', 409)
  }

  return cancellationNotifications
}

export async function deleteAccount(userId: string, password: string) {
  const user = await User.findById(userId).select('+password')
  if (!user) throw makeError('User not found', 404)

  const match = await verifyPassword(password, user.password)
  // This is a failed confirmation inside an authenticated request, not an
  // invalid JWT. Returning 400 prevents the client from ending the session.
  if (!match) throw makeError('Incorrect password', 400)

  const { email: userEmail, name: userName, avatarUrl } = user

  const session = await mongoose.startSession()
  let cancellationNotifications: Array<Parameters<typeof pushNotification>[0]> = []
  try {
    await session.withTransaction(async () => {
      cancellationNotifications = await cascadeDeleteUser(
        userId,
        'Karşı taraf hesabını sildiği için "{title}" görüşmesi iptal edildi.',
        session
      )
    })
  } finally {
    await session.endSession()
  }

  // The account is already gone; a failed notice must not turn that into an error.
  await Promise.allSettled(cancellationNotifications.map(notification => pushNotification(notification)))

  if (avatarUrl?.startsWith('/uploads/')) deleteAvatarFile(avatarUrl)

  await sendAccountDeletedEmail(userEmail, userName, userId).catch((err) => {
    logger.error({ err }, 'Failed to send account deletion email')
  })

  return { email: userEmail, name: userName }
}

export async function deleteUserByAdmin(userId: string) {
  const user = await User.findById(userId)
  if (!user) throw makeError('User not found', 404)
  if (user.role === 'admin') throw makeError('Cannot delete another admin account', 403)

  const { email, name, avatarUrl } = user

  const session = await mongoose.startSession()
  let cancellationNotifications: Array<Parameters<typeof pushNotification>[0]> = []
  try {
    await session.withTransaction(async () => {
      cancellationNotifications = await cascadeDeleteUser(
        userId,
        'Karşı taraf hesabı silindiği için "{title}" görüşmesi iptal edildi.',
        session
      )
    })
  } finally {
    await session.endSession()
  }

  // The account is already gone; a failed notice must not turn that into an error.
  await Promise.allSettled(cancellationNotifications.map(notification => pushNotification(notification)))

  if (avatarUrl?.startsWith('/uploads/')) deleteAvatarFile(avatarUrl)

  return { email, name }
}

export async function setSuspended(userId: string, isSuspended: boolean) {
  const user = await User.findByIdAndUpdate(
    userId,
    { $set: { isSuspended } },
    { returnDocument: 'after' }
  )
  if (!user) throw makeError('User not found', 404)
  return sanitize(user)
}

const RESET_TOKEN_TTL_MS = 60 * 60 * 1000 // 1 hour

export async function forgotPassword(email: string) {
  const user = await User.findOne({ email: email.toLowerCase() })
  // Silently succeed — don't reveal whether email is registered. Unverified
  // accounts are included: someone who forgot the password they registered
  // with would otherwise have no way back in.
  if (!user) return

  const rawToken = generateVerifyToken()
  user.resetToken = hashToken(rawToken)
  user.resetTokenExpires = new Date(Date.now() + RESET_TOKEN_TTL_MS)
  await user.save()

  await sendPasswordResetEmail(user.email, rawToken, user.name).catch((err) => {
    logger.error({ err }, 'Failed to send password reset email')
  })
}

export async function resetPassword(token: string, newPassword: string) {
  if (newPassword.length < 8) throw makeError('Password must be at least 8 characters', 400)

  const user = await User.findOne({
    resetToken: hashToken(token),
    resetTokenExpires: { $gt: new Date() },
  }).select('+password')
  if (!user) throw makeError('Invalid or expired password reset token', 400)

  user.password = await hashPassword(newPassword)
  user.passwordChangedAt = new Date()
  user.tokenVersion = (user.tokenVersion ?? 0) + 1
  user.resetToken = undefined
  user.resetTokenExpires = undefined
  // The reset link was delivered to this inbox, which proves ownership just as
  // the verification link would have.
  if (!user.isVerified) {
    user.isVerified = true
    user.verifyToken = undefined
    user.verifyTokenExpires = undefined
  }
  await user.save()

  pushNotification({
    userId: user.id as string,
    type: 'account_activity',
    contentKey: 'password_reset',
    metadata: {},
    title: 'Şifre sıfırlandı',
    body: 'Hesabınızın şifresi başarıyla sıfırlandı. Bu işlemi siz yapmadıysanız hemen destek ekibiyle iletişime geçin.',
  }).catch(() => {})

  return sanitize(user)
}
