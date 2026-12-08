import { describe, it, expect, vi } from 'vitest'
import { api, createUser } from './helpers'
import User from '../models/User'
import Log from '../models/Log'

const accept = (token: string, version?: string) =>
  api.post('/api/auth/me/terms').set('Authorization', `Bearer ${token}`).send({ version })
const me = (token: string) => api.get('/api/auth/me').set('Authorization', `Bearer ${token}`)

// Log entries are written after the response is sent.
const acceptanceLogs = (userId: string) => Log.countDocuments({ userId, action: 'terms_accept' })

describe('accepting the Terms of Use', () => {
  it('reports a new account as not having accepted yet', async () => {
    const { token, user } = await createUser()

    expect(user).toHaveProperty('termsAccepted', false)
    expect((await me(token)).body.data.termsAccepted).toBe(false)
  })

  it('records the version and the date, and remembers them', async () => {
    const { token, user } = await createUser()
    const before = Date.now()

    const res = await accept(token, '1.0')

    expect(res.status).toBe(200)
    expect(res.body.data.termsAccepted).toBe(true)
    expect((await me(token)).body.data.termsAccepted).toBe(true)
    const stored = await User.findById(user.id).lean()
    expect(stored?.termsAcceptedVersion).toBe('1.0')
    expect(stored?.termsAcceptedAt?.getTime()).toBeGreaterThanOrEqual(before)
  })

  it('writes the acceptance to the admin log', async () => {
    const { token, user } = await createUser()

    await accept(token, '1.0')

    await vi.waitFor(async () => expect(await acceptanceLogs(user.id)).toBe(1))
  })

  it('keeps the first date and logs once when accepted again, as from a second tab', async () => {
    const { token, user } = await createUser()
    await accept(token, '1.0')
    const first = (await User.findById(user.id).lean())?.termsAcceptedAt
    await vi.waitFor(async () => expect(await acceptanceLogs(user.id)).toBe(1))

    const again = await accept(token, '1.0')
    await new Promise(resolve => setTimeout(resolve, 200))

    expect(again.status).toBe(200)
    expect(again.body.data.termsAccepted).toBe(true)
    expect((await User.findById(user.id).lean())?.termsAcceptedAt).toEqual(first)
    expect(await acceptanceLogs(user.id)).toBe(1)
  })

  it('refuses any version but the current one, so a stale page cannot accept for the user', async () => {
    const { token } = await createUser()

    expect((await accept(token, '0.9')).status).toBe(409)
    expect((await accept(token)).status).toBe(409)
    expect((await me(token)).body.data.termsAccepted).toBe(false)
  })

  it('needs a signed-in user', async () => {
    const res = await api.post('/api/auth/me/terms').send({ version: '1.0' })

    expect(res.status).toBe(401)
  })
})
