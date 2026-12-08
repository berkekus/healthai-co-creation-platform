import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Bell, Calendar, Check, FileText, Filter, MessageSquare, Shield, Star, Users } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useAuthStore } from '../../store/authStore'
import { useNotificationStore } from '../../store/notificationStore'
import { useSlowRequestHint } from '../../hooks/useSlowRequestHint'
import { SkeletonCircle, SkeletonLine } from '../../components/ui/Skeleton'
import type { Notification, NotificationType } from '../../types/common.types'
import { getNotificationContent } from '../../utils/notificationContent'
import { timeAgo } from '../../utils/timeAgo'

type FilterTab = 'all' | 'unread' | 'meetings' | 'posts' | 'system'

const MEETING_TYPES: NotificationType[] = [
  'meeting_request', 'meeting_accepted', 'meeting_declined', 'meeting_cancelled', 'meeting_completed',
]
const POST_TYPES: NotificationType[] = [
  'post_closed', 'post_status_changed', 'partner_found', 'interest_received', 'new_comment', 'feedback_reminder',
]
const SYSTEM_TYPES: NotificationType[] = ['account_activity', 'new_message']

function getIconStyle(type: NotificationType): { Icon: typeof Bell; bg: string; color: string } {
  if (type === 'meeting_declined' || type === 'meeting_cancelled') return { Icon: Calendar, bg: '#F7EDEE', color: '#B64B55' }
  if (type === 'meeting_request' || type === 'meeting_accepted' || type === 'meeting_completed') return { Icon: Calendar, bg: '#E8F4F7', color: '#6FB8C4' }
  if (type === 'partner_found' || type === 'feedback_reminder') return { Icon: Users, bg: '#E8F4F7', color: '#6FB8C4' }
  if (type === 'interest_received') return { Icon: Star, bg: '#E3DCD2', color: '#36213E' }
  if (type === 'post_closed' || type === 'post_status_changed') return { Icon: FileText, bg: '#E8F4F7', color: '#6FB8C4' }
  if (type === 'account_activity') return { Icon: Shield, bg: '#EEF0F3', color: '#36213E' }
  if (type === 'new_message' || type === 'new_comment') return { Icon: MessageSquare, bg: '#E8F4F7', color: '#6FB8C4' }
  return { Icon: Bell, bg: '#EEF0F3', color: '#6F6878' }
}

