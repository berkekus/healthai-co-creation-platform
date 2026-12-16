import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useLocation } from 'react-router-dom'
import { Bell, Calendar, FileText, Menu, MessageSquare, Star, Users, X, LogOut, User, Settings, LayoutDashboard } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useAuthStore } from '../../store/authStore'
import { useNotificationStore } from '../../store/notificationStore'
import { useConversationStore } from '../../store/conversationStore'
import LanguageToggle from '../ui/LanguageToggle'
import { Badge, IconButton, IconLink } from '../ui'
import { ROUTES } from '../../constants/routes'
import type { NotificationType, Notification } from '../../types/common.types'
import { getNotificationContent } from '../../utils/notificationContent'
import { timeAgo } from '../../utils/timeAgo'
import { resolveAvatarUrl as resolveAvatar } from '../../utils/avatarImage'

function NotifIcon({ type }: { type: NotificationType }) {
  const base = 'flex items-center justify-center w-9 h-9 rounded-xl shrink-0'
  switch (type) {
    case 'meeting_request':
    case 'meeting_accepted':
    case 'meeting_declined':
    case 'meeting_cancelled':
    case 'meeting_completed':
      return <span className={`${base} bg-hai-teal-soft`}><Calendar size={15} className="text-hai-teal" /></span>
    case 'post_closed':
    case 'post_status_changed':
      return <span className={`${base} bg-hai-teal-soft`}><FileText size={15} className="text-hai-teal-dark" /></span>
    case 'partner_found':
      return <span className={`${base} bg-hai-teal-soft`}><Users size={15} className="text-hai-teal" /></span>
    case 'interest_received':
      return <span className={`${base} bg-hai-teal-soft`}><Star size={15} className="text-hai-teal" /></span>
    case 'new_message':
    case 'new_comment':
      return <span className={`${base} bg-hai-teal-soft`}><MessageSquare size={15} className="text-hai-teal" /></span>
    default:
      return <span className={`${base} bg-surface-muted`}><Bell size={15} className="text-ink-muted" /></span>
  }
}

function NotifDropdown({
  items,
  unread,
  onMarkAllRead,
  onViewAll,
  onNavigate,
}: {
  items: Notification[]
  unread: number
  onMarkAllRead: () => void
  onViewAll: () => void
  onNavigate: (linkTo?: string) => void
}) {
  const { t } = useTranslation()
  return (
    <div className="absolute right-0 top-[calc(100%+10px)] z-[60] w-[340px] max-w-[calc(100vw-1.5rem)] rounded-2xl border border-line bg-white shadow-[0_20px_60px_-20px_rgba(45,24,56,0.22)] overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-5 py-4 border-b border-line">
        <span className="text-sm font-black text-hai-plum">{t('notif.title')}</span>
        {unread > 0 && (
          <button
            onClick={onMarkAllRead}
            className="cursor-pointer text-xs font-bold text-hai-teal-dark hover:text-hai-plum transition-colors"
          >
            {t('notif.markAllRead')}
          </button>
        )}
      </div>

      {/* Items */}
      {items.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-2 py-10 text-center">
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-surface-muted">
            <Bell size={18} className="text-ink-muted" />
          </span>
          <p className="text-sm font-semibold text-ink-muted">{t('notif.empty')}</p>
        </div>
      ) : (
        <ul>
          {items.map(n => {
            const content = getNotificationContent(n, t)
            return <li key={n.id}>
              <button
                onClick={() => onNavigate(n.linkTo)}
                className="flex w-full cursor-pointer items-start gap-3 px-5 py-3.5 text-left transition-colors hover:bg-hai-offwhite"
              >
                <NotifIcon type={n.type} />
                <div className="min-w-0 flex-1">
                  <p className={`text-sm leading-snug ${n.isRead ? 'font-semibold text-ink-muted' : 'font-black text-hai-plum'}`}>
                    {content.title}
                  </p>
                  <p className="mt-0.5 truncate text-xs font-semibold text-ink-muted">{content.body}</p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-2 pt-0.5">
                  <span className="whitespace-nowrap text-xs font-semibold text-ink-muted">{timeAgo(n.createdAt, t)}</span>
                  {!n.isRead && <span className="h-2 w-2 rounded-full bg-hai-teal" />}
                </div>
              </button>
            </li>
          })}
        </ul>
      )}

      {/* Footer */}
      <div className="border-t border-line px-5 py-3.5">
        <button
          onClick={onViewAll}
          className="flex cursor-pointer items-center gap-1.5 text-sm font-bold text-hai-teal-dark hover:text-hai-plum transition-colors"
        >
          {t('notif.viewAll')}
          <span className="text-base leading-none">→</span>
        </button>
      </div>
    </div>
  )
}

