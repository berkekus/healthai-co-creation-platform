import { useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useAuthStore } from '../../store/authStore'
import { ROUTES } from '../../constants/routes'
import { useFocusTrap } from '../../hooks/useFocusTrap'
import { useTermsPending } from '../../hooks/useTermsPending'

const POINTS = ['firstContact', 'noPatientData', 'university', 'yourData'] as const
const LINK_CLASS = 'font-bold text-hai-plum underline underline-offset-2 hover:text-hai-teal-dark'

/** Shown at sign-in until the user accepts the current Terms of Use. Declining signs them out. */
export default function TermsConsentModal() {
  return useTermsPending() ? <ConsentDialog /> : null
}

function ConsentDialog() {
  const { t } = useTranslation()
  const { acceptTerms, logout } = useAuthStore()
  const navigate = useNavigate()
  const [acceptsTerms, setAcceptsTerms] = useState(false)
  const [hasReadPrivacy, setHasReadPrivacy] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const dialogRef = useRef<HTMLDivElement>(null)
  useFocusTrap(dialogRef, true)

  const accept = async () => {
    setSaving(true)
    setError(null)
    try {
      await acceptTerms()
    } catch (err) {
      setError((err as Error).message)
      setSaving(false)
    }
  }

  const decline = () => {
    logout()
    navigate(ROUTES.LOGIN)
  }

  const documentLink = (to: string, label: string) => (
    <Link to={to} target="_blank" rel="noopener noreferrer" className={LINK_CLASS}>
      {label}
      <span className="sr-only"> ({t('common.opensInNewTab')})</span>
    </Link>
  )

  const checkbox = (checked: boolean, onChange: (value: boolean) => void, label: string) => (
    <label className="flex cursor-pointer items-start gap-3 text-sm font-semibold text-hai-plum">
      <input
        type="checkbox"
        checked={checked}
        onChange={e => onChange(e.target.checked)}
        className="mt-0.5 h-[18px] w-[18px] shrink-0 accent-hai-teal-dark"
      />
      {label}
    </label>
  )

  return (
    // Above the page, the navbar and the chat bubble; below the session timeout warning.
    <div className="fixed inset-0 z-[150] flex items-center justify-center bg-hai-plum/70 p-4 font-body backdrop-blur-sm">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="terms-consent-title"
        aria-describedby="terms-consent-body"
        tabIndex={-1}
        className="max-h-full w-full max-w-[560px] overflow-y-auto rounded-[2rem] bg-white p-6 shadow-[0_40px_120px_-20px_rgba(54,33,62,0.5)] sm:p-8"
      >
        <p className="mb-3 font-mono text-xs font-bold uppercase tracking-[0.16em] text-hai-teal-dark">{t('termsConsent.kicker')}</p>
        <h2 id="terms-consent-title" className="mb-3 font-headline text-2xl font-bold leading-tight tracking-normal text-hai-plum">
          {t('termsConsent.title')}
        </h2>
        <p id="terms-consent-body" className="mb-5 text-sm leading-relaxed text-neutral-600">{t('termsConsent.body')}</p>

        <div className="mb-5 rounded-2xl border border-neutral-100 bg-hai-offwhite p-4">
          <h3 className="mb-2 text-sm font-bold text-hai-plum">{t('termsConsent.inShort')}</h3>
          <ul className="mb-3 flex flex-col gap-2 text-sm leading-relaxed text-neutral-600">
            {POINTS.map(point => (
              <li key={point} className="flex items-start gap-3">
                <span aria-hidden="true" className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-hai-teal" />
                <span>{t(`termsConsent.points.${point}`)}</span>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
            {documentLink(ROUTES.TERMS, t('termsConsent.readTerms'))}
            {documentLink(ROUTES.PRIVACY, t('termsConsent.readPrivacy'))}
          </div>
        </div>

        <div className="mb-5 flex flex-col gap-3">
          {checkbox(acceptsTerms, setAcceptsTerms, t('termsConsent.acceptTerms'))}
          {checkbox(hasReadPrivacy, setHasReadPrivacy, t('termsConsent.confirmPrivacy'))}
        </div>

        {error && <div role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm font-semibold text-red-700">{error}</div>}

        <div className="flex flex-col-reverse gap-2.5 sm:flex-row">
          <button
            type="button"
            onClick={decline}
            disabled={saving}
            className="rounded-full border border-neutral-200 bg-white px-5 py-3 text-sm font-bold text-hai-plum transition-colors hover:bg-neutral-100 disabled:opacity-60"
          >
            {t('termsConsent.decline')}
          </button>
          <button
            type="button"
            onClick={accept}
            disabled={!acceptsTerms || !hasReadPrivacy || saving}
            className="flex-1 rounded-full bg-hai-plum px-5 py-3 text-sm font-bold text-white transition-colors hover:bg-black disabled:cursor-not-allowed disabled:bg-neutral-200 disabled:text-neutral-500"
          >
            {t('termsConsent.accept')}
          </button>
        </div>

        <p className="mt-4 text-xs leading-relaxed text-neutral-500">{t('termsConsent.note')}</p>
      </div>
    </div>
  )
}
