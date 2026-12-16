import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Activity, ArrowRight, Bookmark, BrainCircuit, CalendarDays, ChevronRight, Eye, FileText, Handshake, HeartPulse, Plus, Search, Sparkles, User } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import { uiLocale } from '../../utils/formatDate'
import api from '../../lib/api'
import { ROUTES } from '../../constants/routes'
import { Badge, ButtonLink, Card, IconButton } from '../../components/ui'
import { useAuthStore } from '../../store/authStore'
import { useMeetingStore } from '../../store/meetingStore'
import { useQuery } from '@tanstack/react-query'
import { postKeys } from '../../lib/queryClient'
import { normalisePost } from '../../lib/postsApi'
import type { Meeting } from '../../types/meeting.types'
import type { Post } from '../../types/post.types'
import { postDomains } from '../../constants/domains'

export default function DashboardPage() {
  const { user } = useAuthStore()
  const { getByUser, fetchByUser, listStatus: meetingsStatus } = useMeetingStore()
  const mine = useQuery({
    queryKey: [...postKeys.all, 'dashboard', user?.id],
    enabled: Boolean(user?.id),
    queryFn: async ({ signal }) => {
      const { data } = await api.get<{ data: { posts: Post[]; total: number; open: number; drafts: number } }>(
        '/posts/dashboard', { signal },
      )
      return { ...data.data, posts: data.data.posts.map(normalisePost) }
    },
  })
  const recentPosts = mine.data?.posts ?? []
  const myPostCount = mine.data?.total ?? 0

  useEffect(() => {
    if (user) fetchByUser(user.id)
  }, [fetchByUser, user])

  const myMeetings = user ? getByUser(user.id) : []
  const upcomingMeetings = myMeetings.filter(meeting =>
    meeting.status === 'confirmed' || meeting.status === 'pending'
  )
  const activeListings = mine.data?.open ?? 0
  const isNewUser = mine.isSuccess && myPostCount === 0 && myMeetings.length === 0

  // overflow-x-clip: the weekly summary's backdrop reaches past the right edge and scrolled the page sideways.
  // No min-h-screen: the layout already stretches the page, and a full screen of main pushed the
  // footer below the fold however little was on the dashboard.
  return (
    <main className="overflow-x-clip bg-hai-offwhite text-hai-plum">
      <div className="mx-auto w-full max-w-[1640px] px-4 pb-12 pt-8 sm:px-8">
        <section className="grid grid-cols-1 items-start gap-10 xl:grid-cols-[420px_minmax(0,1fr)] xl:gap-28">
          <WelcomePanel user={user} />
          <WeeklyBlob
            postCount={myPostCount}
            meetingCount={myMeetings.length}
            activeListings={activeListings}
            postsError={mine.isError}
            meetingsError={meetingsStatus === 'error'}
          />
        </section>

        {isNewUser ? (
          <OnboardingPanel />
        ) : (
          <section className="mt-10 grid grid-cols-1 gap-12 xl:grid-cols-[minmax(0,680px)_minmax(0,700px)] xl:gap-28">
            <RecentPosts
              posts={recentPosts}
              draftCount={mine.data?.drafts ?? 0}
              isError={mine.isError}
              onRetry={() => { void mine.refetch() }}
            />
            <UpcomingMeetings
              meetings={upcomingMeetings}
              userId={user?.id ?? ''}
              isError={meetingsStatus === 'error'}
              onRetry={() => { if (user) void fetchByUser(user.id) }}
            />
          </section>
        )}
        <SavedPosts storePosts={recentPosts} />
      </div>
    </main>
  )
}

