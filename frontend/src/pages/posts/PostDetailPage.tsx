import { useEffect, useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import TranslateButton from '../../components/ui/TranslateButton'
import CommentsSection from '../../components/posts/CommentsSection'
import ConfirmDialog from '../../components/ui/ConfirmDialog'
import DatePicker from '../../components/ui/DatePicker'
import PartnerFoundDialog from '../../components/posts/PartnerFoundDialog'
import GiveFeedbackButton from '../../components/posts/GiveFeedbackButton'
import { exportPostToPdf } from '../../utils/pdfExport'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import {
  ArrowLeft,
  Bookmark,
  CalendarDays,
  Clock,
  FileText,
  Flag,
  Link as LinkIcon,
  Lock,
  MapPin,
  MessageSquare,
  ShieldCheck,
  Star,
  Users,
  Wrench,
} from 'lucide-react'
import { usePostStore } from '../../store/postStore'
import { useAuthStore } from '../../store/authStore'
import { useMeetingStore } from '../../store/meetingStore'
import ExpressInterestModal from '../../components/meetings/ExpressInterestModal'
import { postEdit, ROUTES } from '../../constants/routes'
import { postDomains } from '../../constants/domains'
import { usePost } from '../../hooks/usePost'
import { localDateInputValue } from '../../utils/timeSlots'
import type { PostStatus } from '../../types/post.types'

const COMMITMENT_KEYS = {
  flexible: 'posts.form.commitmentFlexible',
  low: 'posts.form.commitmentLow',
  medium: 'posts.form.commitmentMedium',
  high: 'posts.form.commitmentHigh',
} as const

/** Statuses in which a post still takes meeting requests. */
const OPEN_FOR_REQUESTS: PostStatus[] = ['active', 'meeting_scheduled']
/** Statuses from which the author can close a post with "Partner Found". */
const CLOSABLE: PostStatus[] = ['active', 'meeting_scheduled', 'expired']

export default function PostDetailPage() {
  const { t, i18n } = useTranslation()
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const location = useLocation()
  const { user } = useAuthStore()
  const { publish, markPartnerFound, reopen } = usePostStore()
  const { getByPost, fetchByUser } = useMeetingStore()
  const [showInterest, setShowInterest] = useState(false)
  const [copied, setCopied] = useState(false)
  const [saved, setSaved] = useState(() =>
    id ? localStorage.getItem(`saved_post_${id}`) === 'true' : false
  )
  const [dialog, setDialog] = useState<'partnerFound' | 'reopen' | null>(null)
  const [dialogBusy, setDialogBusy] = useState(false)
  const [dialogError, setDialogError] = useState<string | null>(null)
  const [newExpiry, setNewExpiry] = useState('')
  const reopenExpiryId = useId()
  // Set by the create page; without it, publishing or saving a draft ended in silence.
  const [notice, setNotice] = useState<'published' | 'draftSaved' | null>(
    () => (location.state as { notice?: 'published' | 'draftSaved' } | null)?.notice ?? null,
  )
  const [publishing, setPublishing] = useState(false)
  const [publishError, setPublishError] = useState<string | null>(null)
  // The four-week reminder links to /posts/:id?feedback=1 and opens the check-in.
  const openFeedback = new URLSearchParams(location.search).get('feedback') === '1'

  // Drop the notice from history so a reload does not announce it again.
  useEffect(() => {
    if ((location.state as { notice?: string } | null)?.notice) {
      navigate({ pathname: location.pathname, hash: location.hash }, { replace: true, state: null })
    }
  }, [location.state, location.pathname, location.hash, navigate])

  // Always loaded from the server, so a link opened directly or after a reload works; edits refresh it.
  const { data: post, isPending, isError, error, refetch } = usePost(id)
  const notFound = isError && (error as { status?: number } | null)?.status === 404
  const fetchError = isError && !notFound

  useEffect(() => {
    if (user) fetchByUser()
  }, [fetchByUser, user])


  // Comment notifications link to /posts/:id#comments; the router does not scroll to hashes itself.
  const postLoaded = Boolean(post)
  useEffect(() => {
    if (location.hash === '#comments' && postLoaded) {
      document.getElementById('comments')?.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
    }
  }, [location.hash, postLoaded])

  const formatDate = (value: string, options: Intl.DateTimeFormatOptions) =>
    new Date(value).toLocaleDateString(i18n.language, options)

  const userMeetings = post ? getByPost(post.id) : []
  const isOwner = !!post && user?.id === post.authorId
  const alreadyRequested = !!user && userMeetings.some(m =>
    m.requesterId === user.id && m.status !== 'cancelled' && m.status !== 'declined',
  )
  const canExpressInterest = !!post && !isOwner && OPEN_FOR_REQUESTS.includes(post.status) && !alreadyRequested
  const canPublish = !!post && isOwner && post.status === 'draft'
  const canMarkFound = !!post && isOwner && CLOSABLE.includes(post.status)
  const canReopen = !!post && isOwner && post.status === 'partner_found'
  const canEdit = !!post && isOwner && (post.status === 'draft' || post.status === 'active')
  const expiredWhileClosed = !!post && new Date(post.expiryDate).getTime() <= Date.now()

  if (isPending && id) {
    return (
      <main className="min-h-screen bg-surface-subtle px-4 sm:px-8 py-20 text-hai-plum">
        <div className="flex min-h-[40vh] items-center justify-center">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-hai-plum/20 border-t-hai-plum" />
        </div>
      </main>
    )
  }

  if (!post || fetchError) {
    return (
      <main className="min-h-screen bg-surface-subtle px-4 sm:px-8 py-20 text-hai-plum">
        <div className="mx-auto max-w-[760px] rounded-[18px] bg-white p-12 text-center shadow-[0_24px_80px_-68px_rgba(45,24,56,0.75)]">
          <h1 className="text-3xl font-black">
            {fetchError ? t('postDetail.loadFailedTitle') : t('postDetail.notFoundTitle')}
          </h1>
          <p className="mt-3 text-ink-muted">
            {fetchError ? t('postDetail.loadFailedDesc') : t('postDetail.notFoundDesc')}
          </p>
          <div className="mt-8 flex items-center justify-center gap-3 flex-wrap">
            {fetchError && (
              <button
                onClick={() => { void refetch() }}
                className="rounded-full border border-hai-plum bg-white px-6 py-3 text-sm font-black text-hai-plum hover:bg-hai-plum hover:text-white transition-colors"
              >
                {t('postDetail.tryAgain')}
              </button>
            )}
            <button
              onClick={() => navigate(ROUTES.POSTS)}
              className="rounded-full bg-hai-plum px-6 py-3 text-sm font-black text-white hover:bg-[#24162B] transition-colors"
            >
              {t('postDetail.backToDirectory')}
            </button>
          </div>
        </div>
      </main>
    )
  }

  const domains = postDomains(post)
  const meta: { label: string; value: string; help?: string; icon: React.ReactNode }[] = [
    { label: t('postDetail.location'), value: `${post.city}, ${post.country}`, icon: <MapPin size={21} /> },
    { label: t('postDetail.stage'), value: t(`posts.stage.${post.projectStage}`), help: t(`posts.form.stageHelp.${post.projectStage}`), icon: <Flag size={21} /> },
    { label: t('postDetail.collab'), value: t(`posts.collab.${post.collaborationType}`), help: t(`posts.form.collabHelp.${post.collaborationType}`), icon: <Users size={21} /> },
    { label: t('postDetail.commitment'), value: t(COMMITMENT_KEYS[post.levelOfCommitment ?? 'flexible']), icon: <Clock size={21} /> },
    { label: t('postDetail.confidentiality'), value: t(post.confidentiality === 'public_pitch' ? 'posts.form.publicPitch' : 'posts.form.meetingOnly'), icon: <Lock size={21} /> },
    { label: t('postDetail.expiresOn'), value: formatDate(post.expiryDate, { day: 'numeric', month: 'short', year: 'numeric' }), icon: <CalendarDays size={21} /> },
    { label: t('postDetail.interest'), value: t('postDetail.interestCount', { count: post.interestCount }), icon: <Star size={21} /> },
  ]
  const initials = post.authorName.split(' ').map(part => part[0]).join('').slice(0, 2).toUpperCase()
  const daysLeft = Math.max(0, Math.ceil((new Date(post.expiryDate).getTime() - Date.now()) / 86400000))
  const openForRequests = OPEN_FOR_REQUESTS.includes(post.status)
  const tomorrow = new Date()
  tomorrow.setDate(tomorrow.getDate() + 1)

  const handlePublish = async () => {
    setPublishing(true)
    setPublishError(null)
    try {
      await publish(post.id)
      setNotice('published')
    } catch (err) {
      setPublishError(err instanceof Error ? err.message : t('common.error'))
    } finally {
      setPublishing(false)
    }
  }

  const runDialog = async (action: () => Promise<void>) => {
    setDialogBusy(true)
    setDialogError(null)
    try {
      await action()
      setDialog(null)
      setNewExpiry('')
    } catch (err) {
      setDialogError(err instanceof Error ? err.message : t('common.error'))
    } finally {
      setDialogBusy(false)
    }
  }

  const sidebarMessage = alreadyRequested && !isOwner
    ? t('postDetail.sidebar.alreadyRequested')
    : canExpressInterest
      ? t('postDetail.sidebar.canRequest')
      : isOwner
        ? t('postDetail.sidebar.owner')
        : null

  return (
    <main className="min-h-screen bg-surface-subtle text-hai-plum">
      <div className="mx-auto w-full max-w-[1120px] px-5 pb-14 pt-[42px] sm:px-8 xl:px-0">
        {notice && (
          <div role="status" className="mb-5 flex items-start justify-between gap-3 rounded-[14px] border border-hai-teal/40 bg-hai-mint/60 px-5 py-4 text-sm font-bold text-hai-plum">
            <span>{t(notice === 'published' ? 'postDetail.noticePublished' : 'postDetail.noticeDraftSaved')}</span>
            <button type="button" onClick={() => setNotice(null)} aria-label={t('common.close')} className="shrink-0 text-hai-plum/70 hover:text-hai-plum">✕</button>
          </div>
        )}
        {publishError && (
          <div role="alert" className="mb-5 rounded-[14px] border border-red-200 bg-red-50 px-5 py-4 text-sm font-semibold text-red-700">
            {publishError}
          </div>
        )}
        <div className="mb-[22px] flex items-center justify-between gap-2 sm:gap-4">
          <button
            onClick={() => navigate(ROUTES.POSTS)}
            className="inline-flex shrink-0 items-center gap-2 sm:gap-3 text-sm font-black text-[#26162f] transition hover:text-hai-teal-dark"
            aria-label={t('postDetail.backToDirectory')}
          >
            <ArrowLeft size={17} />
            <span className="hidden sm:inline">{t('postDetail.backToDirectory')}</span>
          </button>

          <div className="flex items-center gap-2 sm:gap-4">
            <button
              onClick={() => {
                navigator.clipboard?.writeText(window.location.href).catch(() => {})
                setCopied(true)
                setTimeout(() => setCopied(false), 2000)
              }}
              className="inline-flex h-[40px] sm:h-[44px] items-center gap-2 sm:gap-3 rounded-[12px] border border-line-strong bg-white px-3 sm:px-6 text-sm font-black shadow-[0_16px_45px_-40px_rgba(45,24,56,0.7)] transition hover:border-hai-aqua"
              title={copied ? t('postDetail.copied') : t('postDetail.share')}
              aria-label={copied ? t('postDetail.copied') : t('postDetail.share')}
            >
              <LinkIcon size={17} />
              <span className="hidden sm:inline">{copied ? t('postDetail.copied') : t('postDetail.share')}</span>
            </button>
            <button
              onClick={() => void exportPostToPdf({
                title: post.title,
                domain: domains.join(', '),
                description: post.description,
                authorName: post.authorName,
                authorRole: post.authorRole,
                projectStage: post.projectStage,
                collaborationType: post.collaborationType,
                levelOfCommitment: post.levelOfCommitment,
                city: post.city,
                country: post.country,
                expiryDate: post.expiryDate,
                expertiseRequired: post.expertiseRequired,
              })}
              className="inline-flex h-[40px] sm:h-[44px] items-center gap-2 sm:gap-3 rounded-[12px] border border-line-strong bg-white px-3 sm:px-6 text-sm font-black shadow-[0_16px_45px_-40px_rgba(45,24,56,0.7)] transition hover:border-hai-aqua"
              title={t('postDetail.exportPdf')}
              aria-label={t('postDetail.exportPdf')}
            >
              <span aria-hidden="true" className="material-symbols-outlined text-base">picture_as_pdf</span>
              <span className="hidden sm:inline">PDF</span>
            </button>
            <button
              onClick={() => {
                const next = !saved
                setSaved(next)
                if (id) localStorage.setItem(`saved_post_${id}`, String(next))
              }}
              aria-pressed={saved}
              className={`inline-flex h-[40px] sm:h-[44px] items-center gap-2 sm:gap-3 rounded-[12px] border px-3 sm:px-6 text-sm font-black shadow-[0_16px_45px_-40px_rgba(45,24,56,0.7)] transition ${
                saved
                  ? 'border-ink bg-ink text-white'
                  : 'border-line-strong bg-white hover:border-hai-aqua'
              }`}
              title={saved ? t('postDetail.saved') : t('postDetail.save')}
              aria-label={saved ? t('postDetail.saved') : t('postDetail.save')}
            >
              <Bookmark size={17} fill={saved ? 'white' : 'none'} />
              <span className="hidden sm:inline">{saved ? t('postDetail.saved') : t('postDetail.save')}</span>
            </button>
          </div>
        </div>

        <section className="rounded-[28px] bg-white px-6 py-8 shadow-[0_34px_100px_-86px_rgba(45,24,56,0.72)] sm:px-9 sm:py-10">
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_260px] lg:items-start">
            <div>
              <div className="flex flex-wrap gap-3">
                {domains.map(domain => <Pill key={domain} tone="blue" lang="en">{domain}</Pill>)}
                <Pill tone={openForRequests ? 'green' : 'gray'}>{t(`posts.status.${post.status}`, { defaultValue: post.status })}</Pill>
              </div>

              <h1 className="mt-7 max-w-[780px] break-words font-headline text-4xl font-black leading-tight text-hai-plum sm:text-5xl">
                {post.title}
              </h1>

              <div className="mt-7 flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex min-w-0 items-center gap-5">
                  <div className="flex h-[58px] w-[58px] shrink-0 items-center justify-center rounded-full bg-[#dceeff] text-base font-black text-hai-plum">
                    {initials}
                  </div>
                  <div className="min-w-0">
                    <div className="text-lg font-black">{post.authorName}</div>
                    <div className="mt-2 flex items-center gap-2 text-sm font-semibold text-ink-muted">
                      {t(`common.role.${post.authorRole}`, { defaultValue: post.authorRole })}
                      <ShieldCheck size={14} className="text-[#50627a]" aria-hidden="true" />
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap gap-3">
                  {alreadyRequested && !isOwner ? (
                    <button onClick={() => navigate(ROUTES.MEETINGS)} className="h-[46px] rounded-full bg-hai-plum px-7 text-sm font-black text-white transition hover:bg-[#4b3055]">
                      {t('postDetail.manageRequest')}
                    </button>
                  ) : canExpressInterest ? (
                    <button onClick={() => setShowInterest(true)} className="h-[46px] rounded-full bg-hai-plum px-7 text-sm font-black text-white transition hover:bg-[#4b3055]">
                      {t('postDetail.scheduleMeeting')}
                    </button>
                  ) : isOwner ? (
                    <>
                      {canPublish && (
                        <button onClick={() => void handlePublish()} disabled={publishing} className="h-[46px] rounded-full bg-hai-plum px-7 text-sm font-black text-white disabled:opacity-60">
                          {publishing ? t('postDetail.publishing') : t('postDetail.publish')}
                        </button>
                      )}
                      {canMarkFound && (
                        <button onClick={() => { setDialogError(null); setDialog('partnerFound') }} className="h-[46px] rounded-full bg-hai-lime px-7 text-sm font-black text-hai-plum">
                          {t('partnerFound.button')}
                        </button>
                      )}
                      {canReopen && (
                        <button onClick={() => { setDialogError(null); setNewExpiry(''); setDialog('reopen') }} className="h-[46px] rounded-full bg-hai-plum px-7 text-sm font-black text-white">
                          {t('postDetail.reopen')}
                        </button>
                      )}
                      {canEdit && <button onClick={() => navigate(postEdit(post.id))} className="h-[46px] rounded-full border border-line-strong bg-white px-7 text-sm font-black">{t('postDetail.edit')}</button>}
                    </>
                  ) : null}
                  {post.status === 'partner_found' && (
                    <GiveFeedbackButton postId={post.id} size="md" autoOpen={openFeedback} />
                  )}
                </div>
              </div>
            </div>

            <div className="rounded-[22px] bg-hai-teal-soft px-6 py-6">
              <div className="flex items-center gap-4">
                <CalendarDays className="text-hai-plum" size={25} aria-hidden="true" />
                <div>
                  <div className="text-3xl font-black leading-none">{daysLeft}</div>
                  <div className="mt-2 text-xs font-black uppercase tracking-[0.12em] text-ink-muted">{t('postDetail.daysLeft')}</div>
                </div>
              </div>
              <div className="mt-5 h-[6px] overflow-hidden rounded-full bg-white/70">
                <div className="h-full rounded-full bg-hai-teal" style={{ width: `${Math.min(100, Math.max(8, 100 - daysLeft / 4))}%` }} />
              </div>
              {sidebarMessage ? (
                <p className="mt-5 text-sm font-semibold leading-6 text-ink-muted">{sidebarMessage}</p>
              ) : (
                <div className="mt-5 space-y-3 text-sm font-semibold leading-6 text-ink-muted">
                  <p>{post.status === 'partner_found' ? t('postDetail.sidebar.partnerFound') : t('postDetail.sidebar.notAccepting')}</p>
                  <p>{t('postDetail.sidebar.commentsNotify')}</p>
                  <a href="#comments" className="inline-flex items-center gap-2 font-black text-hai-plum underline">
                    <MessageSquare size={15} aria-hidden="true" />
                    {t('postDetail.sidebar.leaveNote')}
                  </a>
                </div>
              )}
            </div>
          </div>

          <div className="mt-8 border-t border-line pt-7">
            <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
              {meta.map(item => (
                <div key={item.label} className="flex items-start gap-4" title={item.help}>
                  <span className="mt-1 shrink-0 text-hai-teal-dark" aria-hidden="true">{item.icon}</span>
                  <span>
                    <span className="block text-xs font-black uppercase tracking-[0.12em] text-ink-muted">{item.label}</span>
                    <span className="mt-2 block break-words text-sm font-black leading-5 text-hai-plum">{item.value}</span>
                  </span>
                </div>
              ))}
            </div>
          </div>
        </section>

        <div className="mt-8 grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,690px)_1fr]">
          <div className="rounded-[28px] bg-white px-6 py-8 shadow-[0_30px_90px_-84px_rgba(45,24,56,0.7)] sm:px-9">
            <DetailSection title={t('postDetail.descriptionTitle')}>
              {post.confidentiality === 'public_pitch' ? (
                <>
                  <p className="whitespace-pre-wrap break-words text-base font-semibold leading-8 text-[#4f4a58]">{post.description}</p>
                  <TranslateButton text={post.description} className="mt-3" />
                </>
              ) : (
                <p className="text-base font-semibold leading-8 text-[#4f4a58]">{t('posts.detail.ndaNotice')}</p>
              )}
            </DetailSection>

            <DetailSection title={t('postDetail.expertiseTitle')}>
              <div className="flex flex-wrap gap-3">
                <span className="inline-flex max-w-full break-words rounded-full bg-hai-teal-soft px-5 py-3 text-sm font-black text-hai-plum">{post.expertiseRequired}</span>
              </div>
            </DetailSection>

            <DetailSection title={t('postDetail.aboutAuthor')} isLast>
              <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-5">
                  <div className="flex h-[58px] w-[58px] shrink-0 items-center justify-center rounded-full bg-[#dfefff] text-base font-black">{initials}</div>
                  <div>
                    <div className="text-lg font-black">{post.authorName}</div>
                    <div className="mt-2 flex items-center gap-2 text-sm font-semibold text-ink-muted">
                      {t(`common.role.${post.authorRole}`, { defaultValue: post.authorRole })}
                      <ShieldCheck size={14} className="text-[#50627a]" aria-hidden="true" />
                    </div>
                    <div className="mt-2 text-sm font-semibold text-ink-muted">
                      {t('postDetail.memberSince', { date: formatDate(post.createdAt, { month: 'long', year: 'numeric' }) })}
                    </div>
                  </div>
                </div>
                <button
                  onClick={() => navigate(`/profile/${post.authorId}`)}
                  className="h-[48px] rounded-full border border-line-strong bg-white px-8 text-sm font-black transition hover:border-hai-teal"
                >
                  {t('postDetail.viewProfile')}
                </button>
              </div>
            </DetailSection>
          </div>

          <aside className="lg:pt-2">
            <div className="relative lg:sticky lg:top-6 rounded-[28px] bg-white px-6 py-7 shadow-[0_30px_90px_-84px_rgba(45,24,56,0.7)]">
              <h2 className="text-xl font-black leading-tight text-hai-plum">{t('postDetail.opportunityDetails')}</h2>
              <div className="mt-6 space-y-[18px]">
                {([
                  [t('postDetail.domains'), domains.join(', '), <Wrench size={18} />],
                  [t('postDetail.posted'), formatDate(post.createdAt, { day: 'numeric', month: 'short', year: 'numeric' }), <FileText size={18} />],
                  [t('postDetail.stage'), t(`posts.stage.${post.projectStage}`), <Flag size={18} />],
                  [t('postDetail.collab'), t(`posts.collab.${post.collaborationType}`), <Users size={18} />],
                  [t('postDetail.commitment'), t(COMMITMENT_KEYS[post.levelOfCommitment ?? 'flexible']), <Clock size={18} />],
                  [t('postDetail.confidentiality'), t(post.confidentiality === 'public_pitch' ? 'posts.form.publicPitch' : 'posts.form.meetingOnly'), <Lock size={18} />],
                  [t('postDetail.listingExpiry'), formatDate(post.expiryDate, { day: 'numeric', month: 'short', year: 'numeric' }), <CalendarDays size={18} />],
                ] as const).map(([label, value, icon]) => (
                  <div key={label} className="flex gap-4">
                    <span className="flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-full bg-surface-muted text-hai-teal-dark" aria-hidden="true">
                      {icon}
                    </span>
                    <span>
                      <span className="block text-sm font-semibold text-ink-muted">{label}</span>
                      <span className="mt-1 block break-words text-sm font-black text-hai-plum">{value}</span>
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </aside>
        </div>
      </div>

      <div id="comments" className="mx-auto w-full max-w-[1120px] scroll-mt-6 px-5 pb-14 sm:px-8 xl:px-0">
        {id && <CommentsSection postId={id} />}
      </div>

      {showInterest && (
        <ExpressInterestModal
          post={post}
          onClose={() => setShowInterest(false)}
          onSuccess={() => { setShowInterest(false); navigate(ROUTES.MEETINGS, { state: { requestSentTo: post.authorName } }) }}
        />
      )}

      {dialog === 'partnerFound' && (
        <PartnerFoundDialog
          postId={post.id}
          postTitle={post.title}
          onConfirm={choice => runDialog(() => markPartnerFound(post.id, choice))}
          onCancel={() => setDialog(null)}
          busy={dialogBusy}
          error={dialogError}
        />
      )}

      {dialog === 'reopen' && (
        <ConfirmDialog
          title={t('postDetail.reopenTitle')}
          confirmLabel={dialogBusy ? t('common.loading') : t('postDetail.reopen')}
          cancelLabel={t('common.cancel')}
          onConfirm={() => runDialog(() => reopen(post.id, expiredWhileClosed ? newExpiry : undefined))}
          onCancel={() => { setDialog(null); setNewExpiry('') }}
          busy={dialogBusy}
          confirmDisabled={expiredWhileClosed && !newExpiry}
          error={dialogError}
        >
          <p>{t('postDetail.reopenBody')}</p>
          {expiredWhileClosed && (
            <>
              <p>{t('postDetail.reopenExpired')}</p>
              <div>
                <label htmlFor={reopenExpiryId} className="mb-1.5 block text-xs font-black text-hai-plum">
                  {t('postDetail.newExpiry')}
                </label>
                <DatePicker
                  id={reopenExpiryId}
                  value={newExpiry}
                  min={localDateInputValue(tomorrow)}
                  onChange={setNewExpiry}
                  placeholder={t('datePicker.placeholder', { defaultValue: 'Select a date' })}
                  prevMonthLabel={t('datePicker.prevMonth', { defaultValue: 'Previous month' })}
                  nextMonthLabel={t('datePicker.nextMonth', { defaultValue: 'Next month' })}
                />
              </div>
            </>
          )}
        </ConfirmDialog>
      )}
    </main>
  )
}

/** `lang` matters for untranslated text: uppercase follows the language's rules ("Midwifery" → "MİDWİFERY" in Turkish). */
function Pill({ children, tone, lang }: { children: string; tone: 'blue' | 'green' | 'gray'; lang?: string }) {
  const cls = tone === 'green' ? 'bg-tone-green-soft text-tone-green' : tone === 'blue' ? 'bg-hai-teal-soft text-[#1B6F7C]' : 'bg-tone-gray-soft text-tone-gray'
  return <span lang={lang} className={`rounded-full px-5 py-2 text-xs font-black uppercase tracking-normal ${cls}`}>{children}</span>
}

function DetailSection({ title, children, isLast = false }: { title: string; children: React.ReactNode; isLast?: boolean }) {
  return (
    <section className={`${isLast ? '' : 'border-b border-line pb-8'} ${isLast ? 'pt-8' : 'py-8'} first:pt-0`}>
      <h2 className="text-xl font-black leading-tight text-hai-plum">{title}</h2>
      <div className="mt-5">{children}</div>
    </section>
  )
}
