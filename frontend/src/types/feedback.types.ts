export type MeetingHappened = 'yes' | 'no' | 'scheduled'
export type CollaborationFormed = 'yes' | 'no' | 'discussing'
export type StoryStatus = 'pending' | 'approved' | 'rejected'

export const FEEDBACK_COMMENT_MAX = 200

/** What one person answered in the check-in on a collaboration marked Partner Found. */
export interface FeedbackAnswers {
  status: 'submitted' | 'skipped'
  meetingHappened: MeetingHappened | null
  collaborationFormed: CollaborationFormed | null
  rating: number | null
  comment: string
  storyConsent: boolean
  submittedAt: string | null
}

/** A Partner Found post the signed-in user can give feedback on. */
export interface FeedbackOpportunity {
  postId: string
  postTitle: string
  role: 'owner' | 'partner'
  /** Null when the author closed the post without naming the partner. */
  counterpartName: string | null
  /** False when the partner is outside the platform: then no story can be shown. */
  counterpartOnPlatform: boolean
  partnerFoundAt: string | null
  feedback: FeedbackAnswers | null
}

export interface FeedbackSubmission {
  meetingHappened: MeetingHappened
  collaborationFormed: CollaborationFormed
  rating: number | null
  comment: string
  storyConsent: boolean
}

/** One answer as the admin sees it. */
export interface AdminFeedback {
  id: string
  postId: string
  postTitle: string | null
  respondentName: string | null
  respondentUserRole: 'engineer' | 'healthcare_professional' | 'admin' | null
  respondentRole: 'owner' | 'partner'
  counterpartName: string | null
  meetingHappened: MeetingHappened
  collaborationFormed: CollaborationFormed
  rating: number | null
  comment: string
  storyConsent: boolean
  counterpartConsent: boolean
  storyStatus: StoryStatus
  canPublish: boolean
  submittedAt: string
}

/** An anonymised collaboration story shown on the Stories page. */
export interface CollaborationStory {
  id: string
  quote: string
  tags: string[]
  date: string
}

export interface PartnerCandidate {
  id: string
  name: string
}

/** Who the author partnered with: someone met through the post, or someone else. */
export type PartnerChoice =
  | { partnerId: string }
  | { external: true; partnerName?: string }
