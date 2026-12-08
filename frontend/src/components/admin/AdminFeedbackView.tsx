import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Check, Star, X } from 'lucide-react'
import { feedbackKeys, fetchAdminFeedback, setStoryStatus } from '../../lib/feedbackApi'
import { uiLocale } from '../../utils/formatDate'
import type { AdminFeedback, StoryStatus } from '../../types/feedback.types'

const PAGE_SIZE = 20

const STORY_BADGE: Record<StoryStatus, string> = {
  pending: 'bg-surface-subtle text-ink-muted',
  approved: 'bg-success-soft text-success',
  rejected: 'bg-danger-soft text-danger',
}

/**
 * Every check-in answer, newest first. The admin decides which comments appear on the Stories
 * page; a story can be approved only when both people on the collaboration agreed to share.
 */
export default function AdminFeedbackView() {
  const { t } = useTranslation()
  const [page, setPage] = useState(1)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const query = useQuery({
    queryKey: feedbackKeys.admin({ page }),
    queryFn: ({ signal }) => fetchAdminFeedback({ page, limit: PAGE_SIZE }, signal),
    placeholderData: keepPreviousData,
  })
  const rows = query.data?.feedback ?? []
  const total = query.data?.total ?? 0
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE))

  const decide = async (row: AdminFeedback, status: StoryStatus) => {
    setBusyId(row.id)
    setError(null)
    try {
      await setStoryStatus(row.id, status)
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : t('admin.feedback.decideFailed'))
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="p-3 sm:p-6">
      <div className="mb-5">
        <h1 className="text-xl font-black text-ink">{t('admin.feedback.title')}</h1>
        <p className="text-sm text-ink-muted">{t('admin.feedback.subtitle')}</p>
      </div>
      {error && <p role="alert" className="mb-3 text-sm font-semibold text-danger">{error}</p>}

      <div className="overflow-hidden rounded-2xl border border-line bg-white">
        <div className="flex items-center justify-between border-b border-hai-offwhite px-6 py-4">
          <span className="text-xs font-semibold text-ink-muted">
            {query.isPending ? t('common.loading') : t('admin.feedback.count', { count: total })}
          </span>
        </div>

        {!query.isPending && rows.length === 0 ? (
          <p className="px-6 py-10 text-center text-sm font-semibold text-ink-muted">{t('admin.feedback.empty')}</p>
        ) : (
          <ul className="divide-y divide-surface-subtle">
            {rows.map(row => (
              <li key={row.id} className="grid gap-4 px-6 py-5 lg:grid-cols-[minmax(0,1fr)_260px]">
                <div className="min-w-0">
                  <p className="truncate text-sm font-black text-ink">{row.postTitle ?? t('admin.feedback.deletedPost')}</p>
                  <p className="mt-1 text-xs font-semibold text-ink-muted">
                    {t('admin.feedback.byLine', {
                      name: row.respondentName ?? t('admin.feedback.deletedUser'),
                      role: t(`admin.feedback.respondent.${row.respondentRole}`),
                      counterpart: row.counterpartName ?? t('admin.feedback.unknownPartner'),
                    })}
                    {' · '}
                    {new Date(row.submittedAt).toLocaleDateString(uiLocale(), { day: 'numeric', month: 'short', year: 'numeric' })}
                  </p>
                  <dl className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-xs">
                    <div><dt className="inline font-semibold text-ink-muted">{t('feedback.q1')} </dt><dd className="inline font-black text-ink">{t(`feedback.meeting.${row.meetingHappened}`)}</dd></div>
                    <div><dt className="inline font-semibold text-ink-muted">{t('feedback.q2')} </dt><dd className="inline font-black text-ink">{t(`feedback.collaboration.${row.collaborationFormed}`)}</dd></div>
                    <div className="flex items-center gap-1">
                      <dt className="font-semibold text-ink-muted">{t('admin.feedback.rating')}</dt>
                      <dd className="flex items-center gap-0.5 font-black text-ink">
                        {row.rating ? (
                          <>
                            {row.rating}
                            <Star size={12} aria-hidden="true" className="fill-ink text-ink" />
                          </>
                        ) : '—'}
                      </dd>
                    </div>
                  </dl>
                  {row.comment && (
                    <blockquote className="mt-3 rounded-xl bg-surface-subtle px-4 py-3 text-sm italic leading-6 text-ink-gray">{row.comment}</blockquote>
                  )}
                </div>

                <div className="flex flex-col items-start gap-2 lg:items-end">
                  <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${STORY_BADGE[row.storyStatus]}`}>
                    {t(`admin.feedback.story.${row.storyStatus}`)}
                  </span>
                  <p className="text-xs font-semibold text-ink-muted lg:text-right">
                    {!row.comment ? t('admin.feedback.noComment')
                      : !row.storyConsent ? t('admin.feedback.noConsent')
                      : !row.counterpartConsent ? t('admin.feedback.waitingCounterpart')
                      : t('admin.feedback.bothAgreed')}
                  </p>
                  {row.canPublish && (
                    <div className="flex gap-2">
                      {row.storyStatus !== 'approved' && (
                        <button
                          type="button"
                          onClick={() => void decide(row, 'approved')}
                          disabled={busyId === row.id}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-ink px-3 py-2 text-xs font-bold text-white transition hover:bg-black disabled:opacity-60"
                        >
                          <Check size={13} aria-hidden="true" /> {t('admin.feedback.approve')}
                        </button>
                      )}
                      {row.storyStatus !== 'rejected' && (
                        <button
                          type="button"
                          onClick={() => void decide(row, 'rejected')}
                          disabled={busyId === row.id}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-line px-3 py-2 text-xs font-bold text-ink-gray transition hover:border-danger hover:text-danger disabled:opacity-60"
                        >
                          <X size={13} aria-hidden="true" /> {row.storyStatus === 'approved' ? t('admin.feedback.unpublish') : t('admin.feedback.reject')}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}

        {pages > 1 && (
          <div className="flex items-center justify-end gap-2 border-t border-hai-offwhite px-6 py-3">
            <button type="button" onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page <= 1}
              className="rounded-xl border border-line px-3 py-1.5 text-xs font-bold text-ink-gray disabled:opacity-40">
              {t('admin.feedback.previous')}
            </button>
            <span className="text-xs font-semibold text-ink-muted">{page} / {pages}</span>
            <button type="button" onClick={() => setPage(p => Math.min(pages, p + 1))} disabled={page >= pages}
              className="rounded-xl border border-line px-3 py-1.5 text-xs font-bold text-ink-gray disabled:opacity-40">
              {t('admin.feedback.next')}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
