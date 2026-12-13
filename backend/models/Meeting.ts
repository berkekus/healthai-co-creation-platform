import { Schema, model, Document, Types } from 'mongoose'

export type MeetingStatus =
  | 'pending'
  | 'time_proposed'
  | 'confirmed'
  | 'completed'
  | 'declined'
  | 'cancelled'

export interface ITimeSlot {
  date: string
  time: string
  /** IANA zone the slot was proposed in, e.g. "Europe/Lisbon". Absent on older slots. */
  timezone?: string
}

export interface IAiSummary {
  topics: string[]
  nextSteps: string[]
  openQuestions: string[]
  generatedAt: Date
}

export interface IMeeting extends Document {
  readonly id: string
  postId: Types.ObjectId
  postTitle: string
  requesterId: Types.ObjectId
  requesterName: string
  requesterEmail: string
  ownerId: Types.ObjectId
  ownerName: string
  ownerEmail: string
  status: MeetingStatus
  message: string
  ndaAccepted: boolean
  proposedSlots: ITimeSlot[]
  confirmedSlot?: ITimeSlot
  declineReason?: string
  cancelReason?: string
  aiSummary?: IAiSummary
  createdAt: Date
  updatedAt: Date
}

const TimeSlotSchema = new Schema<ITimeSlot>(
  {
    date: { type: String, required: true },
    time: { type: String, required: true },
    timezone: { type: String },
  },
  { _id: false }
)

const MeetingSchema = new Schema<IMeeting>(
  {
    postId: { type: Schema.Types.ObjectId, ref: 'Post', required: true },
    postTitle: { type: String, required: true, trim: true },
    requesterId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    requesterName: { type: String, required: true, trim: true },
    requesterEmail: { type: String, required: true, trim: true },
    ownerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    ownerName: { type: String, required: true, trim: true },
    ownerEmail: { type: String, required: true, trim: true },
    status: {
      type: String,
      enum: ['pending', 'time_proposed', 'confirmed', 'completed', 'declined', 'cancelled'],
      default: 'pending',
    },
    message: { type: String, required: true, trim: true },
    ndaAccepted: { type: Boolean, required: true },
    proposedSlots: { type: [TimeSlotSchema], required: true },
    confirmedSlot: { type: TimeSlotSchema },
    declineReason: { type: String, trim: true },
    cancelReason: { type: String, trim: true },
    aiSummary: {
      type: {
        topics:        [String],
        nextSteps:     [String],
        openQuestions: [String],
        generatedAt:   Date,
      },
      default: null,
    },
  },
  {
    timestamps: true,
    toJSON: {
      virtuals: true,
      transform: (_doc, ret) => { Reflect.deleteProperty(ret, '__v'); return ret },
    },
  }
)

MeetingSchema.index({ postId: 1 })
MeetingSchema.index({ requesterId: 1 })
MeetingSchema.index({ ownerId: 1 })
MeetingSchema.index({ status: 1 })

export default model<IMeeting>('Meeting', MeetingSchema)