export default function NotificationsPage() {
  const { t } = useTranslation()
  const { user } = useAuthStore()
  const { getByUser, fetchByUser, markRead, markAllRead, listStatus } = useNotificationStore()
  const navigate = useNavigate()
  const [activeTab, setActiveTab] = useState<FilterTab>('all')
  const [filterOpen, setFilterOpen] = useState(false)
  const filterRef = useRef<HTMLDivElement>(null)

  // The header filter menu closes like any other popup: Escape or a click elsewhere.
  useEffect(() => {
    if (!filterOpen) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setFilterOpen(false) }
    const onPointer = (e: MouseEvent) => {
      if (filterRef.current && !filterRef.current.contains(e.target as Node)) setFilterOpen(false)
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('mousedown', onPointer)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('mousedown', onPointer)
    }
  }, [filterOpen])

  useEffect(() => {
    if (user) fetchByUser(user.id)
  }, [user?.id, fetchByUser])

  const all = user ? getByUser(user.id) : []

  // Without these, a slow or failed fetch looked exactly like "you have no notifications".
  const showSkeleton = (listStatus === 'idle' || listStatus === 'loading') && all.length === 0
  const showLoadError = listStatus === 'error' && all.length === 0
  const showRefreshError = listStatus === 'error' && all.length > 0
  const isSlow = useSlowRequestHint(listStatus === 'loading')
  const retry = () => { if (user) fetchByUser(user.id) }
  // Until the list has loaded, a "0" per filter would be a guess, and so would disabling it.
  const countsKnown = !showSkeleton && !showLoadError

  const filtered =
    activeTab === 'all'      ? all :
    activeTab === 'unread'   ? all.filter(n => !n.isRead) :
    activeTab === 'meetings' ? all.filter(n => MEETING_TYPES.includes(n.type)) :
    activeTab === 'posts'    ? all.filter(n => POST_TYPES.includes(n.type)) :
    all.filter(n => SYSTEM_TYPES.includes(n.type))

  const counts: Record<FilterTab, number> = {
    all:      all.length,
    unread:   all.filter(n => !n.isRead).length,
    meetings: all.filter(n => MEETING_TYPES.includes(n.type)).length,
    posts:    all.filter(n => POST_TYPES.includes(n.type)).length,
    system:   all.filter(n => SYSTEM_TYPES.includes(n.type)).length,
  }

  const handleClick = (n: Notification) => {
    markRead(n.id)
    if (n.linkTo) navigate(n.linkTo)
  }

  const tabs: { key: FilterTab; label: string; icon: React.ReactNode }[] = [
    { key: 'all',      label: t('notificationsPage.tabs.all'),      icon: <Bell size={16} strokeWidth={1.8} /> },
    { key: 'unread',   label: t('notificationsPage.tabs.unread'),   icon: <UnreadDotIcon /> },
    { key: 'meetings', label: t('notificationsPage.tabs.meetings'), icon: <Calendar size={16} strokeWidth={1.8} /> },
    { key: 'posts',    label: t('notificationsPage.tabs.posts'),    icon: <FileText size={16} strokeWidth={1.8} /> },
    { key: 'system',   label: t('notificationsPage.tabs.system'),   icon: <Shield size={16} strokeWidth={1.8} /> },
  ]

  const activeLabel = tabs.find(tb => tb.key === activeTab)?.label ?? t('notificationsPage.tabs.all')

  return (
    <div className="min-h-screen bg-hai-offwhite font-body">
      <div className="max-w-[1320px] mx-auto px-6 pt-8 pb-20 flex gap-5 items-start">

        {/* ── SIDEBAR (wide screens; narrow screens use the header filter menu) ── */}
        <aside className="hidden md:block w-[256px] shrink-0 bg-white rounded-2xl border border-line overflow-hidden">
          <div className="px-5 pt-5 pb-4 border-b border-line">
            <div className="flex items-center gap-2.5 text-base font-black text-hai-plum">
              <Bell size={17} strokeWidth={2} />
              {t('notificationsPage.title')}
            </div>
          </div>

          <nav className="p-2 pb-3">
            {tabs.map(t => {
              const active = activeTab === t.key
              const count  = counts[t.key]
              const unavailable = countsKnown && count === 0 && t.key !== 'all'
              return (
                <button
                  key={t.key}
                  onClick={() => setActiveTab(t.key)}
                  disabled={unavailable}
                  className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-sm font-semibold transition-colors ${
                    active
                      ? 'bg-hai-teal-soft text-hai-teal-dark'
                      : unavailable
                        ? 'text-ink-faint cursor-not-allowed'
                        : 'text-ink-muted hover:bg-surface-muted hover:text-hai-plum'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <span className={active ? 'text-hai-teal-dark' : unavailable ? 'text-ink-faint' : 'text-ink-muted'}>
                      {t.icon}
                    </span>
                    {t.label}
                  </div>
                  {countsKnown && (
                    <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${
                      active ? 'bg-hai-teal-dark/10 text-hai-teal-dark'
                      : count === 0 ? 'text-ink-faint'
                      : 'bg-surface-muted text-ink-muted'
                    }`}>
                      {count}
                    </span>
                  )}
                </button>
              )
            })}
          </nav>

          {/* Stay in the loop */}
          <div className="mx-3 mb-4 p-4 bg-hai-teal-soft rounded-xl text-center">
            <div className="w-12 h-12 rounded-full bg-hai-lime flex items-center justify-center mx-auto mb-3">
              <Bell size={20} strokeWidth={1.8} className="text-hai-teal" />
            </div>
            <div className="text-sm font-black text-hai-plum mb-1">{t('notificationsPage.stayInLoop')}</div>
            <p className="text-xs text-ink-muted leading-relaxed mb-3">{t('notificationsPage.enableDesc')}</p>
            <button
              onClick={() => Notification.requestPermission()}
              className="w-full py-2 rounded-full border border-hai-teal-dark text-hai-teal-dark text-xs font-bold hover:bg-hai-plum hover:border-hai-plum hover:text-white transition-colors"
            >
              {t('notificationsPage.enableBtn')}
            </button>
          </div>
        </aside>

        {/* ── MAIN ── */}
        <main className="flex-1 min-w-0 bg-white rounded-2xl border border-line overflow-hidden">
          {/* Header */}
          <div className="px-7 pt-6 pb-5 border-b border-line flex items-start justify-between gap-4">
            <div>
              <h1 className="text-xl font-black text-hai-plum">{activeLabel}</h1>
              <p className="text-sm text-ink-muted mt-0.5">
                {showSkeleton ? t('common.loading')
                  : showLoadError ? null
                  : filtered.length === 0
                  ? t('notificationsPage.allCaughtUp')
                  : t('notificationsPage.count', { count: filtered.length })}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0 pt-0.5">
              {counts.unread > 0 && (
                <button
                  onClick={() => user && markAllRead(user.id)}
                  className="flex items-center gap-2 px-4 py-2 rounded-xl border border-line text-sm font-bold text-hai-plum hover:border-hai-teal hover:text-hai-teal transition-colors"
                >
                  <Check size={14} strokeWidth={2.5} />
                  {t('notificationsPage.markAllRead')}
                </button>
              )}
              <div ref={filterRef} className="relative md:hidden">
                <button
                  type="button"
                  onClick={() => setFilterOpen(open => !open)}
                  aria-label={t('notificationsPage.filter')}
                  aria-haspopup="menu"
                  aria-expanded={filterOpen}
                  className={`w-10 h-10 rounded-xl border flex items-center justify-center transition-colors ${
                    filterOpen || activeTab !== 'all'
                      ? 'border-hai-teal text-hai-teal-dark bg-hai-teal-soft'
                      : 'border-line text-ink-muted hover:border-hai-teal hover:text-hai-teal'
                  }`}
                >
                  <Filter size={15} strokeWidth={2} aria-hidden="true" />
                </button>
                {filterOpen && (
                  <div
                    role="menu"
                    aria-label={t('notificationsPage.filter')}
                    className="absolute right-0 top-12 z-30 w-60 rounded-2xl border border-line bg-white p-2 shadow-[0_20px_50px_-20px_rgba(54,33,62,0.25)]"
                  >
                    {tabs.map(tab => {
                      const count = counts[tab.key]
                      const unavailable = countsKnown && count === 0 && tab.key !== 'all'
                      return (
                        <button
                          key={tab.key}
                          type="button"
                          role="menuitemradio"
                          aria-checked={activeTab === tab.key}
                          disabled={unavailable}
                          onClick={() => { setActiveTab(tab.key); setFilterOpen(false) }}
                          className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-sm font-semibold transition-colors ${
                            activeTab === tab.key
                              ? 'bg-hai-teal-soft text-hai-teal-dark'
                              : unavailable ? 'cursor-not-allowed text-ink-faint' : 'text-ink-muted hover:bg-surface-muted hover:text-hai-plum'
                          }`}
                        >
                          <span className="flex items-center gap-2.5">
                            <span aria-hidden="true">{tab.icon}</span>
                            {tab.label}
                          </span>
                          {countsKnown && <span className="text-xs font-bold">{count}</span>}
                        </button>
                      )
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>

          {showRefreshError && (
            <div role="alert" className="flex flex-wrap items-center justify-between gap-3 border-b border-error-line bg-error-soft px-7 py-3 text-sm font-semibold text-error">
              <span>{t('notificationsPage.refreshError')}</span>
              <button type="button" onClick={retry} className="font-black underline underline-offset-2 hover:text-hai-plum">
                {t('notificationsPage.retry')}
              </button>
            </div>
          )}

          {/* Notification rows */}
          <div className="divide-y divide-hai-offwhite">
            {showSkeleton ? (
              <div role="status" aria-label={t('common.loading')}>
                {[0, 1, 2, 3].map(i => (
                  <div key={i} className="flex items-start gap-4 px-7 py-4">
                    <SkeletonCircle size={40} />
                    <div className="flex flex-1 flex-col gap-2 pt-1">
                      <SkeletonLine width="45%" />
                      <SkeletonLine width="80%" />
                    </div>
                  </div>
                ))}
                {isSlow && <p className="px-7 pb-5 text-sm font-semibold text-ink-muted">{t('authPage.wakingServer')}</p>}
              </div>
            ) : showLoadError ? (
              <div role="alert" className="py-16 text-center">
                <p className="text-sm font-semibold text-error">{t('notificationsPage.loadError')}</p>
                <button
                  type="button"
                  onClick={retry}
                  className="mt-4 inline-flex items-center rounded-xl bg-hai-plum px-5 py-2.5 text-sm font-bold text-white transition-colors hover:bg-black"
                >
                  {t('notificationsPage.retry')}
                </button>
              </div>
            ) : filtered.length === 0 ? (
              <div className="py-16 text-center">
                <div className="w-12 h-12 rounded-full bg-surface-muted flex items-center justify-center mx-auto mb-3">
                  <Bell size={20} className="text-line-strong" />
                </div>
                <p className="text-sm font-semibold text-ink-muted">{t('notificationsPage.none')}</p>
              </div>
            ) : (
              filtered.map(n => {
                const { Icon, bg, color } = getIconStyle(n.type)
                const content = getNotificationContent(n, t)
                return (
                  <button
                    type="button"
                    key={n.id}
                    onClick={() => handleClick(n)}
                    className={`flex w-full cursor-pointer items-start gap-4 px-7 py-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-hai-focus focus-visible:ring-inset ${
                      n.isRead ? 'hover:bg-hai-offwhite' : 'bg-hai-offwhite hover:bg-hai-teal-soft'
                    }`}
                  >
                    {/* Icon with unread indicator */}
                    <div className="relative shrink-0 mt-0.5">
                      {!n.isRead && (
                        <span className="absolute -left-3 top-1/2 -translate-y-1/2 w-2 h-2 rounded-full bg-hai-teal" />
                      )}
                      <div
                        className="w-11 h-11 rounded-full flex items-center justify-center"
                        style={{ backgroundColor: bg }}
                      >
                        <Icon size={20} strokeWidth={1.8} style={{ color }} />
                      </div>
                    </div>

                    {/* Content */}
                    <div className="flex-1 min-w-0">
                      <div className={`text-sm leading-snug ${
                        n.isRead ? 'text-hai-plum font-semibold' : 'text-hai-plum font-bold'
                      }`}>
                        {content.title}
                      </div>
                      <div className="text-sm text-ink-muted mt-0.5 truncate">{content.body}</div>
                    </div>

                    {/* Time + dot */}
                    <div className="flex items-center gap-2.5 shrink-0 mt-1">
                      <span className="text-xs text-ink-muted font-semibold whitespace-nowrap">
                        {timeAgo(n.createdAt, t)}
                      </span>
                      {!n.isRead && (
                        <span className="w-2 h-2 rounded-full bg-hai-teal shrink-0" />
                      )}
                    </div>
                  </button>
                )
              })
            )}
          </div>

          {filtered.length > 0 && (
            <div className="py-5 text-center text-xs text-ink-muted font-semibold border-t border-hai-offwhite">
              {t('notificationsPage.noMore')}
            </div>
          )}
        </main>
      </div>
    </div>
  )
}

function UnreadDotIcon() {
  return (
    <div className="w-4 h-4 rounded-full border-2 border-current flex items-center justify-center">
      <div className="w-1.5 h-1.5 rounded-full bg-current" />
    </div>
  )
}
