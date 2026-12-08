/**
 * The privacy policy promises that an email address is shared only after both
 * sides accept a meeting request: the requester by sending it, the owner by
 * accepting it. These are the statuses a meeting can only reach through that
 * acceptance; the same point is where the meeting chat opens.
 *
 * A declined or cancelled request is left out even if it was accepted first,
 * since the meeting record does not say which way it ended.
 */
const EMAIL_SHARED_STATUSES = new Set(['time_proposed', 'confirmed', 'completed'])

export function meetingSharesEmails(status: string): boolean {
  return EMAIL_SHARED_STATUSES.has(status)
}

/** Blanks both participants' addresses on a meeting the owner has not accepted. */
export function withSharedEmailsOnly<T extends { status: string; requesterEmail?: string; ownerEmail?: string }>(meeting: T): T {
  if (meetingSharesEmails(meeting.status)) return meeting
  return { ...meeting, requesterEmail: '', ownerEmail: '' }
}
