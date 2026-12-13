import { Schema, model, Document } from 'mongoose'

export type UserRole = 'engineer' | 'healthcare_professional' | 'admin'

export interface INotifPrefs {
  meetingRequests: boolean
  meetingUpdates: boolean
  interestReceived: boolean
  adminMessages: boolean
  messages: boolean
  weeklyDigest: boolean
  /** The four-week reminder to give feedback on a collaboration marked Partner Found. */
  checkIns: boolean
}

export type BadgeId =
  | 'first_post'
  | 'active_collaborator'
  | 'trusted_partner'
  | 'community_helper'
  | 'profile_complete'
  | 'early_adopter'

export interface IUser extends Document {
  readonly id: string
  name: string
  email: string
  password: string
  passwordChangedAt?: Date
  tokenVersion: number
  role: UserRole
  institution: string
  city: string
  country: string
  bio?: string
  avatarUrl?: string
  expertiseTags: string[]
  notifPrefs: INotifPrefs
  isVerified: boolean
  verifyToken?: string
  verifyTokenExpires?: Date
  /** Earlier links that are still valid, so a re-sent email doesn't break one that arrives late. */
  previousVerifyTokens: { hash: string; expires: Date }[]
  resetToken?: string
  resetTokenExpires?: Date
  isSuspended: boolean
  lastActive: Date
  badges: BadgeId[]
  collaborationScore: number
  githubId?: string
  githubUsername?: string
  linkedinId?: string
  linkedinProfileUrl?: string
  position?: string
  department?: string
  orcid?: string
  institutionWebsite?: string
  contactEmail?: string
  linkedinUrl?: string
  /** The Terms of Use version accepted in the sign-in pop-up, and when. */
  termsAcceptedVersion?: string
  termsAcceptedAt?: Date
  createdAt: Date
  updatedAt: Date
}

const NotifPrefsSchema = new Schema<INotifPrefs>(
  {
    meetingRequests:  { type: Boolean, default: true },
    meetingUpdates:   { type: Boolean, default: true },
    interestReceived: { type: Boolean, default: true },
    adminMessages:    { type: Boolean, default: true },
    messages:         { type: Boolean, default: true },
    weeklyDigest:     { type: Boolean, default: false },
    checkIns:         { type: Boolean, default: true },
  },
  { _id: false }
)

const UserSchema = new Schema<IUser>(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    password: { type: String, required: true, select: false },
    passwordChangedAt: { type: Date },
    tokenVersion: { type: Number, default: 0 },
    role: {
      type: String,
      enum: ['engineer', 'healthcare_professional', 'admin'],
      required: true,
    },
    institution: { type: String, required: true, trim: true },
    city: { type: String, required: true, trim: true },
    country: { type: String, required: true, trim: true },
    bio: { type: String, trim: true },
    avatarUrl: { type: String, trim: true },
    expertiseTags: { type: [String], default: [] },
    notifPrefs: { type: NotifPrefsSchema, default: () => ({}) },
    isVerified: { type: Boolean, default: false },
    verifyToken: { type: String, index: true },
    verifyTokenExpires: { type: Date },
    previousVerifyTokens: {
      type: [new Schema({ hash: { type: String, required: true }, expires: { type: Date, required: true } }, { _id: false })],
      default: [],
    },
    resetToken: { type: String, index: true },
    resetTokenExpires: { type: Date },
    isSuspended: { type: Boolean, default: false },
    lastActive: { type: Date, default: Date.now },
    badges: { type: [String], default: [] },
    collaborationScore: { type: Number, default: 0 },
    githubId: { type: String, sparse: true },
    githubUsername: { type: String },
    linkedinId: { type: String, sparse: true },
    linkedinProfileUrl: { type: String },
    // Optional professional details, validated in utils/profileFields.ts
    position: { type: String, trim: true },
    department: { type: String, trim: true },
    orcid: { type: String, trim: true },
    institutionWebsite: { type: String, trim: true },
    contactEmail: { type: String, trim: true, lowercase: true },
    linkedinUrl: { type: String, trim: true },
    termsAcceptedVersion: { type: String },
    termsAcceptedAt: { type: Date },
  },
  { timestamps: true }
)

// Admin stats count sign-ups by date range (recent days, and everyone before them).
UserSchema.index({ createdAt: 1 })
UserSchema.index({ 'previousVerifyTokens.hash': 1 })

export default model<IUser>('User', UserSchema)