function OnboardingPanel() {
  const { t } = useTranslation()
  const steps = [
    {
      icon: <User size={22} />,
      bg: '#E8F4F7',
      title: t('dashboard.onboarding.profileTitle'),
      body: t('dashboard.onboarding.profileBody'),
      cta: t('dashboard.onboarding.profileCta'),
      to: ROUTES.PROFILE,
    },
    {
      icon: <Search size={22} />,
      bg: '#D8EFF2',
      title: t('dashboard.onboarding.browseTitle'),
      body: t('dashboard.onboarding.browseBody'),
      cta: t('dashboard.onboarding.browseCta'),
      to: ROUTES.POSTS,
    },
    {
      icon: <Plus size={22} />,
      bg: '#E3DCD2',
      title: t('dashboard.onboarding.postTitle'),
      body: t('dashboard.onboarding.postBody'),
      cta: t('dashboard.onboarding.postCta'),
      to: ROUTES.POST_CREATE,
    },
  ]

  return (
    <section className="mt-10">
      <div className="mb-8 flex items-center gap-3">
        <div className="flex h-9 w-9 items-center justify-center rounded-full bg-hai-plum text-hai-teal-soft">
          <Sparkles size={17} />
        </div>
        <h3 className="text-base font-black text-hai-plum">{t('dashboard.getStarted')}</h3>
      </div>

      <div className="grid grid-cols-1 gap-5 sm:grid-cols-3 sm:gap-7">
        {steps.map((step, i) => (
          <Card key={i} padding="lg">
            <div
              className="mb-6 flex h-[50px] w-[50px] items-center justify-center rounded-[14px] text-hai-plum"
              style={{ backgroundColor: step.bg }}
            >
              {step.icon}
            </div>
            <div className="mb-2 text-lg font-black text-hai-plum">{step.title}</div>
            <p className="mb-7 text-sm font-semibold leading-6 text-ink-muted">{step.body}</p>
            <ButtonLink
              to={step.to}
              variant="ghost"
              size="sm"
              className="-ml-4 text-hai-teal-dark hover:text-hai-plum"
              icon={<ArrowRight size={14} />}
              iconPosition="right"
            >
              {step.cta}
            </ButtonLink>
          </Card>
        ))}
      </div>
    </section>
  )
}

function useRoleLabel() {
  const { t } = useTranslation()
  return (role: string) => t(`common.role.${role}`, { defaultValue: role })
}

function weekRange() {
  const now = new Date()
  const day = now.getDay()
  const monday = new Date(now)
  monday.setDate(now.getDate() - ((day + 6) % 7))
  const sunday = new Date(monday)
  sunday.setDate(monday.getDate() + 6)
  const fmt = (d: Date) => d.toLocaleDateString(uiLocale(), { month: 'short', day: 'numeric' })
  return `${fmt(monday)} - ${fmt(sunday)}, ${sunday.getFullYear()}`
}

const HONORIFIC_PREFIXES = new Set(['dr', 'prof', 'mr', 'mrs', 'ms'])

/** First given name from a full name, skipping a leading honorific like "Dr." or "Prof." */
function firstNameOf(fullName?: string): string {
  const parts = fullName?.trim().split(/\s+/) ?? []
  if (parts.length === 0) return 'there'
  const isHonorific = HONORIFIC_PREFIXES.has(parts[0].toLowerCase().replace(/\.$/, ''))
  return (isHonorific && parts[1]) || parts[0]
}

function WelcomePanel({ user }: { user: ReturnType<typeof useAuthStore.getState>['user'] }) {
  const { t } = useTranslation()
  const roleLabel = useRoleLabel()
  const firstName = firstNameOf(user?.name)
  return (
    <div className="pt-6">
      {/* Extrabold, not black: Plus Jakarta Sans stops at 800, and the browser's fake 900
          ran the letters together at this size (worst with names typed in capitals). */}
      <h1 className="font-headline text-3xl font-extrabold leading-tight tracking-normal text-hai-plum sm:text-5xl">
        {t('dashboard.welcomeBack')}
      </h1>
      <h2 className="font-headline text-3xl font-extrabold leading-tight tracking-normal text-hai-teal-dark sm:text-5xl">
        {firstName}<span className="text-hai-plum">.</span>
      </h2>

      <p className="mt-5 text-base font-semibold text-ink-muted">
        {t('dashboard.signedInAs')} <span className="font-black text-hai-plum">{roleLabel(user?.role ?? '')}</span>
        {user?.institution && (
          <>
            <span className="px-1.5">·</span>
            <span className="font-black text-hai-plum">{user.institution}</span>
          </>
        )}
      </p>
      {/* Testers could not tell which address they were signed in with. Its own line, so a
          long address is not split mid-word at the end of the sentence. */}
      {user?.email && (
        <p className="mt-1 break-words font-mono text-sm font-bold text-hai-plum">{user.email}</p>
      )}

      <div className="mt-6 border-l-2 border-[#b7c1ca] py-1 pl-6 text-lg font-semibold leading-8 text-ink-muted">
        {t('dashboard.tagline')}
      </div>

      <div className="mt-8">
        <ButtonLink
          to={ROUTES.POST_CREATE}
          variant="primary"
          size="md"
          fullWidth
          icon={<Plus size={18} strokeWidth={2.5} />}
          className="max-w-[250px] justify-start gap-4 px-6 shadow-[0_18px_30px_-18px_rgba(45,24,56,0.82)]"
        >
          {t('dashboard.postOpportunity')}
        </ButtonLink>
      </div>
    </div>
  )
}

