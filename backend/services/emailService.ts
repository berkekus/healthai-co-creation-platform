import nodemailer, { Transporter } from 'nodemailer'
import logger from '../src/logger'
import { escapeHtml } from '../utils/escapeHtml'

let transporter: Transporter | null = null

function getTransporter(): Transporter | null {
  if (transporter) return transporter
  const host = process.env.SMTP_HOST
  if (!host) return null

  transporter = nodemailer.createTransport({
    host,
    port: parseInt(process.env.SMTP_PORT ?? '587', 10),
    secure: process.env.SMTP_SECURE === 'true',
    auth: process.env.SMTP_USER
      ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
      : undefined,
  })
  return transporter
}

const FROM = process.env.SMTP_FROM ?? '"HEALTH AI" <noreply@healthai.local>'
const CANONICAL_PRODUCTION_APP_URL = 'https://www.healthcocreate.com'

function getAppUrl(): string {
  const configuredUrl = process.env.APP_BASE_URL ?? process.env.CLIENT_ORIGIN

  // Verification and password-reset links are public, long-lived links. Never
  // send production users to a temporary Vercel deployment when the canonical
  // custom domain is available.
  if (process.env.NODE_ENV === 'production') {
    if (!configuredUrl || /^https:\/\/[^/]+\.vercel\.app(?:\/|$)/i.test(configuredUrl)) {
      return CANONICAL_PRODUCTION_APP_URL
    }
  }

  return (configuredUrl ?? 'http://localhost:5173').replace(/\/+$/, '')
}

export const APP_URL = getAppUrl()

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

// Resend accepts about two requests per second per account. When a class
// registers together, mails go out one by one with a gap, and a 429 is retried:
// a student whose verification mail is lost cannot sign in at all.
const SEND_GAP_MS = 600
const MAX_SEND_ATTEMPTS = 4
let previousSend: Promise<unknown> = Promise.resolve()

function inTurn<T>(task: () => Promise<T>): Promise<T> {
  const run = previousSend.then(task, task)
  previousSend = run.then(() => sleep(SEND_GAP_MS), () => sleep(SEND_GAP_MS))
  return run
}

async function sendViaResendApi(to: string, subject: string, html: string): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ from: FROM, to, subject, html }),
    })
    if (res.ok) return

    const retryable = res.status === 429 || res.status >= 500
    if (!retryable || attempt === MAX_SEND_ATTEMPTS) {
      throw new Error(`Resend API error ${res.status}: ${await res.text()}`)
    }
    const retryAfterSeconds = Number(res.headers.get('retry-after'))
    await sleep(retryAfterSeconds > 0 ? retryAfterSeconds * 1000 : 1000 * attempt)
  }
}

async function send(to: string, subject: string, html: string): Promise<void> {
  // Always extract and log links in dev so they're visible even if sending fails
  if (process.env.NODE_ENV !== 'production') {
    const links = [...html.matchAll(/href="([^"]+)"/g)].map(m => m[1]).filter(u => u.startsWith('http'))
    if (links.length) {
      console.log(`\n📧 EMAIL → ${to}\n   Subject: ${subject}\n   Link: ${links[0]}\n`)
    }
  }

  // Prefer Resend's HTTPS API — many PaaS hosts (e.g. Render) block outbound SMTP ports entirely
  if (process.env.RESEND_API_KEY) {
    try {
      await inTurn(() => sendViaResendApi(to, subject, html))
      logger.info({ to, subject }, '[EMAIL] Sent successfully (Resend API)')
    } catch (err) {
      logger.error({ err, to, subject }, '[EMAIL] Resend API send failed — link still logged to console above')
    }
    return
  }

  const t = getTransporter()
  if (!t) {
    logger.warn({ to, subject }, '[EMAIL] No email provider configured — link logged to console above')
    return
  }

  try {
    await inTurn(() => t.sendMail({ from: FROM, to, subject, html }))
    logger.info({ to, subject }, '[EMAIL] Sent successfully (SMTP)')
  } catch (err) {
    logger.error({ err, to, subject }, '[EMAIL] SMTP send failed — link still logged to console above')
    // Do NOT re-throw: registration/password-reset must succeed even if email fails
  }
}

export async function sendVerificationEmail(to: string, token: string, name: string): Promise<void> {
  const verifyUrl = `${APP_URL}/verify-email?token=${encodeURIComponent(token)}`
  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px;">
      <h1 style="color: #36213E;">Welcome to HEALTH AI, ${escapeHtml(name)}!</h1>
      <p>Open the link and enter the password you used to register. This link will expire in 24 hours.</p>
      <p style="margin: 32px 0;">
        <a href="${verifyUrl}" style="background: #36213E; color: white; padding: 12px 24px; text-decoration: none; border-radius: 8px; display: inline-block;">
          Verify my email
        </a>
      </p>
      <p style="color: #666; font-size: 13px;">If the button does not work, copy this link into your browser:</p>
      <p style="word-break: break-all; color: #36213E; font-size: 13px;"><a href="${verifyUrl}">${verifyUrl}</a></p>
      <hr style="border: none; border-top: 1px solid #eee; margin: 32px 0;">
      <p style="color: #999; font-size: 12px;">If you did not register on HEALTH AI, please ignore this email.</p>
    </div>
  `
  await send(to, 'Verify your HEALTH AI account', html)
}

export async function sendPasswordResetEmail(to: string, token: string, name: string): Promise<void> {
  const resetUrl = `${APP_URL}/reset-password?token=${encodeURIComponent(token)}`
  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px;">
      <h1 style="color: #36213E;">Reset your password, ${escapeHtml(name)}</h1>
      <p>We received a request to reset the password for your HEALTH AI account. Click the button below to set a new password. This link will expire in <strong>1 hour</strong>.</p>
      <p style="margin: 32px 0;">
        <a href="${resetUrl}" style="background: #36213E; color: white; padding: 12px 24px; text-decoration: none; border-radius: 8px; display: inline-block;">
          Reset my password
        </a>
      </p>
      <p style="color: #666; font-size: 13px;">If the button does not work, copy this link into your browser:</p>
      <p style="word-break: break-all; color: #36213E; font-size: 13px;"><a href="${resetUrl}">${resetUrl}</a></p>
      <hr style="border: none; border-top: 1px solid #eee; margin: 32px 0;">
      <p style="color: #999; font-size: 12px;">If you did not request a password reset, you can safely ignore this email. Your password will not change.</p>
    </div>
  `
  await send(to, 'Reset your HEALTH AI password', html)
}

export async function sendAccountDeletedEmail(to: string, name: string): Promise<void> {
  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px;">
      <h1 style="color: #36213E;">Account deleted</h1>
      <p>Hi ${escapeHtml(name)},</p>
      <p>Your HEALTH AI account and personal data have been permanently deleted, as requested under GDPR Article 17 (Right to erasure).</p>
      <p>Audit logs related to your account are retained for 12 months as required by our security policy.</p>
      <p style="color: #999; font-size: 12px; margin-top: 32px;">— The HEALTH AI team</p>
    </div>
  `
  await send(to, 'Your HEALTH AI account has been deleted', html)
}

export async function sendWeeklyDigestEmail(to: string, html: string): Promise<void> {
  await send(to, 'Your HEALTH AI Weekly Digest', html)
}
