import { Schema, model, Document, Types } from 'mongoose'

export type PostStatus = 'draft' | 'active' | 'meeting_scheduled' | 'partner_found' | 'expired'
export type ProjectStage = 'idea' | 'concept_validation' | 'prototype' | 'pilot' | 'pre_deployment'
export type CollaborationType = 'advisor' | 'co_founder' | 'research_partner' | 'contract'
export type CommitmentLevel = 'flexible' | 'low' | 'medium' | 'high'
export type ConfidentialityLevel = 'public_pitch' | 'meeting_only'
export type PostAuthorRole = 'engineer' | 'healthcare_professional'

export interface IPost extends Document {
  readonly id: string
  title: string
  authorId: Types.ObjectId
  authorName: string
  authorRole: PostAuthorRole
  /** Primary domain — always domains[0]; kept for older clients and exports. */
  domain: string
  /** One to three domains the idea spans. Absent on posts created before multi-domain support. */
  domains?: string[]
  expertiseRequired: string
  description: string
  projectStage: ProjectStage
  collaborationType: CollaborationType
  levelOfCommitment: CommitmentLevel
  confidentiality: ConfidentialityLevel
  city: string
  country: string
  expiryDate: Date
  status: PostStatus
  interestCount: number
  meetingCount: number
  interestedUserIds: Types.ObjectId[]
  /**
   * Who the author found, recorded when the post is marked Partner Found. Hidden from
   * every query unless selected, so the list and detail endpoints never expose it.
   * A partner from outside the platform has no id, only `partnerIsExternal` and an
   * optional name typed by the author.
   */
  partnerId?: Types.ObjectId
  partnerName?: string
  partnerIsExternal?: boolean
  partnerFoundAt?: Date
  /** Set once the four-week feedback reminder has gone out. */
  checkInReminderSentAt?: Date
  createdAt: Date
  updatedAt: Date
}

const PostSchema = new Schema<IPost>(
  {
    title: { type: String, required: true, trim: true },
    authorId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    authorName: { type: String, required: true, trim: true },
    authorRole: {
      type: String,
      enum: ['engineer', 'healthcare_professional'],
      required: true,
    },
    domain: { type: String, required: true, trim: true },
    domains: { type: [String], default: undefined },
    expertiseRequired: { type: String, required: true, trim: true },
    description: { type: String, required: true, trim: true },
    projectStage: {
      type: String,
      enum: ['idea', 'concept_validation', 'prototype', 'pilot', 'pre_deployment'],
      required: true,
    },
    collaborationType: {
      type: String,
      enum: ['advisor', 'co_founder', 'research_partner', 'contract'],
      required: true,
    },
    levelOfCommitment: {
      type: String,
      enum: ['flexible', 'low', 'medium', 'high'],
      default: 'flexible',
    },
    confidentiality: {
      type: String,
      enum: ['public_pitch', 'meeting_only'],
      required: true,
    },
    city: { type: String, required: true, trim: true },
    country: { type: String, required: true, trim: true },
    expiryDate: { type: Date, required: true },
    status: {
      type: String,
      enum: ['draft', 'active', 'meeting_scheduled', 'partner_found', 'expired'],
      default: 'draft',
    },
    interestCount: { type: Number, default: 0, min: 0 },
    meetingCount: { type: Number, default: 0, min: 0 },
    interestedUserIds: [{ type: Schema.Types.ObjectId, ref: 'User', default: [] }],
    partnerId: { type: Schema.Types.ObjectId, ref: 'User', select: false },
    partnerName: { type: String, trim: true, select: false },
    partnerIsExternal: { type: Boolean, select: false },
    partnerFoundAt: { type: Date, select: false },
    checkInReminderSentAt: { type: Date, select: false },
  },
  {
    timestamps: true,
    toJSON: {
      virtuals: true,
      transform: (_doc, ret) => { Reflect.deleteProperty(ret, '__v'); return ret },
    },
  }
)

PostSchema.index({ authorId: 1 })
PostSchema.index({ status: 1 })
PostSchema.index({ domain: 1 })
PostSchema.index({ domains: 1 })
PostSchema.index({ country: 1, city: 1 })
PostSchema.index({ title: 'text', description: 'text', expertiseRequired: 'text' })
// Listing: the default feed filters on status and sorts by recency or expiry; "mine" sorts by recency.
PostSchema.index({ status: 1, createdAt: -1, _id: -1 })
PostSchema.index({ status: 1, expiryDate: 1, _id: 1 })
PostSchema.index({ authorId: 1, createdAt: -1, _id: -1 })
PostSchema.index({ partnerId: 1 }, { sparse: true })

export default model<IPost>('Post', PostSchema)
