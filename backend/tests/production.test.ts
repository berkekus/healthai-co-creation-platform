import { afterEach, describe, expect, it, vi } from 'vitest'
import { allowedOrigin } from '../config/origins'
import { verifyTurnstile } from '../utils/verifyTurnstile'

describe('production safeguards', () => {
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals() })

  it('only accepts configured browser origins in production', () => {
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('CLIENT_ORIGIN', 'https://www.example.org')
    vi.stubEnv('CLIENT_ORIGIN_EXTRA', 'https://example.org, https://second.example.org')
    expect(allowedOrigin('https://www.example.org')).toBe(true)
    expect(allowedOrigin('https://second.example.org')).toBe(true)
    expect(allowedOrigin('http://localhost:5173')).toBe(false)
    expect(allowedOrigin('https://healthai-co-creation-platform.vercel.app')).toBe(false)
  })

  it('rejects missing and example secrets without sending requests', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    const request = vi.fn()
    vi.stubGlobal('fetch', request)
    for (const key of ['', ' ', '1x0000000000000000000000000000000AA']) {
      vi.stubEnv('TURNSTILE_SECRET_KEY', key)
      expect(await verifyTurnstile('token')).toBe(false)
    }
    expect(request).not.toHaveBeenCalled()
  })
})
