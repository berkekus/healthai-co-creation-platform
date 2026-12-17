import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Turnstile, type TurnstileInstance } from '@marsidev/react-turnstile'
import { TURNSTILE_SITE_KEY, captchaConfigured, captchaBlocks } from '../../lib/turnstile'
import { ROUTES } from '../../constants/routes'
import { useAuthStore } from '../../store/authStore'

type Status = 'idle' | 'confirm' | 'verifying' | 'success' | 'already' | 'error'

export default function VerifyEmailPage() {
  const { t } = useTranslation()
  const [searchParams] = useSearchParams()
  const { verifyEmail, resendVerification, pendingVerificationEmail, verificationResent, registrationDraft } = useAuthStore()
  const successHeading = useRef<HTMLHeadingElement>(null)
  const token = searchParams.get('token')

  const [status, setStatus] = useState<Status>(token ? 'confirm' : 'idle')
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [resendEmail, setResendEmail] = useState(pendingVerificationEmail ?? '')
  const [resendSent, setResendSent] = useState(false)
  const [resendError, setResendError] = useState<string | null>(null)
  const [resending, setResending] = useState(false)
  const [captchaToken, setCaptchaToken] = useState<string | null>(null)
  const captchaRef = useRef<TurnstileInstance>(null)

  const confirm = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!token || status !== 'confirm') return
    const password = String(new FormData(event.currentTarget).get('password') ?? '')
    setStatus('verifying')
    setErrorMsg(null)
    await verifyEmail(token, password)
    const { error, errorStatus } = useAuthStore.getState()
    if (errorStatus === 409) setStatus('already')
    else if (errorStatus === 400) {
      setErrorMsg(t('authPage.verify.linkInvalid'))
      setStatus('error')
    } else if (error) {
      setErrorMsg(errorStatus === 422 ? t('authPage.verify.mismatch') : error)
      setStatus(errorStatus === 422 || errorStatus === 429 ? 'confirm' : 'error')
    } else setStatus('success')
  }

  // The result replaces the page without user action, so move focus there for screen readers.
  useEffect(() => {
    if (status === 'success' || status === 'already') successHeading.current?.focus()
  }, [status])

  const handleResend = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!resendEmail.trim()) return
    setResending(true); setResendSent(false); setResendError(null)
    const sent = await resendVerification(resendEmail.trim(), captchaToken ?? undefined)
    setResending(false)
    // A Turnstile token works once; get a fresh one for another try.
    captchaRef.current?.reset()
    setCaptchaToken(null)
    if (sent) setResendSent(true)
    else setResendError(useAuthStore.getState().error ?? t('authPage.verify.resendFailed'))
  }

  if (status === 'confirm') {
    return (
      <PageShell>
        <form onSubmit={confirm} className="mx-auto max-w-md space-y-5 py-12">
          <h1 className="text-3xl font-black text-hai-plum">{t('auth.verify.title')}</h1>
          <p>{t('authPage.verify.confirmRegistration')}</p>
          <label className="block font-semibold">
            {t('auth.login.password')}
            <input name="password" type="password" autoComplete="current-password" required autoFocus
              className="mt-2 block w-full rounded-xl border border-line px-4 py-3" />
          </label>
          {errorMsg && <p role="alert" className="text-red-700">{errorMsg}</p>}
          <button type="submit" className="w-full rounded-full bg-hai-plum px-5 py-3 font-bold text-white">
            {t('auth.verify.title')}
          </button>
          <Link className="block underline" to={ROUTES.FORGOT_PASSWORD}>{t('authPage.verify.pendingResetLink')}</Link>
        </form>
      </PageShell>
    )
  }

  if (status === 'verifying') {
    return (
      <PageShell>
        <div className="flex flex-col items-center justify-center min-h-[60vh] text-center">
          <div className="w-14 h-14 rounded-full border-4 border-[#c4c4e0] border-t-hai-plum animate-spin mb-6" />
          <h1 className="font-headline font-black text-3xl text-hai-plum mb-2">{t('authPage.verify.verifying')}</h1>
          <p className="text-sm text-ink-muted">{t('authPage.verify.verifyingWait')}</p>
        </div>
      </PageShell>
    )
  }

  if (status === 'success') {
    return (
      <PageShell>
        <div className="flex flex-col items-center justify-center min-h-[60vh] text-center">
          <div className="w-20 h-20 rounded-full bg-[#e8ffe8] flex items-center justify-center mb-6 shadow-[0_16px_40px_-16px_rgba(34,197,94,0.4)]">
            <svg width="36" height="36" viewBox="0 0 36 36" fill="none">
              <circle cx="18" cy="18" r="18" fill="#6FB8C4" />
              <path d="M10 18l6 6 10-10" stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </div>
          <h1 ref={successHeading} tabIndex={-1} className="font-headline font-black text-4xl text-hai-plum mb-3 outline-none">{t('authPage.verify.successTitle')}</h1>
          <p className="text-sm text-ink-muted mb-7 max-w-sm">{t('authPage.verify.successDesc')}</p>
          <Link to={ROUTES.DASHBOARD} className="inline-flex items-center gap-2 bg-hai-plum text-white px-6 py-3 rounded-full font-bold text-sm hover:bg-black transition-colors">
            {t('authPage.verify.successCta')}
          </Link>
        </div>
      </PageShell>
    )
  }

  if (status === 'already') {
    return (
      <PageShell>
        <div className="flex flex-col items-center justify-center min-h-[60vh] text-center">
          <h1 ref={successHeading} tabIndex={-1} className="font-headline font-black text-4xl text-hai-plum mb-3 outline-none">{t('authPage.verify.alreadyTitle')}</h1>
          <p className="text-sm text-ink-muted mb-7 max-w-sm">{t('authPage.verify.alreadyDesc')}</p>
          <Link to={ROUTES.LOGIN} className="inline-flex items-center gap-2 bg-hai-plum text-white px-6 py-3 rounded-full font-bold text-sm hover:bg-black transition-colors">
            {t('authPage.verify.alreadyCta')}
          </Link>
        </div>
      </PageShell>
    )
  }

  if (status === 'error') {
    return (
      <PageShell>
        <div className="max-w-[520px]">
          <StepBadge />
          <div className="w-16 h-16 rounded-full bg-red-50 border border-red-200 flex items-center justify-center mb-7 mt-8">
            <svg width="28" height="28" viewBox="0 0 28 28" fill="none">
              <circle cx="14" cy="14" r="13" stroke="#ef4444" strokeWidth="2" />
              <path d="M14 8v7M14 19v1" stroke="#ef4444" strokeWidth="2.2" strokeLinecap="round" />
            </svg>
          </div>
          <h1 className="font-headline font-black text-4xl leading-tight text-hai-plum mb-3">
            {t('authPage.verify.failTitle')}
          </h1>
          <p className="text-base text-ink-muted mb-8">{errorMsg ?? t('authPage.verify.failDesc')}</p>
          <ResendForm email={resendEmail} onChange={setResendEmail} onSubmit={handleResend} loading={resending} sent={resendSent} error={resendError}
            captchaRef={captchaRef} captchaToken={captchaToken} onCaptcha={setCaptchaToken} />
          <Link to={ROUTES.LOGIN} className="inline-flex items-center gap-1.5 text-hai-teal-dark font-bold text-sm hover:text-hai-plum transition-colors mt-6">
            {t('authPage.verify.alreadyVerified')}
          </Link>
        </div>
      </PageShell>
    )
  }

  return (
    <PageShell>
      <div className="w-full max-w-[1060px] mx-auto grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,420px)] gap-12 items-start">

        {/* ── LEFT CONTENT ── */}
        <div>
          <StepBadge />

          {/* Mail icon with check */}
          <div className="relative w-[68px] h-[68px] mt-8 mb-8">
            <div className="w-[68px] h-[68px] rounded-full bg-hai-teal-soft flex items-center justify-center">
              <svg width="30" height="26" viewBox="0 0 30 26" fill="none">
                <rect x="1" y="1" width="28" height="24" rx="3" stroke="#6F6878" strokeWidth="1.8" />
                <path d="M1 5l14 10L29 5" stroke="#6F6878" strokeWidth="1.8" strokeLinecap="round" />
              </svg>
            </div>
            <div className="absolute -bottom-1 -right-1 w-[22px] h-[22px] rounded-full bg-hai-teal border-2 border-white flex items-center justify-center">
              <svg width="10" height="8" viewBox="0 0 10 8" fill="none">
                <path d="M1 4l3 3 5-6" stroke="white" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </div>
          </div>

          <h1 className="font-headline font-black text-5xl md:text-6xl leading-tight tracking-normal text-hai-plum mb-5">
            {t('authPage.verify.checkTitle')}<span className="text-hai-teal">.</span>
          </h1>

          <p className="text-base text-ink-muted leading-relaxed mb-1">
            {t('authPage.verify.checkDesc', { email: '' })}
          </p>
          {pendingVerificationEmail && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mb-4">
              <span className="inline-block bg-white border border-line-strong rounded-lg px-3 py-1.5 text-sm font-mono text-hai-plum font-semibold">
                {pendingVerificationEmail}
              </span>
              {/* Only when the form can be refilled; after a reload the draft is gone. */}
              {registrationDraft && (
                <span className="text-sm text-ink-muted">
                  {t('authPage.verify.wrongEmail')}{' '}
                  <Link to={ROUTES.REGISTER} state={{ changeEmail: true }} className="font-bold text-hai-teal-dark underline hover:text-hai-plum">
                    {t('authPage.verify.changeEmail')}
                  </Link>
                </span>
              )}
            </div>
          )}
          <p className="text-base text-ink-muted leading-relaxed mb-8">{t('authPage.verify.checkSub')}</p>

          {verificationResent && (
            <div role="status" className="mb-6 max-w-[460px] rounded-[18px] border border-hai-teal bg-hai-teal-soft p-4 text-sm leading-relaxed text-hai-plum">
              <p className="font-semibold">{t('authPage.verify.pendingNotice')}</p>
              <p className="mt-1">
                {t('authPage.verify.pendingForgot')}{' '}
                <Link to={ROUTES.FORGOT_PASSWORD} className="font-bold text-hai-teal-dark underline">{t('authPage.verify.pendingResetLink')}</Link>
              </p>
            </div>
          )}

          {/* Right after registering the address is known: typing another one here would
              only "succeed" silently, since links go to registered addresses only. */}
          <ResendForm
            email={resendEmail}
            onChange={setResendEmail}
            onSubmit={handleResend}
            loading={resending}
            sent={resendSent}
            error={resendError}
            locked={Boolean(pendingVerificationEmail)}
            captchaRef={captchaRef}
            captchaToken={captchaToken}
            onCaptcha={setCaptchaToken}
          />

          <Link
            to={ROUTES.LOGIN}
            className="inline-flex items-center gap-1.5 text-hai-teal-dark font-bold text-sm hover:text-hai-plum transition-colors mt-6"
          >
            {t('authPage.verify.alreadyVerified')}
          </Link>
        </div>

        {/* ── RIGHT ILLUSTRATION ── */}
        <div className="hidden lg:flex items-center justify-center pt-12">
          <EnvelopeIllustration />
        </div>
      </div>
    </PageShell>
  )
}

function PageShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-hai-offwhite font-body px-8 pt-14 pb-20">
      {children}
    </div>
  )
}

function StepBadge() {
  const { t } = useTranslation()
  return (
    <div className="inline-flex items-center gap-2 bg-white border border-neutral-200 rounded-full px-4 py-1.5">
      <span className="w-2 h-2 rounded-full bg-hai-teal" />
      <span className="text-xs font-bold tracking-[0.16em] uppercase text-ink-muted">03</span>
      <span className="text-xs font-bold tracking-[0.16em] uppercase text-hai-plum">{t('auth.verify.title')}</span>
    </div>
  )
}

function ResendForm({ email, onChange, onSubmit, loading, sent, error, locked = false, captchaRef, captchaToken, onCaptcha }: {
  email: string; onChange: (v: string) => void; onSubmit: (e: React.FormEvent) => void; loading: boolean; sent: boolean; error: string | null
  /** Send to the address just registered instead of asking for one. */
  locked?: boolean
  captchaRef: React.RefObject<TurnstileInstance>
  captchaToken: string | null
  onCaptcha: (token: string | null) => void
}) {
  const { t } = useTranslation()
  return (
    <form onSubmit={onSubmit} className="bg-white rounded-[18px] border border-neutral-200 p-5 max-w-[460px]">
      <span className="block text-xs font-bold tracking-[0.16em] uppercase text-ink-muted mb-3">{t('authPage.verify.didntGet')}</span>
      {locked ? (
        <p className="text-sm text-ink-muted mb-3">{t('authPage.verify.resendToShown')}</p>
      ) : (
        <input type="email" value={email} onChange={e => onChange(e.target.value)} placeholder={t('authPage.verify.emailPlaceholder')} required className="w-full bg-hai-offwhite border border-line rounded-xl px-4 py-3 text-sm font-mono text-hai-plum outline-none focus:border-hai-focus focus:bg-white focus:ring-2 focus:ring-hai-teal/20 transition-all mb-3" />
      )}
      {captchaConfigured && (
        <div className="mb-3">
          <Turnstile
            ref={captchaRef}
            siteKey={TURNSTILE_SITE_KEY as string}
            onSuccess={onCaptcha}
            onExpire={() => onCaptcha(null)}
            onError={() => onCaptcha(null)}
            options={{ theme: 'light', size: 'normal' }}
          />
        </div>
      )}
      <div className="flex items-center gap-3 flex-wrap">
        <button type="submit" disabled={loading || !email.trim() || captchaBlocks(captchaToken)} className="inline-flex items-center gap-2.5 bg-hai-plum text-white px-5 py-2.5 rounded-full font-bold text-sm hover:bg-black disabled:opacity-50 disabled:cursor-not-allowed transition-colors">
          <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true"><path d="M1 7h12M7 1l6 6-6 6" stroke="white" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
          {loading ? t('common.loading') : t('authPage.verify.resend')}
        </button>
        {sent && <span role="status" className="text-xs text-hai-teal-dark font-semibold">{t('authPage.verify.sent')}</span>}
        {error && <span role="alert" className="text-xs text-red-600 font-semibold">{error}</span>}
      </div>
    </form>
  )
}

