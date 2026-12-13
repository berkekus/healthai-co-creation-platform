import nodemailer, { Transporter } from 'nodemailer'
import logger from '../src/logger'
import { enqueueEmail } from './emailQueue'
import type { EmailKind } from '../models/EmailJob'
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

async function send(kind: EmailKind, to: string, subject: string, html: string, eventId: string): Promise<void> {
  if (process.env.RESEND_API_KEY) {
    await enqueueEmail(kind, { from: FROM, to, subject, html }, eventId)
    return
  }

  // Always extract and log links in dev so they're visible even if sending fails
  if (process.env.NODE_ENV !== 'production') {
    const links = [...html.matchAll(/href="([^"]+)"/g)].map(m => m[1]).filter(u => u.startsWith('http'))
    if (links.length) {
      console.log(`\n📧 EMAIL → ${to}\n   Subject: ${subject}\n   Link: ${links[0]}\n`)
    }
  }

  const smtp = getTransporter()
  if (!smtp) {
    if (process.env.NODE_ENV === 'production') throw new Error('No email provider configured')
    return
  }
  // Keep SMTP-only development setups independent of the Resend worker.
  try {
    await smtp.sendMail({ from: FROM, to, subject, html })
  } catch {
    logger.error({ kind }, 'SMTP delivery failed')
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
  await send('verification', to, 'Verify your HEALTH AI account', html, token)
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
  await send('reset', to, 'Reset your HEALTH AI password', html, token)
}

export async function sendAccountDeletedEmail(to: string, name: string, userId: string): Promise<void> {
  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px;">
      <h1 style="color: #36213E;">Account deleted</h1>
      <p>Hi ${escapeHtml(name)},</p>
      <p>Your HEALTH AI account and personal data have been permanently deleted, as requested under GDPR Article 17 (Right to erasure).</p>
      <p>Audit logs related to your account are retained for 12 months as required by our security policy.</p>
      <p style="color: #999; font-size: 12px; margin-top: 32px;">— The HEALTH AI team</p>
    </div>
  `
  await send('deletion', to, 'Your HEALTH AI account has been deleted', html, userId)
}

export async function sendWeeklyDigestEmail(to: string, html: string): Promise<void> {
  await send('digest', to, 'Your HEALTH AI Weekly Digest', html, new Date().toISOString().slice(0, 10))
}
