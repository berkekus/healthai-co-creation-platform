import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { sendVerificationEmail, sendPasswordResetEmail, sendAccountDeletedEmail } from '../services/emailService'

const accepted = () => new Response('{"id":"mail_1"}', { status: 200 })

describe('verification mail delivery through Resend', () => {
  beforeEach(() => { process.env.RESEND_API_KEY = 're_test_key' })
  afterEach(() => {
    delete process.env.RESEND_API_KEY
    vi.unstubAllGlobals()
  })

  it('retries a mail the provider turned away with 429', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response('{"name":"rate_limit_exceeded"}', { status: 429, headers: { 'retry-after': '1' } }))
      .mockResolvedValueOnce(accepted())
    vi.stubGlobal('fetch', fetchMock)

    await sendVerificationEmail('student@example.edu', 'token', 'Student')

    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('sends one mail at a time when a class registers together', async () => {
    let inFlight = 0
    let peak = 0
    vi.stubGlobal('fetch', vi.fn(async () => {
      inFlight++
      peak = Math.max(peak, inFlight)
      await new Promise(resolve => setTimeout(resolve, 20))
      inFlight--
      return accepted()
    }))

    await Promise.all([1, 2, 3].map(i => sendVerificationEmail(`s${i}@example.edu`, 'token', 'Student')))

    expect(peak).toBe(1)
  })

  // Anyone can sign up with somebody else's address, so the name must not be able to add a link to our mail.
  it('shows the name in account mails as text, not as markup', async () => {
    const bodies: string[] = []
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init: { body: string }) => {
      bodies.push((JSON.parse(init.body) as { html: string }).html)
      return accepted()
    }))
    const name = '<a href="https://evil.test">Claim your prize</a>'

    await sendVerificationEmail('victim@example.edu', 'token', name)
    await sendPasswordResetEmail('victim@example.edu', 'token', name)
    await sendAccountDeletedEmail('victim@example.edu', name)

    expect(bodies).toHaveLength(3)
    for (const html of bodies) {
      expect(html).not.toContain('href="https://evil.test"')
      expect(html).toContain('&lt;a href=&quot;https://evil.test&quot;&gt;Claim your prize&lt;/a&gt;')
    }
  })
})