function WeeklyBlob({
  postCount,
  meetingCount,
  activeListings,
  postsError,
  meetingsError,
}: {
  postCount: number
  meetingCount: number
  activeListings: number
  postsError: boolean
  meetingsError: boolean
}) {
  const { t } = useTranslation()
  return (
    <div className="relative xl:h-[455px]">
      <div
        className="absolute left-[-86px] right-[-42px] top-[-28px] hidden h-[505px] bg-hai-teal-soft/75 xl:block"
        style={{
          borderRadius: '46% 54% 41% 59% / 44% 39% 61% 56%',
          transform: 'rotate(1.2deg)',
        }}
      />
      <div
        className="absolute right-2 top-[240px] hidden h-[96px] w-[150px] opacity-45 xl:block"
        style={{
          backgroundImage: 'radial-gradient(circle, rgba(255,255,255,0.95) 1.4px, transparent 1.4px)',
          backgroundSize: '18px 18px',
        }}
      />

      <div className="relative z-10 mx-auto max-w-[790px] px-4 pt-6 xl:pt-[115px]">
        <div className="mb-8 flex items-center justify-between">
          <div className="text-base font-black text-hai-plum">{t('dashboard.weeklyOverview')}</div>
          <div className="text-sm font-bold text-ink-muted">{weekRange()}</div>
        </div>

        <div className="grid grid-cols-3 gap-6 xl:gap-16">
          <Metric
            icon={<FileText size={21} />}
            iconBg="#8AC6D0"
            value={postsError ? '—' : postCount}
            label={t('dashboard.myPosts')}
            sub={postsError ? t('dashboard.postsLoadError') : postCount === 0 ? t('dashboard.noPostsYet') : t('dashboard.totalCreated')}
          />
          <Metric
            icon={<Handshake size={21} />}
            iconBg="#D8EFF2"
            value={meetingsError ? '—' : meetingCount}
            label={t('dashboard.myMeetings')}
            sub={meetingsError ? t('meetings.loadError') : meetingCount === 0 ? t('dashboard.noneScheduled') : t('dashboard.pendingConfirmed')}
          />
          <Metric
            icon={<Eye size={21} />}
            iconBg="#E3DCD2"
            value={postsError ? '—' : activeListings}
            label={t('dashboard.activeListings')}
            sub={postsError ? t('dashboard.postsLoadError') : activeListings === 0 ? t('dashboard.noneActive') : t('dashboard.openForInterest')}
          />
        </div>
      </div>
    </div>
  )
}

function Metric({
  icon,
  iconBg,
  value,
  label,
  sub,
}: {
  icon: ReactNode
  iconBg: string
  value: number | string
  label: string
  sub: string
}) {
  return (
    <div>
      <div className="mb-7 flex h-[50px] w-[50px] items-center justify-center rounded-[14px] text-hai-plum" style={{ backgroundColor: iconBg }}>
        {icon}
      </div>
      <div className="font-headline text-5xl font-black leading-none text-hai-plum">{value}</div>
      <div className="mt-3 text-lg font-semibold text-ink-muted">{label}</div>
      <div className="mt-3 text-sm font-semibold text-ink-muted">{sub}</div>
    </div>
  )
}

