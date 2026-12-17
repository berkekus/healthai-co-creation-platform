import Notification, { NotificationType } from '../models/Notification'
import User, { INotifPrefs } from '../models/User'
import { makeError } from '../utils/AppError'

// The profile switch that controls each kind of notice. null is always delivered:
// a password change must reach its owner, and comments have no switch.
const SWITCH_FOR: Record<NotificationType, keyof INotifPrefs | null> = {
  meeting_request: 'meetingRequests',
  meeting_accepted: 'meetingUpdates',
  meeting_declined: 'meetingUpdates',
  meeting_cancelled: 'meetingUpdates',
  meeting_completed: 'meetingUpdates',
  partner_found: 'meetingUpdates', // it closes the reader's own meeting request
  interest_received: 'interestReceived',
  post_closed: 'adminMessages',
  post_status_changed: 'adminMessages',
  new_message: 'messages',
  feedback_reminder: 'checkIns',
  new_comment: null,
  account_activity: null,
}

/** Stores a notice, unless its recipient switched that kind off; then it returns null. */
export async function pushNotification(data: {
  userId: string
  type: NotificationType
  title: string
  body: string
  contentKey?: string
  metadata?: Record<string, string>
  linkTo?: string
  /**
   * While the recipient has not read an earlier notice of this kind about the same page
   * (`linkTo`), update that one instead of adding another. A burst of comments or chat
   * messages then leaves one notice, not hundreds.
   */
  collapse?: boolean
}) {
  const { collapse, ...notice } = data
  // A saved-search alert was asked for by saving the search; deleting the search stops it.
  const pref = notice.contentKey === 'saved_search_match' ? null : SWITCH_FOR[notice.type]
  if (pref) {
    const recipient = await User.findById(notice.userId).select('notifPrefs').lean()
    if (recipient?.notifPrefs?.[pref] === false) return null
  }
  if (collapse && notice.linkTo) {
    const earlier = await Notification.findOneAndUpdate(
      { userId: notice.userId, type: notice.type, contentKey: notice.contentKey, linkTo: notice.linkTo, isRead: false },
      { $set: { title: notice.title, body: notice.body, metadata: notice.metadata } },
      { sort: { createdAt: -1 }, returnDocument: 'after' },
    )
    if (earlier) return earlier
  }
  return Notification.create({ ...notice, isRead: false })
}

export async function getNotificationsByUser(
  userId: string,
  opts: { page?: number; limit?: number; isRead?: boolean } = {}
) {
  const { page = 1, limit = 20, isRead } = opts
  const query: Record<string, unknown> = { userId }
  if (isRead !== undefined) query.isRead = isRead

  const skip = (page - 1) * limit
  const [notifications, total] = await Promise.all([
    Notification.find(query).sort({ createdAt: -1 }).skip(skip).limit(limit),
    Notification.countDocuments(query),
  ])
  return { notifications, total, page, limit, pages: Math.ceil(total / limit) }
}

export async function markRead(id: string, userId: string) {
  const notification = await Notification.findOneAndUpdate(
    { _id: id, userId },
    { isRead: true },
    { returnDocument: 'after' }
  )
  if (!notification) throw makeError('Notification not found', 404)
  return notification
}

export async function markAllRead(userId: string) {
  await Notification.updateMany({ userId, isRead: false }, { isRead: true })
}

export async function getUnreadCount(userId: string): Promise<number> {
  return Notification.countDocuments({ userId, isRead: false })
}

export async function deleteNotification(id: string, userId: string) {
  const notification = await Notification.findOneAndDelete({ _id: id, userId })
  if (!notification) throw makeError('Notification not found', 404)
  return notification
}

export async function deleteAllNotifications(userId: string) {
  await Notification.deleteMany({ userId })
}