/**
 * The one header of the site. `variant="landing"` floats it over the landing hero
 * (see-through until the page scrolls); everywhere else it is the solid sticky bar.
 */
export default function Navbar({ variant = 'app' }: { variant?: 'app' | 'landing' }) {
  const { t } = useTranslation()
  const isLanding = variant === 'landing'
  const [scrolled, setScrolled] = useState(() => typeof window !== 'undefined' && window.scrollY >= 8)
  const { user, logout } = useAuthStore()
  const { unreadCount, fetchByUser: fetchNotifs, getByUser, markAllRead } = useNotificationStore()
  const navigate = useNavigate()
  const location = useLocation()
  const [menuOpen, setMenuOpen] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)
  const [notifOpen, setNotifOpen] = useState(false)
  const profileRef = useRef<HTMLDivElement>(null)
  const notifRef = useRef<HTMLDivElement>(null)
  const notifTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const unread = user ? unreadCount(user.id) : 0
  // Kept fresh by FloatingChat's polling; read here so messages are reachable from the header too.
  const unreadMessages = useConversationStore(s => s.unreadCount)
  const recentNotifs = user ? getByUser(user.id).slice(0, 5) : []

  const handleNotifEnter = () => {
    if (notifTimer.current) clearTimeout(notifTimer.current)
    setNotifOpen(true)
    if (user) fetchNotifs()
  }

  const handleNotifLeave = () => {
    notifTimer.current = setTimeout(() => setNotifOpen(false), 150)
  }

  const closeNotif = () => {
    if (notifTimer.current) clearTimeout(notifTimer.current)
    setNotifOpen(false)
  }

  // What the platform is, for guests and members alike; the landing sections are reached by hash.
  // Stories (/stories) stays wired and reachable directly, but is hidden from the main bar until stories are published.
  const infoLinks: { to: string; label: string }[] = [
    { to: '/#how',       label: t('landing.nav.how') },
    { to: '/#trust',     label: t('landing.nav.trust') },
    { to: ROUTES.ABOUT,  label: t('nav.about') },
  ]

  const navLinks: { to: string; label: string }[] = [
    { to: ROUTES.DASHBOARD, label: t('nav.dashboard') },
    { to: ROUTES.POSTS,     label: t('nav.browse') },
    { to: ROUTES.MEETINGS,  label: t('nav.meetings') },
  ]
  // Admin stays out of the desktop row: with it, Turkish and Spanish labels overflow the header at
  // 1280px. Admins reach it from the avatar menu, and below xl from the drawer.
  const adminLinks: { to: string; label: string }[] = user?.role === 'admin' ? [{ to: ROUTES.ADMIN, label: t('nav.admin') }] : []

  const handleLogout = () => {
    logout()
    navigate(ROUTES.HOME)
    setProfileOpen(false)
  }

  useEffect(() => {
    if (!profileOpen) return
    const onDoc = (e: MouseEvent) => {
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) setProfileOpen(false)
    }
    document.addEventListener('mousedown', onDoc)
    return () => document.removeEventListener('mousedown', onDoc)
  }, [profileOpen])

  // Close notification dropdown and profile menu on Escape
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      if (notifOpen) closeNotif()
      if (profileOpen) setProfileOpen(false)
      if (menuOpen) setMenuOpen(false)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [notifOpen, profileOpen, menuOpen])

  // Close notification dropdown on outside click
  useEffect(() => {
    if (!notifOpen) return
    const onDoc = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) closeNotif()
    }
    document.addEventListener('mousedown', onDoc)
    return () => document.removeEventListener('mousedown', onDoc)
  }, [notifOpen])

  useEffect(() => {
    if (!isLanding) return
    const onScroll = () => setScrolled(window.scrollY >= 8)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [isLanding])

  // Hash links point at landing sections, which are never "the page you are on".
  const isActive = (to: string) =>
    to.startsWith('/#')
      ? false
      : to === ROUTES.DASHBOARD
        ? location.pathname === to
        : location.pathname === to || location.pathname.startsWith(to + '/')

  const linkClass = (to: string) =>
    `px-3 xl:px-4 py-2.5 rounded-full text-sm font-bold whitespace-nowrap transition-colors duration-200 ease-in-out ${
      isActive(to)
        ? 'bg-hai-mint/55 text-hai-plum'
        : 'text-neutral-600 hover:text-neutral-900 hover:bg-black/5'
    }`

  const drawerLinks = user
    ? [...infoLinks, ...navLinks, ...adminLinks, { to: ROUTES.MESSAGES, label: unreadMessages > 0 ? t('nav.messagesUnread', { n: unreadMessages }) : t('nav.messages') }]
    : infoLinks

  const headerClass = isLanding
    ? `fixed inset-x-0 top-0 z-50 h-[76px] backdrop-blur-md border-b font-body transition-colors duration-300 ${
        scrolled ? 'bg-white/90 border-line' : 'bg-white/25 border-transparent'
      }`
    : 'sticky top-0 z-50 h-[76px] bg-white/90 backdrop-blur-md border-b border-line font-body'

  return (
    <header className={headerClass} data-scrolled={isLanding ? String(scrolled) : undefined}>
      <div className="max-w-[1640px] mx-auto h-full px-4 sm:px-6 xl:px-10 2xl:px-0 flex items-center justify-between gap-2 sm:gap-4 xl:gap-8">

        {/* Brand — Erasmus+ funding mark sits left of the HealthAI lockup.
            Signed in, the right-hand cluster runs to ~242px, so under sm the
            funding mark and the divider stand down: the two together do not
            fit beside it at 375px and the whole app scrolls sideways. The
            header gap tightens there too, for 360px Android phones. */}
        <Link to={ROUTES.HOME} className="flex items-center gap-1.5 sm:gap-2 md:gap-3 shrink-0">
          <img src="/images/erasmus-logo.png" alt="Erasmus+" className="hidden sm:block h-9 md:h-11 w-auto" />
          <span aria-hidden className="hidden sm:block h-6 w-px bg-neutral-200" />
          <img src="/images/healthailogo.svg" alt="HealthAI" className="h-5 sm:h-6 md:h-7 w-auto" />
        </Link>

        {/* Links sit beside the logo: what the platform is (How it works, Trust, About), then,
            signed in, where you work. For guests, the info links plus the two auth buttons and
            language toggle overlap at 768–900px (tablet), so they join the row from lg (1024px).
            Signed in, six labels plus the right-hand cluster only fit from xl; below that the drawer carries them. */}
        <nav className={`hidden ${user ? 'xl:flex' : 'lg:flex'} min-w-0 flex-1 items-center gap-0.5 xl:gap-1`}>
          {infoLinks.map(({ to, label }) => (
            <Link key={to} to={to} className={linkClass(to)}>{label}</Link>
          ))}
          {user && (
            <>
              <span aria-hidden className="mx-2 h-5 w-px bg-neutral-200" />
              {navLinks.map(({ to, label }) => (
                <Link key={to} to={to} aria-current={isActive(to) ? 'page' : undefined} className={linkClass(to)}>{label}</Link>
              ))}
            </>
          )}
        </nav>

        {/* Right cluster */}
        <div className="flex items-center gap-2 md:gap-3 shrink-0">
          {user ? (
            <>
              {/* Messages — below sm the drawer carries it, so the header does not overflow at 375px */}
              <IconLink
                to={ROUTES.MESSAGES}
                label={unreadMessages > 0 ? t('nav.messagesUnread', { n: unreadMessages }) : t('nav.messages')}
                aria-current={isActive(ROUTES.MESSAGES) ? 'page' : undefined}
                size="lg"
                variant={isActive(ROUTES.MESSAGES) ? 'soft' : 'default'}
                className="hidden sm:inline-flex"
                icon={(
                  <>
                    <MessageSquare size={17} />
                    {unreadMessages > 0 && (
                      <span className="count-halo absolute -top-1 -right-0.5 font-mono text-[13px] font-black leading-none text-hai-plum">
                        {unreadMessages > 9 ? '9+' : unreadMessages}
                      </span>
                    )}
                  </>
                )}
              />

              {/* Notifications with hover dropdown */}
              <div
                ref={notifRef}
                className="relative"
                onMouseEnter={handleNotifEnter}
                onMouseLeave={handleNotifLeave}
              >
                <IconButton
                  onClick={() => navigate(ROUTES.NOTIFICATIONS)}
                  onFocus={handleNotifEnter}
                  onBlur={handleNotifLeave}
                  label={unread > 0 ? t('nav.notificationsUnread', { n: unread }) : t('nav.notifications')}
                  aria-expanded={notifOpen}
                  aria-haspopup="listbox"
                  size="lg"
                  icon={(
                    <>
                      <Bell size={17} />
                      {unread > 0 && (
                        <span className="count-halo absolute -top-1 -right-0.5 font-mono text-[13px] font-black leading-none text-hai-plum">
                          {unread > 9 ? '9+' : unread}
                        </span>
                      )}
                    </>
                  )}
                />

                {notifOpen && (
                  <NotifDropdown
                    items={recentNotifs}
                    unread={unread}
                    onMarkAllRead={() => markAllRead(user.id)}
                    onViewAll={() => { navigate(ROUTES.NOTIFICATIONS); setNotifOpen(false) }}
                    onNavigate={(linkTo) => {
                      if (linkTo) navigate(linkTo)
                      else navigate(ROUTES.NOTIFICATIONS)
                      setNotifOpen(false)
                    }}
                  />
                )}
              </div>

              {/* Avatar / profile dropdown */}
              <div className="relative" ref={profileRef}>
                <button
                  onClick={() => setProfileOpen(o => !o)}
                  aria-label={t('nav.accountMenu')}
                  aria-haspopup="menu"
                  aria-expanded={profileOpen}
                  className="w-12 h-12 cursor-pointer rounded-full overflow-hidden bg-hai-mint text-hai-plum font-bold text-xs font-body flex items-center justify-center border border-hai-teal/40 hover:border-hai-plum transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-hai-focus focus-visible:ring-offset-2"
                >
                  {resolveAvatar(user.avatarUrl)
                    ? <img src={resolveAvatar(user.avatarUrl)} alt={user.name} className="w-full h-full object-cover" onError={e => { const btn = (e.currentTarget as HTMLImageElement); btn.style.display = 'none'; btn.parentElement!.insertAdjacentText('beforeend', user.name.split(' ').map((n: string) => n[0]).join('').slice(0, 2).toUpperCase()) }} />
                    : user.name.split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase()}
                </button>
                {profileOpen && (
                  <div className="absolute right-0 top-12 z-[60] w-64 max-w-[calc(100vw-1rem)] bg-white rounded-2xl border border-neutral-200 shadow-[0_20px_50px_-20px_rgba(54,33,62,0.25)] overflow-hidden" role="menu">
                    <div className="px-4 py-4 bg-hai-offwhite border-b border-neutral-200">
                      <div className="font-bold text-sm text-hai-plum truncate">{user.name}</div>
                      <div className="text-xs font-mono text-neutral-500 mt-0.5 truncate">{user.email}</div>
                      <Badge variant="outline" className="mt-2 border-hai-teal/40 bg-white px-2 py-0.5">
                        <span className="w-1.5 h-1.5 rounded-full bg-hai-teal" />
                        {t(`common.role.${user.role}`, { defaultValue: user.role })}
                      </Badge>
                    </div>
                    <div className="p-2">
                      <DropItem icon={<LayoutDashboard size={15} />} label={t('nav.dashboard')}  onClick={() => { navigate(ROUTES.DASHBOARD); setProfileOpen(false) }} />
                      <DropItem icon={<User size={15} />}            label={t('nav.profile')}    onClick={() => { navigate(ROUTES.PROFILE);   setProfileOpen(false) }} />
                      {user.role === 'admin' && (
                        <DropItem icon={<Settings size={15} />} label={t('nav.adminPanel')} onClick={() => { navigate(ROUTES.ADMIN); setProfileOpen(false) }} />
                      )}
                      <div className="h-px bg-neutral-100 my-1" />
                      <DropItem icon={<LogOut size={15} />} label={t('nav.signOut')} onClick={handleLogout} danger />
                    </div>
                  </div>
                )}
              </div>
            </>
          ) : (
            <>
              <Link
                to={ROUTES.LOGIN}
                className="hidden sm:inline-flex items-center px-3.5 xl:px-4 py-2 rounded-full text-sm font-bold whitespace-nowrap text-neutral-800 border border-neutral-300 hover:bg-neutral-100 transition-colors"
              >
                {t('nav.signIn')}
              </Link>
              <Link
                to={ROUTES.REGISTER}
                className="inline-flex items-center bg-hai-plum text-white px-3.5 xl:px-4 py-2 rounded-full text-sm font-bold whitespace-nowrap hover:bg-black transition-colors"
              >
                {t('nav.signUp')}
              </Link>
            </>
          )}

          {/* Menu button wherever the link row is hidden — for guests too, so tablet and phone viewports never overlap */}
          <IconButton
            onClick={() => setMenuOpen(o => !o)}
            label={t('nav.toggleMenu')}
            aria-expanded={menuOpen}
            icon={menuOpen ? <X size={17} /> : <Menu size={17} />}
            className={user ? 'xl:hidden' : 'lg:hidden'}
          />

          {/* Language toggle — always far right */}
          <LanguageToggle />
        </div>
      </div>

      {/* Mobile drawer */}
      {menuOpen && (
        <div className={`${user ? 'xl:hidden' : 'lg:hidden'} absolute top-[76px] inset-x-0 z-40 bg-white border-b border-neutral-200 shadow-lg py-2 font-body`}>
          {drawerLinks.map(({ to, label }) => {
            const active = isActive(to)
            return (
              <Link
                key={to}
                to={to}
                onClick={() => setMenuOpen(false)}
                className={`block px-6 py-3 text-base font-semibold border-l-4 ${
                  active
                    ? 'border-hai-plum bg-hai-mint/40 text-hai-plum'
                    : 'border-transparent text-neutral-700 hover:bg-neutral-50'
                }`}
              >
                {label}
              </Link>
            )
          })}
          {!user && (
            <div className="mx-6 mt-2 flex gap-2 border-t border-neutral-200 pt-3 pb-1">
              <Link to={ROUTES.LOGIN} onClick={() => setMenuOpen(false)} className="flex-1 rounded-full border border-neutral-300 py-2.5 text-center text-sm font-bold text-neutral-800 hover:bg-neutral-50 transition-colors">
                {t('nav.signIn')}
              </Link>
              <Link to={ROUTES.REGISTER} onClick={() => setMenuOpen(false)} className="flex-1 rounded-full bg-hai-plum py-2.5 text-center text-sm font-bold text-white hover:bg-black transition-colors">
                {t('nav.signUp')}
              </Link>
            </div>
          )}
        </div>
      )}
    </header>
  )
}

function DropItem({ icon, label, onClick, danger }: { icon: React.ReactNode; label: string; onClick: () => void; danger?: boolean }) {
  return (
    <button
      onClick={onClick}
      role="menuitem"
      className={`flex cursor-pointer items-center gap-3 w-full px-3 py-2.5 rounded-lg text-sm font-semibold font-body text-left transition-colors ${
        danger
          ? 'text-red-600 hover:bg-red-50'
          : 'text-neutral-800 hover:bg-hai-mint/40 hover:text-hai-plum'
      }`}
    >
      <span className={danger ? 'text-red-500' : 'text-neutral-500'}>{icon}</span>
      {label}
    </button>
  )
}