function RecentPosts({
  posts,
  draftCount,
  isError,
  onRetry,
}: {
  posts: Post[]
  draftCount: number
  isError: boolean
  onRetry: () => void
}) {
  const { t } = useTranslation()
  const recentPosts = [...posts]
    .sort((a, b) => new Date(b.updatedAt || b.createdAt).getTime() - new Date(a.updatedAt || a.createdAt).getTime())
    .slice(0, 3)

  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <h3 className="text-base font-black text-hai-plum">{t('dashboard.recentPosts')}</h3>
        <div className="flex items-center gap-4">
          {/* Saved drafts had no visible way back to them. */}
          {draftCount > 0 && (
            <Link to={`${ROUTES.POSTS}?by=me&status=draft`} className="text-sm font-black text-hai-teal-dark transition hover:text-hai-plum">
              {t('dashboard.drafts', { count: draftCount })}
            </Link>
          )}
          <Link to={`${ROUTES.POSTS}?by=me`} className="flex items-center gap-3 text-sm font-black text-hai-teal-dark transition hover:text-hai-plum">
            {t('common.viewAll')}
            <ArrowRight size={16} />
          </Link>
        </div>
      </div>

      <div className="flex flex-col gap-3">
        {isError ? (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-red-200 bg-red-50 px-5 py-4 text-sm font-semibold text-red-700">
            <span>{t('dashboard.postsLoadError')}</span>
            <button
              type="button"
              onClick={onRetry}
              className="rounded-full border border-red-300 bg-white px-4 py-1.5 text-xs font-black text-red-700 transition hover:bg-red-100"
            >
              {t('postDetail.tryAgain')}
            </button>
          </div>
        ) : recentPosts.length > 0 ? (
          recentPosts.map((post, index) => (
            <RecentPostCard key={post.id} post={post} index={index} timeLabel={formatPostAge(post.updatedAt || post.createdAt, t)} />
          ))
        ) : (
          <div className="min-h-[82px] rounded-[10px] border border-line bg-white px-5 py-5 text-sm font-semibold text-ink-muted shadow-[0_14px_34px_-28px_rgba(45,24,56,0.5)]">
            {t('dashboard.noPostsYet')}.
          </div>
        )}
      </div>
    </div>
  )
}

// Previously only Turkish and English were spelled out here; every language now uses its own words.
function formatPostAge(dateValue: string, t: TFunction) {
  const timestamp = new Date(dateValue).getTime()
  if (Number.isNaN(timestamp)) return ''

  const diffMs = Date.now() - timestamp
  const diffDays = Math.floor(diffMs / 86400000)

  if (diffDays <= 0) return t('common.today')
  if (diffDays === 1) return t('common.yesterday')
  if (diffDays < 7) return t('common.daysAgo', { count: diffDays })

  return new Date(timestamp).toLocaleDateString(uiLocale(), { month: 'short', day: 'numeric' })
}

function getRecentPostVisual(post: Post, index: number) {
  const domain = `${postDomains(post).join(' ')} ${post.title}`.toLowerCase()
  const palette = [
    { accent: '#2DA7B7', bg: '#E2F6F8', fg: '#168191', icon: <Activity size={21} strokeWidth={2.4} /> },
    { accent: '#5A84E8', bg: '#EAF0FF', fg: '#3562C7', icon: <BrainCircuit size={21} strokeWidth={2.25} /> },
    { accent: '#7D5AE8', bg: '#F0EAFF', fg: '#6543CA', icon: <HeartPulse size={21} strokeWidth={2.35} /> },
  ]

  if (domain.includes('neuro') || domain.includes('brain')) return palette[1]
  if (domain.includes('heart') || domain.includes('cardio') || domain.includes('ecg')) return index === 0 ? palette[0] : palette[2]
  return palette[index % palette.length]
}

