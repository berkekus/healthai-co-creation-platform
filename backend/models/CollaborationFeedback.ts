import { Schema, model, Document, Types } from 'mongoose'

export type FeedbackStatus = 'submitted' | 'skipped'
export type MeetingHappened = 'yes' | 'no' | 'scheduled'
export type CollaborationFormed = 'yes' | 'no' | 'discussing'
export type StoryStatus = 'pending' | 'approved' | 'rejected'

export const FEEDBACK_COMMENT_MAX = 200

/**
 * One participant's check-in on a collaboration marked Partner Found: the post's author
 * and, when the partner is on the platform, the partner each have at most one per post.
 * "Skipped" records that the person dismissed the form, so no reminder is sent; they can
 * still fill it in later, which turns the same record into a submitted one.
 */
export interface ICollaborationFeedback extends Document {
  postId: Types.ObjectId
  respondentId: Types.ObjectId
  respondentRole: 'owner' | 'partner'
  status: FeedbackStatus
  meetingHappened?: MeetingHappened
  collaborationFormed?: CollaborationFormed
  rating?: number
  comment?: string
  /** The respondent agrees to show their comment, anonymised, as a collaboration story. */
  storyConsent: boolean
  /** The admin's decision on showing the comment on the Stories page. */
  storyStatus: StoryStatus
  /** Anonymised labels for the story card, fixed when the admin approves it. */
  storyTags: string[]
  submittedAt?: Date
  createdAt: Date
  updatedAt: Date
}

const CollaborationFeedbackSchema = new Schema<ICollaborationFeedback>(
  {
    postId: { type: Schema.Types.ObjectId, ref: 'Post', required: true },
    respondentId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    respondentRole: { type: String, enum: ['owner', 'partner'], required: true },
    status: { type: String, enum: ['submitted', 'skipped'], required: true },
    meetingHappened: { type: String, enum: ['yes', 'no', 'scheduled'] },
    collaborationFormed: { type: String, enum: ['yes', 'no', 'discussing'] },
    rating: { type: Number, min: 1, max: 5 },
    comment: { type: String, trim: true, maxlength: FEEDBACK_COMMENT_MAX },
    storyConsent: { type: Boolean, default: false },
    storyStatus: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending' },
    storyTags: { type: [String], default: [] },
    submittedAt: { type: Date },
  },
  {
    timestamps: true,
    toJSON: {
      virtuals: true,
      transform: (_doc, ret) => { Reflect.deleteProperty(ret, '__v'); return ret },
    },
  }
)

CollaborationFeedbackSchema.index({ postId: 1, respondentId: 1 }, { unique: true })
CollaborationFeedbackSchema.index({ respondentId: 1 })
CollaborationFeedbackSchema.index({ storyStatus: 1, submittedAt: -1 })

export default model<ICollaborationFeedback>('CollaborationFeedback', CollaborationFeedbackSchema)
