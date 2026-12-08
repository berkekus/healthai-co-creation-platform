import { useCallback, useId, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { Star, X } from 'lucide-react'
import { useFocusTrap } from '../../hooks/useFocusTrap'
import { skipFeedback, submitFeedback } from '../../lib/feedbackApi'
import { ROUTES } from '../../constants/routes'
import {
  FEEDBACK_COMMENT_MAX,
  type CollaborationFormed,
  type FeedbackOpportunity,
  type MeetingHappened,
} from '../../types/feedback.types'

interface Props {
  opportunity: FeedbackOpportunity
  onClose: () => void
}

const MEETING_OPTIONS: MeetingHappened[] = ['yes', 'no', 'scheduled']
const COLLABORATION_OPTIONS: CollaborationFormed[] = ['yes', 'no', 'discussing']

/**
 * The check-in on a collaboration marked Partner Found. Both people on it can fill it in,
 * change it later, or skip it (which stops the four-week reminder but keeps the form open).
 */
export default function FeedbackModal({ opportunity, onClose }: Props) {
  const { t } = useTranslation()
  const dialogRef = useRef<HTMLDivElement>(null)
  const titleId = useId()
  const previous = opportunity.feedback?.status === 'submitted' ? opportunity.feedback : null

  const [meetingHappened, setMeetingHappened] = useState<MeetingHappened | null>(previous?.meetingHappened ?? null)
  const [collaborationFormed, setCollaborationFormed] = useState<CollaborationFormed | null>(previous?.collaborationFormed ?? null)
  const [rating, setRating] = useState<number | null>(previous?.rating ?? null)
  const [comment, setComment] = useState(previous?.comment ?? '')
  const [storyConsent, setStoryConsent] = useState(previous?.storyConsent ?? false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)

  const handleEscape = useCallback(() => { if (!busy) onClose() }, [busy, onClose])
  useFocusTrap(dialogRef, true, handleEscape)

  const canSubmit = Boolean(meetingHappened && collaborationFormed) && !busy
  const hasComment = comment.trim().length > 0

  const handleSubmit = async () => {
    if (!meetingHappened || !collaborationFormed) {
      setError(t('feedback.required'))
      return
    }
    setBusy(true)
    setError(null)
    try {
      await submitFeedback(opportunity.postId, {
        meetingHappened,
        collaborationFormed,
        rating,
        comment: comment.trim(),
        storyConsent: storyConsent && hasComment && opportunity.counterpartOnPlatform,
      })
      setDone(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : t('feedback.saveFailed'))
    } finally {
      setBusy(false)
    }
  }

  const handleSkip = async () => {
    setBusy(true)
    try {
      // Only a first dismissal is recorded; it stops the reminder.
      if (!opportunity.feedback) await skipFeedback(opportunity.postId)
    } catch {
      // Skipping is a convenience: closing the form must work even if recording it fails.
    } finally {
      setBusy(false)
      onClose()
    }
  }

  return (
    <div
      className="fixed inset-0 z-[1000] flex items-center justify-center bg-hai-plum/60 p-4 backdrop-blur-sm font-body"
      onClick={event => { if (event.target === event.currentTarget && !busy) onClose() }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="flex max-h-[92vh] w-full max-w-[560px] flex-col overflow-hidden rounded-[24px] bg-white shadow-[0_40px_120px_-20px_rgba(54,33,62,0.5)]"
      >
        <div className="flex items-start justify-between gap-4 px-7 pt-7">
          <div className="min-w-0">
            <div className="text-xs font-black uppercase tracking-[0.16em] text-hai-teal-dark">{t('feedback.eyebrow')}</div>
            <h2 id={titleId} className="mt-3 break-words font-headline text-2xl font-black leading-tight text-hai-plum">
              {opportunity.postTitle}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label={t('common.close')}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-line-strong text-hai-plum transition hover:border-hai-teal disabled:opacity-50"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        {done ? (
          <div className="px-7 pb-7 pt-4">
            <p className="text-base font-black text-hai-plum">{t('feedback.thanksTitle')}</p>
            <p className="mt-2 text-sm font-semibold leading-6 text-ink-muted">{t('feedback.thanksBody')}</p>
            <div className="mt-6 flex justify-end">
              <button type="button" onClick={onClose} className="h-10 rounded-full bg-hai-plum px-6 text-sm font-black text-white transition hover:bg-black">
                {t('common.close')}
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="overflow-y-auto px-7 pb-2">
              <p className="mb-5 mt-3 text-sm font-semibold leading-6 text-ink-muted">
                {opportunity.counterpartName ? `${t('feedback.matchedWith', { name: opportunity.counterpartName })} ` : ''}
                {t('feedback.private')}
              </p>

              <Question label={t('feedback.q1')}>
                <ChoiceGroup
                  label={t('feedback.q1')}
                  value={meetingHappened}
                  onChange={setMeetingHappened}
                  options={MEETING_OPTIONS.map(value => ({ value, label: t(`feedback.meeting.${value}`) }))}
                />
              </Question>

              <Question label={t('feedback.q2')}>
                <ChoiceGroup
                  label={t('feedback.q2')}
                  value={collaborationFormed}
                  onChange={setCollaborationFormed}
                  options={COLLABORATION_OPTIONS.map(value => ({ value, label: t(`feedback.collaboration.${value}`) }))}
                />
              </Question>

              <Question label={t('feedback.q3')} hint={t('feedback.optional')}>
                <div role="radiogroup" aria-label={t('feedback.q3')} className="flex gap-1">
                  {[1, 2, 3, 4, 5].map(value => {
                    const filled = rating !== null && value <= rating
                    return (
                      <button
                        key={value}
                        type="button"
                        role="radio"
                        aria-checked={rating === value}
                        aria-label={t('feedback.stars', { count: value })}
                        // Choosing the current rating again clears it: the question is optional.
                        onClick={() => setRating(rating === value ? null : value)}
                        className="rounded-md p-0.5 transition hover:scale-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-hai-teal"
                      >
                        <Star size={26} aria-hidden="true" className={filled ? 'fill-hai-plum text-hai-plum' : 'fill-line text-line-strong'} />
                      </button>
                    )
                  })}
                </div>
              </Question>

              <div className="border-t border-line py-5">
                <label htmlFor={`${titleId}-comment`} className="text-sm font-black text-hai-plum">
                  {t('feedback.comment')} <span className="text-xs font-semibold text-ink-muted">{t('feedback.commentHint', { max: FEEDBACK_COMMENT_MAX })}</span>
                </label>
                <textarea
                  id={`${titleId}-comment`}
                  value={comment}
                  maxLength={FEEDBACK_COMMENT_MAX}
                  onChange={event => setComment(event.target.value)}
                  placeholder={t('feedback.commentPlaceholder')}
                  rows={3}
                  className="mt-3 w-full resize-y rounded-xl border border-line-strong px-4 py-3 text-sm font-semibold text-hai-plum outline-none placeholder:text-ink-muted focus:border-hai-plum"
                />
                <div className="mt-1 text-right text-xs font-semibold text-ink-muted">{comment.length} / {FEEDBACK_COMMENT_MAX}</div>

                {opportunity.counterpartOnPlatform ? (
                  <label className={`mt-3 flex items-start gap-3 text-sm font-semibold leading-6 ${hasComment ? 'text-[#4f4a58]' : 'text-ink-muted'}`}>
                    <input
                      type="checkbox"
                      checked={storyConsent && hasComment}
                      disabled={!hasComment}
                      onChange={event => setStoryConsent(event.target.checked)}
                      className="mt-1 h-4 w-4 shrink-0 accent-hai-plum"
                    />
                    <span>{t('feedback.consent')}</span>
                  </label>
                ) : (
                  <p className="mt-3 text-xs font-semibold leading-5 text-ink-muted">{t('feedback.consentUnavailable')}</p>
                )}
              </div>
              {error && <p role="alert" className="pb-3 text-sm font-semibold text-red-600">{error}</p>}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line bg-surface-subtle px-7 py-4">
              <Link to={ROUTES.PROFILE} onClick={onClose} className="text-xs font-semibold text-ink-muted underline-offset-2 hover:underline">
                {t('feedback.turnOff')}
              </Link>
              <div className="ml-auto flex gap-2">
                {!opportunity.feedback && (
                  <button
                    type="button"
                    onClick={() => void handleSkip()}
                    disabled={busy}
                    className="h-10 rounded-full border border-line-strong bg-white px-5 text-sm font-black text-hai-plum transition hover:border-hai-teal disabled:opacity-50"
                  >
                    {t('feedback.skip')}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void handleSubmit()}
                  disabled={!canSubmit}
                  title={canSubmit ? undefined : t('feedback.required')}
                  className="h-10 rounded-full bg-hai-plum px-6 text-sm font-black text-white transition hover:bg-black disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {busy ? t('feedback.saving') : t('feedback.submit')}
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  )
}

function Question({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="border-t border-line py-5">
      <p className="mb-3 text-sm font-black text-hai-plum">
        {label} {hint && <span className="text-xs font-semibold text-ink-muted">{hint}</span>}
      </p>
      {children}
    </div>
  )
}

function ChoiceGroup<T extends string>({ label, value, onChange, options }: {
  label: string
  value: T | null
  onChange: (value: T) => void
  options: { value: T; label: string }[]
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2">
      {options.map(option => {
        const active = value === option.value
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(option.value)}
            className={`h-10 rounded-full border px-5 text-sm font-black transition ${
              active ? 'border-hai-plum bg-hai-plum text-white' : 'border-line-strong bg-white text-hai-plum hover:border-hai-teal'
            }`}
          >
            {option.label}
          </button>
        )
      })}
    </div>
  )
}