function EnvelopeIllustration() {
  return (
    <div className="relative w-[340px] h-[340px]">
      {/* Decorative background rings */}
      <div className="absolute left-[60px] top-[20px] w-[220px] h-[220px] rounded-full border border-[#d8d8ee] opacity-60" />
      <div className="absolute left-[30px] top-[-10px] w-[280px] h-[280px] rounded-full border border-[#e0e0f0] opacity-40" />

      {/* Floating dots */}
      <div className="absolute top-[28px] left-[52px] w-3 h-3 rounded-full bg-[#a0a0d8] opacity-50" />
      <div className="absolute top-[68px] right-[24px] w-2 h-2 rounded-full bg-[#b0c8e8] opacity-60" />
      <div className="absolute bottom-[60px] right-[18px] w-2.5 h-2.5 rounded-full bg-[#a8d8e8] opacity-50" />
      <div className="absolute bottom-[100px] left-[28px] w-1.5 h-1.5 rounded-full bg-[#9898c8] opacity-40" />

      {/* Sparkle top-right */}
      <svg className="absolute top-[52px] right-[56px] opacity-60" width="14" height="14" viewBox="0 0 14 14" fill="none">
        <path d="M7 1v12M1 7h12M4 4l6 6M10 4L4 10" stroke="#9090c0" strokeWidth="1.4" strokeLinecap="round" />
      </svg>

      {/* Envelope SVG */}
      <svg
        className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2"
        width="220"
        height="200"
        viewBox="0 0 220 200"
        fill="none"
      >
        {/* Envelope back */}
        <rect x="16" y="52" width="188" height="130" rx="10" fill="#b8b8e0" />

        {/* Letter (paper) sticking out */}
        <rect x="56" y="20" width="108" height="110" rx="8" fill="white" />
        <rect x="72" y="40" width="76" height="7" rx="3.5" fill="#e0e0f0" />
        <rect x="72" y="55" width="76" height="5" rx="2.5" fill="#E8F4F7" />
        <rect x="72" y="67" width="56" height="5" rx="2.5" fill="#E8F4F7" />

        {/* Envelope front left flap */}
        <path d="M16 62 L110 130 L16 182" fill="#cccce8" />
        {/* Envelope front right flap */}
        <path d="M204 62 L110 130 L204 182" fill="#c4c4e0" />
        {/* Envelope bottom */}
        <path d="M16 182 L110 130 L204 182 Q204 182 204 182 L204 182 Q204 190 196 190 L24 190 Q16 190 16 182Z" fill="#c8c8e8" />

        {/* Green check circle */}
        <circle cx="130" cy="148" r="28" fill="#6FB8C4" />
        <path d="M119 148l8 8 14-14" stroke="white" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </div>
  )
}
