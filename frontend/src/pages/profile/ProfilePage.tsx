import { useEffect, useRef, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Link, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { uiLocale } from '../../utils/formatDate'
import PageWrapper from '../../components/layout/PageWrapper'
import FormField, { inputStyle } from '../../components/ui/FormField'
import CountryCityPicker from '../../components/ui/CountryCityPicker'
import { ROUTES } from '../../constants/routes'
import api from '../../lib/api'
import { useAuthStore } from '../../store/authStore'
import type { User } from '../../types/auth.types'
import { createProfileSchema, type ProfileFormData } from '../../utils/validators'
import { EXPERTISE_SUGGESTIONS } from '../../constants/domains'
import ProfessionalDetails from '../../components/profile/ProfessionalDetails'
import { useSelectLabels } from '../../components/ui/useSelectLabels'
import { MAX_ORIGINAL_BYTES, prepareAvatar, resolveAvatarUrl as resolveAvatar } from '../../utils/avatarImage'

const FOCUS_SHADOW = '0 0 0 3px rgba(138,198,208,0.32)'
const ERROR_SHADOW = '0 0 0 3px rgba(220,38,38,0.18)'

/** Institutional domains (.edu / .gov, optionally with a country suffix). */
const INSTITUTIONAL_EMAIL_RE = /\.(edu|gov)(\.[a-z]{2,})?$/i

const PROFESSIONAL_FIELDS = ['position', 'department', 'orcid', 'institutionWebsite', 'contactEmail', 'linkedinUrl'] as const

const ROLE_ICON: Record<string, string> = {
  engineer: 'memory',
  healthcare_professional: 'stethoscope',
  admin: 'admin_panel_settings',
}

function splitName(fullName?: string): { firstName: string; lastName: string } {
  const parts = (fullName ?? '').trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return { firstName: '', lastName: '' }
  return { firstName: parts[0], lastName: parts.slice(1).join(' ') }
}

const onInputFocus = (hasError: boolean) => (e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => {
  e.currentTarget.style.borderColor = hasError ? '#DC2626' : '#36213E'
  e.currentTarget.style.boxShadow = hasError ? ERROR_SHADOW : FOCUS_SHADOW
}

const onInputBlur = (hasError: boolean) => (e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => {
  e.currentTarget.style.borderColor = hasError ? '#DC2626' : '#E5E5E5'
  e.currentTarget.style.boxShadow = 'none'
}

function TagAutocomplete({
  value,
  onChange,
  onAdd,
  activeTags,
}: {
  value: string
  onChange: (v: string) => void
  onAdd: (tag: string) => void
  activeTags: string[]
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)

  const query = value.trim().toLowerCase()
  const suggestions = query.length > 0
    ? EXPERTISE_SUGGESTIONS.filter(tag => tag.toLowerCase().includes(query) && !activeTags.includes(tag)).slice(0, 8)
    : []

  const add = (tag: string) => {
    if (tag && !activeTags.includes(tag)) onAdd(tag)
    onChange('')
    setOpen(false)
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      if (suggestions.length > 0) add(suggestions[0])
      else if (value.trim()) add(value.trim())
    }
    if (e.key === 'Escape') setOpen(false)
  }

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  return (
    <div ref={containerRef} className="relative flex-1">
      <input
        value={value}
        onChange={e => { onChange(e.target.value); setOpen(true) }}
        onKeyDown={handleKeyDown}
        onFocus={e => {
          setOpen(true)
          e.currentTarget.style.borderColor = '#36213E'
          e.currentTarget.style.boxShadow = FOCUS_SHADOW
        }}
        onBlur={e => {
          e.currentTarget.style.borderColor = '#E5E5E5'
          e.currentTarget.style.boxShadow = 'none'
        }}
        placeholder={t('profile.tagPlaceholder')}
        aria-label={t('profile.tagPlaceholder')}
        style={inputStyle()}
      />
      {/* Expertise is the last section, right above the sticky save bar (z-30): the list
          has to open above that bar and stay short enough not to run underneath it. */}
      {open && suggestions.length > 0 && (
        <div className="absolute left-0 right-0 top-full z-40 mt-1 max-h-60 overflow-y-auto rounded-xl border border-line-strong bg-white shadow-[0_8px_24px_-8px_rgba(54,33,62,0.18)]">
          {suggestions.map(s => (
            <button
              key={s}
              type="button"
              onMouseDown={() => add(s)}
              className="w-full px-4 py-2.5 text-left text-sm font-semibold text-hai-plum hover:bg-hai-teal-soft"
            >
              {s}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function Section({
  id,
  icon,
  title,
  subtitle,
  children,
}: {
  id: string
  icon: string
  title: string
  subtitle?: string
  children: React.ReactNode
}) {
  return (
    <section id={id} className="border-b border-line-strong py-9 last:border-b-0">
      <div className="mb-7 flex items-start justify-between gap-6">
        <div className="flex items-center gap-4">
          <span aria-hidden="true" className="material-symbols-outlined text-xl text-hai-plum">{icon}</span>
          <h2 className="font-headline text-xl font-black leading-tight text-hai-plum">{title}</h2>
        </div>
        {subtitle && <p className="max-w-[380px] text-right text-sm font-semibold leading-5 text-ink-muted">{subtitle}</p>}
      </div>
      {children}
    </section>
  )
}

function FieldRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[180px_minmax(0,1fr)] gap-8 py-2">
      <div className="text-sm font-semibold text-ink-muted">{label}</div>
      <div className="min-w-0 text-base font-black leading-snug text-hai-plum">{children}</div>
    </div>
  )
}

function DeleteModal({ onCancel, onConfirm }: { onCancel: () => void; onConfirm: (password: string) => Promise<void> }) {
  const { t } = useTranslation()
  const [password, setPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !submitting) onCancel() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onCancel, submitting])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!password) return
    setSubmitting(true)
    setError(null)
    try {
      await onConfirm(password)
    } catch (err) {
      setError(err instanceof Error ? err.message : t('profile.deleteModal.failed'))
      setSubmitting(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-[1000] flex items-center justify-center bg-hai-plum/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      onClick={e => { if (e.target === e.currentTarget && !submitting) onCancel() }}
    >
      <form onSubmit={handleSubmit} className="w-full max-w-[480px] rounded-[2rem] bg-white px-7 pb-6 pt-7 shadow-[0_40px_120px_-20px_rgba(54,33,62,0.5)]">
        <div className="mb-4 inline-flex items-center gap-2 rounded-full bg-red-50 px-3 py-1 text-xs font-black uppercase tracking-[0.16em] text-red-600">
          <span aria-hidden="true" className="material-symbols-outlined text-sm" style={{ fontVariationSettings: '"FILL" 1' }}>warning</span>
          {t('profile.deleteModal.badge')}
        </div>
        <h2 className="mb-3 font-headline text-2xl font-black text-hai-plum">{t('profile.deleteModal.title')}</h2>
        <p className="mb-5 text-sm font-semibold leading-6 text-neutral-600">
          {t('profile.deleteModal.body')}
        </p>
        <input
          type="password"
          value={password}
          onChange={e => setPassword(e.target.value)}
          placeholder={t('profile.deleteModal.passwordPlaceholder')}
          aria-label={t('profile.deleteModal.passwordPlaceholder')}
          autoFocus
          autoComplete="current-password"
          disabled={submitting}
          className="mb-4 w-full rounded-xl border border-neutral-200 bg-hai-offwhite px-4 py-3 text-sm font-semibold text-hai-plum outline-none transition-all focus:border-red-400 focus:bg-white focus:shadow-[0_0_0_3px_rgba(220,38,38,0.18)] disabled:opacity-60"
        />
        {error && <div role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm font-semibold text-red-700">{error}</div>}
        <div className="flex gap-3">
          <button type="button" onClick={onCancel} disabled={submitting} className="flex-1 rounded-full border border-neutral-200 bg-white px-5 py-3 text-sm font-black text-hai-plum hover:bg-neutral-100 disabled:opacity-60">
            {t('common.cancel')}
          </button>
          <button type="submit" disabled={!password || submitting} className="flex-1 rounded-full bg-red-600 px-5 py-3 text-sm font-black text-white hover:bg-red-700 disabled:cursor-not-allowed disabled:bg-neutral-200 disabled:text-neutral-500">
            {submitting ? t('profile.deleteModal.deleting') : t('profile.data.deleteBtn')}
          </button>
        </div>
      </form>
    </div>
  )
}

function ChangePasswordCard() {
  const { t } = useTranslation()
  const { changePassword } = useAuthStore()
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setSuccess(false)
    if (newPassword.length < 8) { setError(t('profile.password.minLength')); return }
    if (newPassword !== confirmPassword) { setError(t('profile.password.mismatch')); return }
    setSubmitting(true)
    try {
      await changePassword(currentPassword, newPassword)
      setSuccess(true)
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error'))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="mb-5 rounded-[22px] bg-white/82 p-6 shadow-[0_28px_74px_-60px_rgba(54,33,62,0.36)]">
      <div className="flex items-start gap-5">
        <div className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-hai-teal-soft text-hai-plum">
          <span aria-hidden="true" className="material-symbols-outlined text-xl" style={{ fontVariationSettings: '"FILL" 1' }}>password</span>
        </div>
        <div className="min-w-0 flex-1">
          <div className="mb-2 font-headline text-lg font-bold leading-tight text-hai-plum">{t('profile.password.title')}</div>
          <p className="mb-4 text-sm leading-relaxed text-neutral-600">{t('profile.password.desc')}</p>
          <form onSubmit={handleSubmit} className="grid max-w-[420px] gap-3">
            <input
              type="password"
              value={currentPassword}
              onChange={e => setCurrentPassword(e.target.value)}
              placeholder={t('profile.password.current')}
              autoComplete="current-password"
              required
              className="rounded-xl border border-neutral-200 bg-hai-offwhite px-4 py-2.5 text-sm font-semibold text-hai-plum outline-none transition-all focus:border-hai-focus focus:bg-white"
            />
            <input
              type="password"
              value={newPassword}
              onChange={e => setNewPassword(e.target.value)}
              placeholder={t('profile.password.new')}
              autoComplete="new-password"
              required
              className="rounded-xl border border-neutral-200 bg-hai-offwhite px-4 py-2.5 text-sm font-semibold text-hai-plum outline-none transition-all focus:border-hai-focus focus:bg-white"
            />
            <input
              type="password"
              value={confirmPassword}
              onChange={e => setConfirmPassword(e.target.value)}
              placeholder={t('profile.password.confirm')}
              autoComplete="new-password"
              required
              className="rounded-xl border border-neutral-200 bg-hai-offwhite px-4 py-2.5 text-sm font-semibold text-hai-plum outline-none transition-all focus:border-hai-focus focus:bg-white"
            />
            {error && <div role="alert" className="text-sm font-semibold text-red-600">{error}</div>}
            {success && <div className="text-sm font-semibold text-hai-teal">{t('profile.password.success')}</div>}
            <button
              type="submit"
              disabled={submitting || !currentPassword || !newPassword || !confirmPassword}
              className="inline-flex w-fit items-center gap-2 rounded-full bg-hai-plum px-5 py-2.5 text-xs font-black text-white hover:bg-black disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting ? t('profile.password.updating') : t('profile.password.submit')}
            </button>
          </form>
        </div>
      </div>
    </div>
  )
}

const NOTIF_KEYS: { key: keyof import('../../types/auth.types').NotifPrefs; labelKey: string; descKey: string }[] = [
  { key: 'meetingRequests',  labelKey: 'profile.notifOptions.meetingRequests',  descKey: 'profile.notifOptions.meetingRequestsDesc' },
  { key: 'meetingUpdates',   labelKey: 'profile.notifOptions.meetingUpdates',   descKey: 'profile.notifOptions.meetingUpdatesDesc' },
  { key: 'interestReceived', labelKey: 'profile.notifOptions.interestReceived', descKey: 'profile.notifOptions.interestReceivedDesc' },
  { key: 'adminMessages',    labelKey: 'profile.notifOptions.adminMessages',    descKey: 'profile.notifOptions.adminMessagesDesc' },
  { key: 'messages',         labelKey: 'profile.notifOptions.messages',         descKey: 'profile.notifOptions.messagesDesc' },
  { key: 'weeklyDigest',     labelKey: 'profile.notifOptions.weeklyDigest',     descKey: 'profile.notifOptions.weeklyDigestDesc' },
  { key: 'checkIns',         labelKey: 'profile.notifOptions.checkIns',         descKey: 'profile.notifOptions.checkInsDesc' },
]

function NotifPrefsSection() {
  const { t } = useTranslation()
  const { user, updateNotifPrefs } = useAuthStore()
  const [saving, setSaving] = useState<string | null>(null)

  const defaults = { meetingRequests: true, meetingUpdates: true, interestReceived: true, adminMessages: true, messages: true, weeklyDigest: false, checkIns: true }
  const prefs = { ...defaults, ...(user?.notifPrefs ?? {}) }

  const toggle = async (key: keyof typeof defaults) => {
    setSaving(key)
    try {
      await updateNotifPrefs({ [key]: !prefs[key] })
    } finally {
      setSaving(null)
    }
  }

  return (
    <section className="border-b border-line-strong py-9">
      <div className="mb-7 flex items-center gap-4">
        <span aria-hidden="true" className="material-symbols-outlined text-xl text-hai-plum">notifications</span>
        <h2 className="font-headline text-xl font-black leading-tight text-hai-plum">{t('profile.notifPrefs')}</h2>
      </div>
      <div className="grid gap-3">
        {NOTIF_KEYS.map(({ key, labelKey, descKey }) => (
          <div key={key} className="flex items-center justify-between gap-6 rounded-2xl border border-line-strong bg-white px-5 py-4">
            <div>
              <p className="text-sm font-black text-hai-plum">{t(labelKey)}</p>
              <p className="mt-0.5 text-xs font-semibold text-ink-muted">{t(descKey)}</p>
            </div>
            <button
              type="button"
              disabled={saving === key}
              onClick={() => toggle(key)}
              aria-pressed={prefs[key]}
              aria-label={t(labelKey)}
              className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors focus:outline-none focus:ring-2 focus:ring-hai-focus focus:ring-offset-2 ${
                prefs[key] ? 'bg-hai-teal' : 'bg-line-strong'
              } ${saving === key ? 'opacity-60' : ''}`}
            >
              <span
                className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                  prefs[key] ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>
        ))}
      </div>
    </section>
  )
}

const COMPLETION_ITEM_KEYS = [
  { labelKey: 'profile.photo',         done: (u: User) => !!u.avatarUrl,                  href: undefined },
  { labelKey: 'profile.bioWritten',    done: (u: User) => (u.bio?.length ?? 0) >= 30,       href: '#about' },
  { labelKey: 'profile.expertiseTags', done: (u: User) => u.expertiseTags.length >= 3,      href: '#expertise' },
  { labelKey: 'profile.emailVerified', done: (u: User) => u.isVerified,                     href: undefined },
] as const

const COMPLETION_ITEMS = (user: User | null) => {
  if (!user) return []
  return COMPLETION_ITEM_KEYS.map(item => ({
    labelKey: item.labelKey,
    done: item.done(user),
    href: item.href,
  }))
}

interface ProfileScore {
  score: number
  suggestions: string[]
  /** Present for rule-based tips; translated here so every language gets them. */
  suggestionKeys?: string[]
  source?: 'ai' | 'rules'
}

function ProfileCompletionCard({ user, onSaved }: { user: User; onSaved?: boolean }) {
  const { t, i18n } = useTranslation()
  const items = COMPLETION_ITEMS(user)
  const [remote, setRemote] = useState<ProfileScore | null>(null)
  const [aiLoading, setAiLoading] = useState(false)
  const lang = i18n.language?.split('-')[0] ?? 'en'

  // The number always comes from the checklist below it. Taking the server's score made
  // the ring jump once that answer arrived, and an AI-given score drifted between visits
  // without the profile changing; the AI still writes the tips.
  const localOptionalDone = items.filter(i => i.done).length
  const score = 40 + Math.round((localOptionalDone / items.length) * 60)

  useEffect(() => {
    let cancelled = false
    setAiLoading(true)
    // AI-written tips come back in the requested language, so ask again when it changes.
    // A new photo is saved without the form, so it asks again too; otherwise
    // "Upload a profile photo" stayed listed after the upload.
    api.get<{ success: boolean; data: ProfileScore }>('/ai/profile-score', { params: { lang } })
      .then(res => { if (!cancelled) setRemote(res.data.data) })
      .catch(() => { /* fallback to local score */ })
      .finally(() => { if (!cancelled) setAiLoading(false) })
    return () => { cancelled = true }
  }, [onSaved, lang, user.avatarUrl])

  const r = 22
  const cx = 28
  const circumference = 2 * Math.PI * r
  const dashOffset = circumference * (1 - score / 100)
  const color = score >= 85 ? '#6FB8C4' : score >= 60 ? '#F59E0B' : '#EF4444'
  const remoteSuggestions = remote?.suggestionKeys?.length
    ? remote.suggestionKeys.map((key, index) => t(`profile.scoreTips.${key}`, { defaultValue: remote.suggestions[index] }))
    : remote?.suggestions ?? []
  const activeSuggestions = remoteSuggestions.length > 0 ? remoteSuggestions : items.filter(i => !i.done).map(i => t(i.labelKey))

  return (
    <div className="mt-6 rounded-2xl border border-line-strong bg-white p-4">
      <div className="flex items-center gap-3">
        <div className="relative" style={{ flexShrink: 0 }}>
          <svg width="56" height="56" viewBox="0 0 56 56">
            <circle cx={cx} cy={cx} r={r} fill="none" stroke="#EEF0F3" strokeWidth="5" />
            <circle
              cx={cx} cy={cx} r={r}
              fill="none"
              stroke={color}
              strokeWidth="5"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
              style={{ transform: 'rotate(-90deg)', transformOrigin: '28px 28px', transition: 'stroke-dashoffset 0.6s ease' }}
            />
            <text x={cx} y={cx + 1} textAnchor="middle" dominantBaseline="middle" fontSize="11" fontWeight="900" fill="#36213E">{score}%</text>
          </svg>
          {aiLoading && (
            <span className="absolute -right-1 -top-1 flex h-3 w-3">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-hai-teal opacity-60" />
              <span className="relative inline-flex h-3 w-3 rounded-full bg-hai-teal" />
            </span>
          )}
        </div>
        <div>
          <p className="flex items-center gap-1 text-xs font-black text-hai-plum">
            {t('profile.strength')}
            {remote?.source === 'ai' && (
              <span className="inline-flex items-center gap-0.5 rounded-full bg-hai-teal-soft px-1.5 py-0.5 text-xs font-black uppercase tracking-wide text-hai-teal">
                <span aria-hidden="true" className="material-symbols-outlined text-[10px]" style={{ fontVariationSettings: '"FILL" 1' }}>auto_awesome</span>
                AI
              </span>
            )}
          </p>
          <p className="mt-0.5 text-xs font-semibold text-ink-muted">
            {score === 100 ? t('profile.complete') : score >= 70 ? t('profile.almostThere') : t('profile.keepGoing')}
          </p>
        </div>
      </div>

      {activeSuggestions.length > 0 && (
        <ul className="mt-3 space-y-1.5">
          {activeSuggestions.map((suggestion, i) => (
            <li key={i} className="flex items-start gap-2">
              <span
                aria-hidden="true"
                className="material-symbols-outlined mt-0.5 shrink-0 text-sm"
                style={{ fontVariationSettings: '"FILL" 1', color: '#D1D5DB' }}
              >radio_button_unchecked</span>
              <span className="text-xs font-semibold text-hai-plum">{suggestion}</span>
            </li>
          ))}
        </ul>
      )}

      {activeSuggestions.length === 0 && score === 100 && (
        <p className="mt-3 text-xs font-semibold text-hai-teal">{t('profile.complete')}</p>
      )}
    </div>
  )
}

// ── Connected accounts ──────────────────────────────────────────────────────

type Provider = 'github' | 'linkedin'

const GITHUB_PATH = 'M12 0C5.37 0 0 5.37 0 12c0 5.31 3.435 9.795 8.205 11.385.6.105.825-.255.825-.57 0-.285-.015-1.23-.015-2.235-3.015.555-3.795-.735-4.035-1.41-.135-.345-.72-1.41-1.23-1.695-.42-.225-1.02-.78-.015-.795.945-.015 1.62.87 1.845 1.23 1.08 1.815 2.805 1.305 3.495.99.105-.78.42-1.305.765-1.605-2.67-.3-5.46-1.335-5.46-5.925 0-1.305.465-2.385 1.23-3.225-.12-.3-.54-1.53.12-3.18 0 0 1.005-.315 3.3 1.23.96-.27 1.98-.405 3-.405s2.04.135 3 .405c2.295-1.56 3.3-1.23 3.3-1.23.66 1.65.24 2.88.12 3.18.765.84 1.23 1.905 1.23 3.225 0 4.605-2.805 5.625-5.475 5.925.435.375.81 1.095.81 2.22 0 1.605-.015 2.895-.015 3.3 0 .315.225.69.825.57A12.02 12.02 0 0 0 24 12c0-6.63-5.37-12-12-12z'
const LINKEDIN_PATH = 'M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 0 1-2.063-2.065 2.064 2.064 0 1 1 2.063 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z'

/** Callback outcomes the API can hand back on ?oauth_error=. */
const LINK_ERROR_KEYS: Record<string, string> = {
  no_session:     'profile.connected.errors.noSession',
  already_linked: 'profile.connected.errors.alreadyLinked',
  user_gone:      'profile.connected.errors.userGone',
  not_configured: 'profile.connected.errors.notConfigured',
  server_error:   'profile.connected.errors.serverError',
  failed:         'profile.connected.errors.failed',
}

const PROVIDER_LABEL: Record<Provider, string> = { github: 'GitHub', linkedin: 'LinkedIn' }

function ConnectedAccounts({ user }: { user: User }) {
  const { t } = useTranslation()
  const [busy, setBusy] = useState<Provider | null>(null)
  const [notice, setNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null)
  // null while unknown: buttons stay disabled rather than promising a link that may not work.
  const [available, setAvailable] = useState<Record<Provider, boolean> | null>(null)

  useEffect(() => {
    let cancelled = false
    api.get<{ success: boolean; data: Record<Provider, boolean> }>('/auth/providers')
      .then(({ data }) => { if (!cancelled) setAvailable(data.data) })
      .catch(() => { if (!cancelled) setAvailable({ github: false, linkedin: false }) })
    return () => { cancelled = true }
  }, [])

  // The provider sends the browser back to /profile with the outcome in the
  // query string. Read it once, then strip it so a refresh doesn't replay it.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const linked = params.get('linked') as Provider | null
    const failure = params.get('oauth_error')
    if (!linked && !failure) return

    if (linked) {
      setNotice({ kind: 'ok', text: t('profile.connected.connectedNotice', { provider: PROVIDER_LABEL[linked] ?? linked }) })
      // The linked ids live on the user record, so pull a fresh copy.
      void useAuthStore.getState().hydrate()
    } else if (failure) {
      setNotice({ kind: 'err', text: t(LINK_ERROR_KEYS[failure] ?? LINK_ERROR_KEYS.failed) })
    }
    window.history.replaceState({}, '', window.location.pathname)
  }, [t])

  /**
   * The callback arrives as a plain browser navigation with no Authorization
   * header, so the API cannot tell who is linking from the redirect alone. We
   * ask it (authenticated) for a start URL carrying a short-lived token that
   * names this account, then hand the browser over.
   */
  const connect = async (provider: Provider) => {
    setBusy(provider)
    setNotice(null)
    try {
      const { data } = await api.get<{ success: boolean; data: { url: string } }>(`/auth/${provider}/link-url`)
      window.location.href = data.data.url
    } catch (err) {
      setNotice({ kind: 'err', text: (err as Error).message })
      setBusy(null)
    }
  }

  const disconnect = async (provider: Provider) => {
    setBusy(provider)
    setNotice(null)
    try {
      await api.delete(`/auth/${provider}/link`)
      await useAuthStore.getState().hydrate()
      setNotice({ kind: 'ok', text: t('profile.connected.disconnectedNotice', { provider: PROVIDER_LABEL[provider] }) })
    } catch (err) {
      setNotice({ kind: 'err', text: (err as Error).message })
    } finally {
      setBusy(null)
    }
  }

  const tiles: { provider: Provider; path: string; className: string; connectedAs: string | null }[] = [
    {
      provider: 'github', path: GITHUB_PATH, className: '',
      connectedAs: user.githubId ? (user.githubUsername ? `@${user.githubUsername}` : t('profile.connected.connected')) : null,
    },
    {
      provider: 'linkedin', path: LINKEDIN_PATH, className: 'text-[#0077B5]',
      connectedAs: user.linkedinId ? t('profile.connected.connected') : null,
    },
  ]

  return (
    <section className="border-b border-line py-9">
      <div className="mb-5 flex items-center gap-4">
        <span aria-hidden="true" className="material-symbols-outlined text-xl text-hai-plum">link</span>
        <h2 className="font-headline text-xl font-black text-hai-plum">{t('profile.connected.title')}</h2>
      </div>

      {notice && (
        <div
          role="status"
          className={`mb-4 rounded-xl px-4 py-3 text-sm font-semibold ${
            notice.kind === 'ok'
              ? 'bg-hai-mint/40 text-hai-plum'
              : 'bg-red-50 text-red-700'
          }`}
        >
          {notice.text}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {tiles.map(({ provider, path, className, connectedAs }) => {
          const unavailable = available !== null && !available[provider] && !connectedAs
          return (
            <div
              key={provider}
              data-provider={provider}
              className={`flex items-center gap-4 rounded-2xl border border-line-strong p-5 ${unavailable ? 'bg-[#F7F8FA]' : 'bg-white'}`}
            >
              <svg className={`h-6 w-6 shrink-0 ${unavailable ? 'text-ink-muted' : className}`} viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                <path d={path} />
              </svg>
              <div className="min-w-0">
                <p className="text-sm font-black text-hai-plum">{PROVIDER_LABEL[provider]}</p>
                <p className="truncate text-xs font-semibold text-ink-muted">
                  {connectedAs ?? (unavailable ? t('profile.connected.unavailable') : t('profile.connected.connectHint', { provider: PROVIDER_LABEL[provider] }))}
                </p>
              </div>
              <button
                type="button"
                onClick={() => (connectedAs ? disconnect(provider) : connect(provider))}
                disabled={busy !== null || (!connectedAs && (available === null || unavailable))}
                className={`ml-auto shrink-0 rounded-full px-4 py-2 text-xs font-black transition disabled:cursor-not-allowed disabled:opacity-50 ${
                  connectedAs
                    ? 'border border-line-strong text-ink-muted hover:border-red-300 hover:text-red-600'
                    : 'bg-hai-plum text-white hover:bg-black'
                }`}
              >
                {busy === provider ? '…' : connectedAs ? t('profile.connected.disconnect') : t('profile.connected.connect')}
              </button>
            </div>
          )
        })}
      </div>
    </section>
  )
}

export default function ProfilePage() {
  const { t } = useTranslation()
  const { user, updateProfile, uploadAvatar, deleteAccount, error: saveError } = useAuthStore()
  const selectLabels = useSelectLabels()
  const navigate = useNavigate()
  const fileInputRef = useRef<HTMLInputElement>(null)

  const [isEditing, setIsEditing] = useState(false)
  const [saved, setSaved] = useState(false)
  const [showDelete, setShowDelete] = useState(false)
  const [exportSuccess, setExportSuccess] = useState(false)
  const [tagInput, setTagInput] = useState('')
  const [tags, setTags] = useState<string[]>(user?.expertiseTags ?? [])
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null)
  const [avatarUploading, setAvatarUploading] = useState(false)
  const [avatarError, setAvatarError] = useState<string | null>(null)

  const { register, handleSubmit, reset, watch, setValue, formState: { errors, isDirty } } = useForm<ProfileFormData>({
    resolver: zodResolver(createProfileSchema(t)),
    defaultValues: {
      ...splitName(user?.name),
      institution: user?.institution ?? '',
      city: user?.city ?? '',
      country: user?.country ?? '',
      bio: user?.bio ?? '',
      ...Object.fromEntries(PROFESSIONAL_FIELDS.map(field => [field, user?.[field] ?? ''])),
    },
  })

  // The authenticated user can arrive after this page mounts. Mirror the saved
  // tags when not editing so they are not rendered as an empty local array.
  useEffect(() => {
    if (!isEditing) setTags(user?.expertiseTags ?? [])
  }, [isEditing, user?.expertiseTags])

  if (!user) return null

  const initials = user.name.split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase()
  const savedTags = user.expertiseTags ?? []
  const hasUnsavedChanges = isDirty || tags.length !== savedTags.length || tags.some((tag, index) => tag !== savedTags[index])
  const avatarSrc = avatarPreview ?? resolveAvatar(user.avatarUrl)
  const memberSince = new Date(user.createdAt).toLocaleDateString(uiLocale(), { month: 'long', year: 'numeric' })

  const handleAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const allowed = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']
    if (!allowed.includes(file.type)) { setAvatarError(t('profile.avatar.wrongType')); return }
    if (file.size > MAX_ORIGINAL_BYTES) { setAvatarError(t('profile.avatar.tooLarge')); return }
    setAvatarError(null)
    const previewUrl = URL.createObjectURL(file)
    setAvatarPreview(previewUrl)
    setAvatarUploading(true)
    try {
      // Shrunk to a small square first: a phone photo is several MB, the circle needs ~30 KB.
      const photo = await prepareAvatar(file)
      if (photo) await uploadAvatar(photo)
      else setAvatarError(t('profile.avatar.unreadable'))
    } finally {
      setAvatarUploading(false)
      URL.revokeObjectURL(previewUrl)
      setAvatarPreview(null)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  const onSubmit = async (data: ProfileFormData) => {
    const { firstName, lastName, ...rest } = data
    // Text typed into the expertise box but never added (no Enter, no suggestion clicked)
    // was silently dropped, leaving "No data available" after saving.
    const pending = tagInput.trim()
    const expertiseTags = pending && !tags.includes(pending) ? [...tags, pending] : tags
    try {
      await updateProfile({ ...rest, name: `${firstName.trim()} ${lastName.trim()}`, expertiseTags })
      setTags(expertiseTags)
      setTagInput('')
      setSaved(true)
      setIsEditing(false)
      setTimeout(() => setSaved(false), 2500)
    } catch {
      // Auth store retains the server error; stay in edit mode so the user can retry.
    }
  }

  const handleCancel = () => {
    reset({
      ...splitName(user.name),
      institution: user.institution ?? '',
      city: user.city ?? '',
      country: user.country ?? '',
      bio: user.bio ?? '',
      ...Object.fromEntries(PROFESSIONAL_FIELDS.map(field => [field, user[field] ?? ''])),
    })
    setTags(user.expertiseTags ?? [])
    setTagInput('')
    setAvatarError(null)
    setIsEditing(false)
  }

  const handleExport = async () => {
    try {
      const { data: blob } = await api.get('/auth/me/export', { responseType: 'blob' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `healthai-data-${user.id}-${new Date().toISOString().split('T')[0]}.json`
      a.click()
      URL.revokeObjectURL(url)
      setExportSuccess(true)
      setTimeout(() => setExportSuccess(false), 2500)
    } catch {
      // Export is non-critical UI; the API layer will surface auth/session failures globally.
    }
  }

  const handleDelete = async (password: string) => {
    await deleteAccount(password)
    navigate(ROUTES.HOME)
  }

  return (
    <PageWrapper maxWidth={1180} padTop={38} className="pb-8">
      <div className="profile-page-layout">
        <aside className="profile-profile-rail rounded-[22px] bg-white/78 px-5 py-8 shadow-[0_32px_80px_-58px_rgba(54,33,62,0.42)]">
          <div className="flex flex-col items-center text-center">
            {/* Nothing used to say the initials circle could be clicked (survey N30): it now carries a
                camera badge and a hover hint, with a plain-text action and the file rules below. */}
            <div className="relative">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={avatarUploading}
                className="group relative h-20 w-20 overflow-hidden rounded-full bg-hai-plum text-xl font-black tracking-normal text-hai-mint focus:outline-none focus-visible:ring-2 focus-visible:ring-hai-teal focus-visible:ring-offset-2"
                aria-label={user.avatarUrl ? t('profile.avatar.change') : t('profile.avatar.upload')}
              >
                {avatarSrc ? <img src={avatarSrc} alt="" className="h-full w-full object-cover" /> : <span className="flex h-full w-full items-center justify-center">{initials}</span>}
                <span aria-hidden="true" className="absolute inset-0 flex items-center justify-center bg-hai-plum/60 text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
                  <span className="material-symbols-outlined text-2xl">photo_camera</span>
                </span>
                {avatarUploading && <span className="absolute inset-0 flex items-center justify-center bg-hai-plum/60 text-white">...</span>}
              </button>
              <span aria-hidden="true" className="pointer-events-none absolute -bottom-0.5 -right-0.5 flex h-7 w-7 items-center justify-center rounded-full border-2 border-white bg-hai-teal-dark text-white">
                <span className="material-symbols-outlined text-[15px]" style={{ fontVariationSettings: '"FILL" 1' }}>photo_camera</span>
              </span>
            </div>
            <input ref={fileInputRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif" className="hidden" onChange={handleAvatarChange} />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={avatarUploading}
              className="mt-3 text-xs font-black text-hai-teal-dark underline underline-offset-2 hover:text-hai-plum disabled:opacity-50"
            >
              {user.avatarUrl ? t('profile.avatar.change') : t('profile.avatar.upload')}
            </button>
            <p className="mt-1 text-xs font-semibold text-ink-muted">{t('profile.avatar.rules')}</p>
            <h2 className="mt-5 text-lg font-black leading-tight text-hai-plum">{user.name}</h2>
            <p className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-ink-muted">
              <span aria-hidden="true" className="material-symbols-outlined text-base">{ROLE_ICON[user.role] ?? 'person'}</span>
              {t(`common.role.${user.role}`)}
            </p>
            {user.isVerified && (
              <span className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-hai-teal-soft px-3 py-1 text-xs font-black uppercase tracking-[0.12em] text-hai-plum">
                <span aria-hidden="true" className="material-symbols-outlined text-sm" style={{ fontVariationSettings: '"FILL" 1' }}>verified</span>
                {t('common.verified')}
              </span>
            )}
            {avatarError && <p className="mt-3 text-xs font-semibold text-red-500">{avatarError}</p>}
          </div>

          <ProfileCompletionCard user={user} onSaved={saved} />

          <nav className="mt-8 space-y-3 text-sm font-black text-hai-plum">
            {([
              ['badge', t('profile.identity'), '#identity'],
              ['location_on', t('profile.location'), '#location'],
              ['chat_bubble_outline', t('profile.about'), '#about'],
              ['work', t('professional.title'), '#professional'],
              ['star', t('profile.expertise'), '#expertise'],
              ['lock', t('profile.privacy'), '#data-account'],
            ] as [string, string, string][]).map(([icon, label, href], index) => (
              <a key={label + index} href={href} className={`flex items-center gap-4 rounded-xl px-4 py-3 transition hover:bg-hai-teal-soft ${index === 0 ? 'bg-hai-teal-soft text-hai-teal-dark' : ''}`}>
                <span aria-hidden="true" className="material-symbols-outlined text-lg">{icon}</span>
                {label}
              </a>
            ))}
          </nav>

          <div className="profile-help-card rounded-2xl bg-surface-muted p-4">
            <div className="text-xs font-black text-hai-plum">{t('profile.help.title')}</div>
            <p className="mt-3 text-xs font-semibold leading-5 text-ink-muted">{t('profile.help.desc')}</p>
            <button className="mt-4 flex h-10 w-full items-center justify-center gap-2 rounded-full border border-line-strong bg-white text-xs font-black text-hai-plum">
              <span aria-hidden="true" className="material-symbols-outlined text-base">support_agent</span>
              {t('profile.help.contact')}
            </button>
          </div>
        </aside>

        <div className="min-w-0">
          {/* flex-wrap: on a phone the Edit button ran 13px past the screen edge beside the title. */}
          <div className="flex flex-wrap items-start justify-between gap-x-8 gap-y-4 pt-10">
            <div>
              <h1 className="font-headline text-5xl font-black leading-none tracking-normal text-hai-plum">
                {t('profile.title')}<span className="text-hai-teal">.</span>
              </h1>
              <p className="mt-5 text-base font-semibold text-ink-muted">{t('profile.subtitle')}</p>
            </div>
            {!isEditing ? (
              <button onClick={() => setIsEditing(true)} className="mt-1 inline-flex shrink-0 items-center gap-2 rounded-full bg-hai-plum px-7 py-3 text-sm font-black text-white shadow-[0_18px_36px_-22px_rgba(54,33,62,0.7)]">
                <span aria-hidden="true" className="material-symbols-outlined text-base">edit</span>
                {t('profile.edit')}
              </button>
            ) : (
              <div className="flex gap-2">
                <button type="button" onClick={handleCancel} className="rounded-full border border-line-strong bg-white px-5 py-3 text-sm font-black text-hai-plum">{t('profile.cancel')}</button>
                <button form="profile-form" type="submit" className="rounded-full bg-hai-plum px-6 py-3 text-sm font-black text-white">{t('profile.save')}</button>
              </div>
            )}
          </div>

          {saved && <div className="mt-7 rounded-2xl border border-hai-teal/40 bg-hai-mint/70 px-5 py-4 text-sm font-bold text-hai-plum">{t('profile.saved')}</div>}

          <div className="mt-10 flex flex-wrap items-center justify-between gap-6 rounded-[22px] bg-hai-teal-soft px-5 py-8 sm:px-7">
            <div className="flex items-center gap-5">
              <div className="flex h-14 w-14 items-center justify-center rounded-full bg-hai-lime text-hai-teal-dark">
                <span aria-hidden="true" className="material-symbols-outlined text-3xl" style={{ fontVariationSettings: '"FILL" 1' }}>verified_user</span>
              </div>
              <div>
                <h2 className="text-lg font-black text-hai-plum">{t('profile.verifiedRole', { role: t(`common.role.${user.role}`) })}</h2>
                <p className="mt-2 text-sm font-semibold text-ink-muted">{t('profile.verifiedDesc')}</p>
              </div>
            </div>
            <Link to={ROUTES.ABOUT} className="shrink-0 rounded-full border border-line-strong px-6 py-3 text-sm font-black text-hai-plum">{t('common.learnMore')}</Link>
          </div>

          <form id="profile-form" onSubmit={handleSubmit(onSubmit)} noValidate className="mt-9">
            <Section id="identity" icon="badge" title={t('profile.identity')}>
              {isEditing ? (
                <div className="grid gap-4">
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    <FormField label={t('profile.fields.firstName')} error={errors.firstName?.message} required>
                      <input {...register('firstName')} type="text" autoComplete="given-name" style={inputStyle(errors.firstName?.message)} onFocus={onInputFocus(!!errors.firstName)} onBlur={onInputBlur(!!errors.firstName)} />
                    </FormField>
                    <FormField label={t('profile.fields.lastName')} error={errors.lastName?.message} required>
                      <input {...register('lastName')} type="text" autoComplete="family-name" style={inputStyle(errors.lastName?.message)} onFocus={onInputFocus(!!errors.lastName)} onBlur={onInputBlur(!!errors.lastName)} />
                    </FormField>
                  </div>
                  <FormField label={t('profile.fields.institution')} error={errors.institution?.message} required>
                    <input {...register('institution')} type="text" style={inputStyle(errors.institution?.message)} onFocus={onInputFocus(!!errors.institution)} onBlur={onInputBlur(!!errors.institution)} />
                  </FormField>
                </div>
              ) : (
                <div className="grid gap-3">
                  <FieldRow label={t('profile.fields.fullName')}>{user.name}</FieldRow>
                  <FieldRow label={t('profile.fields.institution')}>{user.institution}</FieldRow>
                  <FieldRow label={t('profile.fields.email')}>
                    <span className="inline-flex min-w-0 flex-wrap items-center gap-2">
                      {/* Institutional addresses run long; without break-all one
                          of them widens the whole page on a narrow screen. */}
                      <span className="break-all">{user.email}</span>
                      {INSTITUTIONAL_EMAIL_RE.test(user.email) && (
                        <span className="shrink-0 rounded-full bg-hai-teal-soft px-2 py-0.5 text-xs font-black uppercase tracking-[0.12em] text-ink-muted">.edu / .gov</span>
                      )}
                    </span>
                  </FieldRow>
                  <FieldRow label={t('profile.fields.memberSince')}>{memberSince}</FieldRow>
                </div>
              )}
            </Section>

            <Section id="location" icon="location_on" title={t('profile.location')}>
              {isEditing ? (
                <CountryCityPicker
                  country={watch('country') ?? ''}
                  city={watch('city') ?? ''}
                  onCountryChange={v => setValue('country', v, { shouldValidate: true, shouldDirty: true })}
                  onCityChange={v => setValue('city', v, { shouldValidate: true, shouldDirty: true })}
                  countryLabel={<span className="mb-1.5 block text-sm font-bold text-hai-plum">{t('profile.fields.country')}<span className="ml-0.5 text-red-600">*</span></span>}
                  cityLabel={<span className="mb-1.5 block text-sm font-bold text-hai-plum">{t('profile.fields.city')}<span className="ml-0.5 text-red-600">*</span></span>}
                  countryError={errors.country?.message}
                  cityError={errors.city?.message}
                  countryPlaceholder={t('authPage.register.countryPlaceholder')}
                  cityPlaceholder={t('authPage.register.cityPlaceholder')}
                  cityLockedPlaceholder={t('authPage.register.cityPlaceholderNoCountry')}
                  cityFreeTextPlaceholder={t('authPage.register.cityFreeText')}
                  selectLabels={selectLabels}
                />
              ) : (
                <div className="grid gap-3">
                  <FieldRow label={t('profile.fields.city')}>{user.city || <span className="text-neutral-500">{t('common.noData')}</span>}</FieldRow>
                  <FieldRow label={t('profile.fields.country')}>{user.country || <span className="text-neutral-500">{t('common.noData')}</span>}</FieldRow>
                  <FieldRow label={t('profile.fields.regionVisibility')}>{t('profile.fields.visibleToMembers')} <span aria-hidden="true" className="material-symbols-outlined ml-1 align-middle text-base">visibility</span></FieldRow>
                </div>
              )}
            </Section>

            <Section id="about" icon="chat_bubble_outline" title={t('profile.about')}>
              {isEditing ? (
                <FormField label={t('profile.fields.bio')} hint={t('profile.fields.bioHint')} error={errors.bio?.message}>
                  <textarea {...register('bio')} rows={5} placeholder={t('profile.fields.bioPlaceholder')} style={{ ...inputStyle(errors.bio?.message), resize: 'vertical', lineHeight: 1.6 }} onFocus={onInputFocus(!!errors.bio)} onBlur={onInputBlur(!!errors.bio)} />
                </FormField>
              ) : (
                <p className="max-w-[650px] text-base font-semibold leading-7 text-hai-plum">{user.bio || t('common.noData')}</p>
              )}
            </Section>

            <Section id="professional" icon="work" title={t('professional.title')} subtitle={t('professional.subtitle')}>
              {isEditing ? (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <FormField label={t('professional.position')} error={errors.position?.message}>
                    <input {...register('position')} type="text" placeholder={t('professional.positionPlaceholder')} style={inputStyle(errors.position?.message)} onFocus={onInputFocus(!!errors.position)} onBlur={onInputBlur(!!errors.position)} />
                  </FormField>
                  <FormField label={t('professional.department')} error={errors.department?.message}>
                    <input {...register('department')} type="text" placeholder={t('professional.departmentPlaceholder')} style={inputStyle(errors.department?.message)} onFocus={onInputFocus(!!errors.department)} onBlur={onInputBlur(!!errors.department)} />
                  </FormField>
                  <FormField label={t('professional.orcid')} error={errors.orcid?.message}>
                    <input {...register('orcid')} type="text" placeholder="0000-0002-1825-0097" style={inputStyle(errors.orcid?.message)} onFocus={onInputFocus(!!errors.orcid)} onBlur={onInputBlur(!!errors.orcid)} />
                  </FormField>
                  <FormField label={t('professional.contactEmail')} error={errors.contactEmail?.message}>
                    <input {...register('contactEmail')} type="email" placeholder={t('professional.contactEmailPlaceholder')} style={inputStyle(errors.contactEmail?.message)} onFocus={onInputFocus(!!errors.contactEmail)} onBlur={onInputBlur(!!errors.contactEmail)} />
                  </FormField>
                  <FormField label={t('professional.institutionWebsite')} error={errors.institutionWebsite?.message}>
                    <input {...register('institutionWebsite')} type="url" placeholder="https://" style={inputStyle(errors.institutionWebsite?.message)} onFocus={onInputFocus(!!errors.institutionWebsite)} onBlur={onInputBlur(!!errors.institutionWebsite)} />
                  </FormField>
                  <FormField label={t('professional.linkedinUrl')} error={errors.linkedinUrl?.message}>
                    <input {...register('linkedinUrl')} type="url" placeholder="https://www.linkedin.com/in/…" style={inputStyle(errors.linkedinUrl?.message)} onFocus={onInputFocus(!!errors.linkedinUrl)} onBlur={onInputBlur(!!errors.linkedinUrl)} />
                  </FormField>
                </div>
              ) : (
                <ProfessionalDetails user={user} emptyText={t('professional.empty')} />
              )}
            </Section>

            <Section id="expertise" icon="star" title={t('profile.expertise')}>
              {isEditing && (
                <div className="mb-4">
                  <TagAutocomplete
                    value={tagInput}
                    onChange={setTagInput}
                    onAdd={tag => setTags(prev => [...prev, tag])}
                    activeTags={tags}
                  />
                </div>
              )}
              <div className="flex flex-wrap gap-3">
                {tags.length > 0 ? tags.map(tag => (
                  <span key={tag} className="inline-flex items-center gap-2 rounded-full bg-surface-muted px-4 py-1.5 text-xs font-bold text-hai-plum">
                    {tag}
                    {isEditing && <button type="button" onClick={() => setTags(prev => prev.filter(item => item !== tag))} aria-label={t('profile.removeTag', { tag })} className="text-sm">x</button>}
                  </span>
                )) : <span className="text-sm font-semibold italic text-neutral-500">{t('common.noData')}</span>}
              </div>
            </Section>

            {isEditing && (
              // The form is long; the save action has to be where people finish editing, not only at the top.
              <div
                role="region"
                aria-label={t('profile.saveBar.label')}
                className="sticky bottom-4 z-30 mt-2 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line-strong bg-white/95 px-5 py-3 shadow-[0_18px_48px_-24px_rgba(54,33,62,0.45)] backdrop-blur"
              >
                <span className="text-sm font-bold text-hai-plum">
                  {saveError
                    ? <span role="alert" className="text-red-600">{saveError}</span>
                    : t(hasUnsavedChanges ? 'profile.saveBar.unsaved' : 'profile.saveBar.editing')}
                </span>
                <div className="flex gap-2">
                  <button type="button" onClick={handleCancel} className="rounded-full border border-line-strong bg-white px-5 py-2.5 text-sm font-black text-hai-plum">{t('profile.cancel')}</button>
                  <button type="submit" className="rounded-full bg-hai-plum px-6 py-2.5 text-sm font-black text-white">{t('profile.save')}</button>
                </div>
              </div>
            )}
          </form>

          <NotifPrefsSection />

          <ConnectedAccounts user={user} />

          <section id="data-account" className="py-9">
            <div className="mb-5 flex items-center gap-4">
              <span aria-hidden="true" className="material-symbols-outlined text-xl text-hai-plum">lock</span>
              <h2 className="font-headline text-xl font-black text-hai-plum">{t('profile.data.title')}</h2>
            </div>

            {exportSuccess && <div className="mb-4 rounded-2xl border border-hai-teal/40 bg-hai-mint/70 p-3.5 text-sm font-bold text-hai-plum">{t('profile.data.export')}</div>}

            <ChangePasswordCard />

            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              <div className="rounded-[22px] bg-white/82 p-6 shadow-[0_28px_74px_-60px_rgba(54,33,62,0.36)]">
                <div className="flex items-start gap-5">
                  <div className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-hai-lime text-hai-plum">
                    <span aria-hidden="true" className="material-symbols-outlined text-xl" style={{ fontVariationSettings: '"FILL" 1' }}>download</span>
                  </div>
                  <div>
                    <div className="mb-2 font-headline text-lg font-bold leading-tight text-hai-plum">{t('profile.data.export')}</div>
                    <p className="mb-4 text-sm leading-relaxed text-neutral-600">{t('profile.data.exportDesc')}</p>
                    <div className="mb-4 text-xs font-semibold text-neutral-500">{t('profile.data.gdpr20')}</div>
                    <button type="button" onClick={handleExport} className="inline-flex items-center gap-2 rounded-full bg-hai-plum px-5 py-2.5 text-xs font-black text-white hover:bg-black">
                      <span aria-hidden="true" className="material-symbols-outlined text-base">file_download</span>
                      {t('profile.data.exportBtn')}
                    </button>
                  </div>
                </div>
              </div>

              <div className="rounded-[22px] bg-white/82 p-6 shadow-[0_28px_74px_-60px_rgba(54,33,62,0.36)]">
                <div className="flex items-start gap-5">
                  <div className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-red-50 text-red-600">
                    <span aria-hidden="true" className="material-symbols-outlined text-xl" style={{ fontVariationSettings: '"FILL" 1' }}>delete_forever</span>
                  </div>
                  <div>
                    <div className="mb-2 font-headline text-lg font-bold leading-tight text-red-600">{t('profile.data.delete')}</div>
                    <p className="mb-4 text-sm leading-relaxed text-neutral-600">{t('profile.data.deleteDesc')}</p>
                    <div className="mb-4 text-xs font-semibold text-neutral-500">{t('profile.data.gdpr17')}</div>
                    <button type="button" onClick={() => setShowDelete(true)} className="inline-flex items-center gap-2 rounded-full border border-red-200 bg-white px-5 py-2.5 text-xs font-black text-red-600 hover:bg-red-50">
                      <span aria-hidden="true" className="material-symbols-outlined text-base">warning</span>
                      {t('profile.data.deleteBtn')}
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <p className="mt-6 flex items-start gap-4 rounded-2xl border border-line-strong bg-white/36 px-6 py-5 text-xs font-semibold leading-relaxed text-neutral-500">
              <span aria-hidden="true" className="material-symbols-outlined mt-0.5 shrink-0 text-sm" style={{ fontVariationSettings: '"FILL" 1' }}>lock</span>
              {t('profile.data.retentionNote')}
            </p>
          </section>

          {showDelete && <DeleteModal onCancel={() => setShowDelete(false)} onConfirm={handleDelete} />}
        </div>
      </div>
    </PageWrapper>
  )
}