function RecentPostCard({ post, index, timeLabel }: { post: Post; index: number; timeLabel: string }) {
  const visual = getRecentPostVisual(post, index)

  return (
    <Link
      to={`/posts/${post.id}`}
      className="group relative grid min-h-[82px] grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-4 overflow-hidden rounded-[10px] border border-line bg-white px-5 py-3.5 shadow-[0_16px_36px_-30px_rgba(45,24,56,0.55)] transition hover:-translate-y-0.5 hover:border-hai-teal hover:shadow-[0_22px_44px_-30px_rgba(45,24,56,0.62)]"
    >
      <span className="absolute inset-y-0 left-0 w-[3px]" style={{ backgroundColor: visual.accent }} />
      <span
        className="flex h-12 w-12 items-center justify-center rounded-[10px]"
        style={{ backgroundColor: visual.bg, color: visual.fg }}
      >
        {visual.icon}
      </span>

      <div className="min-w-0">
        <div className="truncate text-sm font-black leading-5 text-[#181431]">{post.title}</div>
        <div className="mt-1 flex min-w-0 items-center gap-2 text-sm font-semibold text-[#65708A]">
          <span className="truncate">{postDomains(post).join(' · ')}</span>
          {timeLabel && (
            <>
              <span className="h-1 w-1 shrink-0 rounded-full bg-[#8B94AA]" />
              <span className="shrink-0">{timeLabel}</span>
            </>
          )}
        </div>
      </div>

      <div className="flex items-center gap-4">
        <RecentPostStatusBadge status={post.status} />
        <ChevronRight size={19} className="text-ink-muted transition group-hover:translate-x-0.5 group-hover:text-hai-teal-dark" />
      </div>
    </Link>
  )
}

function RecentPostStatusBadge({ status }: { status: Post['status'] }) {
  const { t } = useTranslation()
  const config: Record<Post['status'], { label: string; className: string }> = {
    draft: {
      label: t('dashboard.status.draft'),
      className: 'bg-tone-gray-soft text-tone-gray',
    },
    active: {
      label: t('dashboard.status.open', { defaultValue: 'Open' }),
      className: 'bg-tone-green-soft text-tone-green',
    },
    meeting_scheduled: {
      label: t('dashboard.status.meeting_scheduled'),
      className: 'bg-tone-blue-soft text-tone-blue',
    },
    partner_found: {
      label: t('dashboard.status.partner_found'),
      className: 'bg-hai-plum text-white',
    },
    expired: {
      label: t('dashboard.status.expired'),
      className: 'bg-tone-amber-soft text-tone-amber',
    },
  }
  // Same colours as the status badges in Browse posts.
  const item = config[status]

  return (
    <span className={`min-w-[92px] rounded-[9px] px-3 py-2 text-center text-xs font-black uppercase leading-3 tracking-[0.04em] ${item.className}`}>
      {item.label}
    </span>
  )
}

function SavedPosts({ storePosts }: { storePosts: Post[] }) {
  const { t } = useTranslation()
  const [savedPosts, setSavedPosts] = useState<Post[]>([])

  useEffect(() => {
    const ids = Object.keys(localStorage)
      .filter(k => k.startsWith('saved_post_') && localStorage.getItem(k) === 'true')
      .map(k => k.replace('saved_post_', ''))

    if (ids.length === 0) { setSavedPosts([]); return }

    const fromStore = ids.map(id => storePosts.find(p => p.id === id)).filter(Boolean) as Post[]
    const missingIds = ids.filter(id => !storePosts.find(p => p.id === id))

    Promise.all(
      missingIds.map(id =>
        api.get<{ success: boolean; data: Post & { _id?: string } }>(`/posts/${id}`)
          .then(({ data }) => ({ ...data.data, id: data.data._id ?? data.data.id }))
          .catch(() => null)
      )
    ).then(fetched => {
      setSavedPosts([...fromStore, ...(fetched.filter(Boolean) as Post[])])
    })
  }, [storePosts])

  if (savedPosts.length === 0) return null

  const unsave = (id: string) => {
    localStorage.removeItem(`saved_post_${id}`)
    setSavedPosts(prev => prev.filter(p => p.id !== id))
  }

  return (
    <section className="mt-14">
      <div className="mb-6 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-hai-plum text-hai-teal-soft">
            <Bookmark size={16} fill="white" />
          </div>
          <h3 className="text-base font-black text-hai-plum">{t('dashboard.savedPosts')}</h3>
          <span className="rounded-full bg-hai-teal-soft px-2.5 py-0.5 text-xs font-black text-hai-plum">
            {savedPosts.length}
          </span>
        </div>
        <Link to={ROUTES.POSTS} className="flex items-center gap-2 text-sm font-black text-hai-teal-dark transition hover:text-hai-plum">
          {t('dashboard.browseAll')} <ArrowRight size={14} />
        </Link>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {savedPosts.map(post => (
          <Card key={post.id} padding="sm" interactive className="group relative rounded-[20px]">
            <IconButton
              onClick={() => unsave(post.id)}
              label={t('dashboard.removeFromSaved')}
              icon={<Bookmark size={15} fill="#8AC6D0" />}
              variant="ghost"
              size="sm"
              className="absolute right-3 top-3 text-hai-teal-dark opacity-0 group-hover:opacity-100 hover:text-hai-plum"
            />
            <Link to={`/posts/${post.id}`} className="block">
              <div className="mb-2 line-clamp-2 text-[14.5px] font-black text-hai-plum leading-snug pr-6">
                {post.title}
              </div>
              <div className="text-[12.5px] font-semibold text-ink-muted mb-3">{postDomains(post).join(' · ')}</div>
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-ink-muted">{post.authorName}</span>
                <StatusPill status={post.status} />
              </div>
            </Link>
          </Card>
        ))}
      </div>
    </section>
  )
}

