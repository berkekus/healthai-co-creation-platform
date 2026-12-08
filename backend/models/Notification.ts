import { Schema, model, Document, Types } from 'mongoose'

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

export interface INotification extends Document {
  userId: Types.ObjectId
  type: NotificationType
  title: string
  body: string
  contentKey?: string
  metadata?: Record<string, string>
  isRead: boolean
  linkTo?: string
  createdAt: Date
  updatedAt: Date
}

const NotificationSchema = new Schema<INotification>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    type: {
      type: String,
      enum: [
        'meeting_request',
        'meeting_accepted',
        'meeting_declined',
        'meeting_cancelled',
        'meeting_completed',
        'post_closed',
        'post_status_changed',
        'partner_found',
        'interest_received',
        'account_activity',
        'new_message',
        'new_comment',
        'feedback_reminder',
      ],
      required: true,
    },
    title: { type: String, required: true, trim: true },
    body: { type: String, required: true, trim: true },
    // Keep the message data separate from its display language. This lets the
    // client render the same notification in the user's selected language.
    contentKey: { type: String, trim: true },
    metadata: { type: Schema.Types.Mixed },
    isRead: { type: Boolean, default: false },
    linkTo: { type: String },
  },
  {
    timestamps: true,
    toJSON: {
      virtuals: true,
      transform: (_doc, ret) => { Reflect.deleteProperty(ret, '__v'); return ret },
    },
  }
)

NotificationSchema.index({ userId: 1, isRead: 1 })

export default model<INotification>('Notification', NotificationSchema)
