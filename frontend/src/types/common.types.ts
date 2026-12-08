export type NotificationType =
  | 'meeting_request'
  | 'meeting_accepted'
  | 'meeting_declined'
  | 'meeting_cancelled'
  | 'meeting_completed'
  | 'post_closed'
  | 'post_status_changed'
  | 'partner_found'
  | 'interest_received'
  | 'account_activity'
  | 'new_message'
  | 'new_comment'
  | 'feedback_reminder'

export interface Notification {
  id: string
  userId: string
  type: NotificationType
  title: string
  body: string
  contentKey?: string
  metadata?: Record<string, string>
  isRead: boolean
  createdAt: string
  linkTo?: string
}

export interface ActivityLog {
  id: string
  timestamp: string
  userId: string
  userEmail: string
  role: string
  action: string
  targetEntityId?: string
  result: 'success' | 'failure'
  ipAddress?: string
}

export type ApiResponse<T> = {
  data: T
  success: boolean
  message?: string
}