function StatusPill({ status }: { status: Post['status'] }) {
  const { t } = useTranslation()
  return (
    <Badge variant="primary" size="sm" className="mt-1 px-4 py-1.5 text-center text-hai-teal-soft">
      {t(`dashboard.status.${status}`, { defaultValue: status })}
    </Badge>
  )
}

function UpcomingMeetings({
  meetings,
  userId,
  isError,
  onRetry,
}: {
  meetings: Meeting[]
  userId: string
  isError: boolean
  onRetry: () => void
}) {
  const { t } = useTranslation()
  const visibleMeetings = meetings.slice(0, 3)
  const positions = ['left-[312px] top-[76px]', 'left-[112px] top-[210px]', 'left-[334px] top-[270px]']

  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <h3 className="text-base font-black text-hai-plum">{t('dashboard.upcomingMeetings')}</h3>
        <Link to={ROUTES.MEETINGS} className="flex items-center gap-6 text-sm font-black text-hai-teal-dark transition hover:text-hai-plum">
          {t('common.viewAll')}
          <ArrowRight size={16} />
        </Link>
      </div>

      {isError && visibleMeetings.length === 0 ? (
        <div role="alert" className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-red-200 bg-red-50 px-5 py-4 text-sm font-semibold text-red-700">
          <span>{t('meetings.loadError')}</span>
          <button
            type="button"
            onClick={onRetry}
            className="rounded-full border border-red-300 bg-white px-4 py-1.5 text-xs font-black text-red-700 transition hover:bg-red-100"
          >
            {t('postDetail.tryAgain')}
          </button>
        </div>
      ) : (
      <>
      {/* Mobile: simple list */}
      <div className="mt-4 xl:hidden">
        {visibleMeetings.length === 0 ? (
          <p className="text-sm font-semibold text-ink-muted">{t('dashboard.noPendingMeetings')}</p>
        ) : (
          <div className="flex flex-col gap-3">
            {visibleMeetings.map(meeting => {
              const isRequester = meeting.requesterId === userId
              const partner = isRequester ? meeting.ownerName : meeting.requesterName
              const slot = meeting.confirmedSlot ?? meeting.proposedSlots[0]
              return (
                <Link key={meeting.id} to={ROUTES.MEETINGS} className="flex items-center gap-4 rounded-2xl border border-line bg-white px-4 py-3 transition hover:border-hai-teal">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-hai-plum text-xs font-black tracking-normal text-hai-teal">
                    {partner.split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <div className="truncate text-sm font-black text-hai-plum">{partner}</div>
                    <div className="truncate text-xs font-semibold text-ink-muted">
                      {slot ? `${slot.date} · ${slot.time}` : t('dashboard.slotPending')} · {meeting.status}
                    </div>
                  </div>
                </Link>
              )
            })}
          </div>
        )}
      </div>

      {/* Desktop: orbit widget */}
      <div className="relative mx-auto hidden h-[360px] w-[520px] xl:block">
        <div className="absolute left-[88px] top-[34px] h-[330px] w-[330px] rounded-full border border-line" />
        <div className="absolute left-[128px] top-[74px] h-[250px] w-[250px] rounded-full border border-line" />
        <div className="absolute left-[168px] top-[114px] h-[170px] w-[170px] rounded-full border border-line" />
        <div className="absolute left-[206px] top-[152px] flex h-[94px] w-[94px] items-center justify-center rounded-full bg-hai-teal-soft">
          <div className="flex h-[48px] w-[48px] items-center justify-center rounded-full bg-hai-lime text-hai-plum">
            <CalendarDays size={23} strokeWidth={2.4} />
          </div>
        </div>

        {visibleMeetings.map((meeting, index) => (
          <MeetingAvatar
            key={meeting.id}
            meeting={meeting}
            userId={userId}
            className={positions[index]}
            imageSrc={index === 1 ? '/images/engineer-portrait.png' : '/images/clinician-portrait.png'}
          />
        ))}

        <div className="absolute left-[200px] top-[248px] w-[120px] text-center">
          {visibleMeetings.length === 0 ? (
            <>
              <div className="text-lg font-black text-hai-plum">{t('dashboard.allCaughtUp')}</div>
              <div className="mt-2 text-base font-semibold leading-6 text-ink-muted">
                {t('dashboard.noPendingMeetings')}
              </div>
            </>
          ) : (
            <>
              <div className="text-lg font-black text-hai-plum">{visibleMeetings.length} {t('dashboard.upcoming')}</div>
              <div className="mt-2 text-base font-semibold leading-6 text-ink-muted">
                {t('dashboard.hoverProfiles')}
              </div>
            </>
          )}
        </div>
      </div>
      </>
      )}
    </div>
  )
}

function MeetingAvatar({
  meeting,
  userId,
  imageSrc,
  className,
}: {
  meeting: Meeting
  userId: string
  imageSrc: string
  className: string
}) {
  const { t } = useTranslation()
  const isRequester = meeting.requesterId === userId
  const partner = isRequester ? meeting.ownerName : meeting.requesterName
  const slot = meeting.confirmedSlot ?? meeting.proposedSlots[0]
  const statusLabel = t(`meetings.status.${meeting.status}`, { defaultValue: meeting.status })
  const dateLabel = slot
    ? new Date(`${slot.date}T${slot.time}`).toLocaleDateString(uiLocale(), { month: 'short', day: 'numeric', year: 'numeric' })
    : t('dashboard.slotPending')

  const tooltipId = `meeting-tip-${meeting.id}`
  const tooltipContent = `${partner} · ${meeting.postTitle} · ${statusLabel} · ${dateLabel}`

  return (
    <div
      className={`group absolute flex h-[54px] w-[54px] items-center justify-center rounded-full bg-white shadow-[0_10px_28px_-18px_rgba(45,24,56,0.6)] ${className}`}
      tabIndex={0}
      role="button"
      aria-describedby={tooltipId}
      aria-label={`Meeting with ${partner}`}
    >
      <img src={imageSrc} alt={partner} className="h-[38px] w-[38px] rounded-full object-cover" />
      <div
        id={tooltipId}
        role="tooltip"
        aria-label={tooltipContent}
        className="pointer-events-none absolute left-1/2 top-[62px] z-20 w-[230px] -translate-x-1/2 translate-y-2 rounded-2xl border border-line bg-white px-4 py-3 text-left opacity-0 shadow-[0_24px_60px_-28px_rgba(45,24,56,0.45)] transition group-hover:translate-y-0 group-hover:opacity-100 group-focus:translate-y-0 group-focus:opacity-100"
      >
        <div className="truncate text-sm font-black text-hai-plum">{partner}</div>
        <div className="mt-1 line-clamp-2 text-xs font-semibold leading-4 text-ink-muted">{meeting.postTitle}</div>
        <div className="mt-3 flex items-center justify-between gap-3 text-xs font-black uppercase tracking-[0.12em] text-ink-muted">
          <span>{statusLabel}</span>
          <span>{slot ? slot.time : ''}</span>
        </div>
        <div className="mt-1 text-xs font-bold text-ink-muted">{dateLabel}</div>
      </div>
    </div>
  )
}
