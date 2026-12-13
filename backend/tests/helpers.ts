import supertest from 'supertest'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { beforeAll, afterAll } from 'vitest'
import app from '../src/app'
import User from '../models/User'

// Keep a single loopback port for this suite, including concurrent requests.
const server = createServer(app)
beforeAll(async () => {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
})
afterAll(async () => {
  if (!server.listening) return
  await new Promise<void>((resolve, reject) => {
    server.close(err => err ? reject(err) : resolve())
  })
})
export const api = supertest(server)

let _counter = 0
export function uniqueEmail() {
  return `user${++_counter}-${Date.now()}@test.edu`
}

export interface CreatedUser {
  user: { id: string; name: string; email: string; role: string; isVerified: boolean }
  token: string
  email: string
  password: string
}

export async function createUser(overrides: Record<string, unknown> = {}): Promise<CreatedUser> {
  const email = (overrides.email as string) ?? uniqueEmail()
  const password = (overrides.password as string) ?? 'password123'
  const requestedRole = overrides.role as string | undefined
  const { role: _role, ...registrationOverrides } = overrides
  const regRes = await api.post('/api/auth/register').send({
    name: 'Test User',
    email,
    password,
    institution: 'Test University',
    city: 'Istanbul',
    country: 'Turkey',
    ...registrationOverrides,
    // Public registration must never create an admin. Tests elevate a verified
    // fixture directly, mirroring the controlled production admin workflow.
    role: requestedRole === 'admin' ? 'engineer' : (requestedRole ?? 'engineer'),
  })
  if (regRes.status !== 201) throw new Error(`createUser register failed: ${JSON.stringify(regRes.body)}`)

  // Bypass email verification in tests by flipping the flag directly
  await User.findOneAndUpdate(
    { email: email.toLowerCase() },
    {
      $set: {
        isVerified: true,
        ...(requestedRole === 'admin' ? { role: 'admin' } : {}),
      },
      $unset: { verifyToken: 1, verifyTokenExpires: 1 },
    }
  )

  const loginRes = await api.post('/api/auth/login').send({ email, password })
  if (loginRes.status !== 200) throw new Error(`createUser login failed: ${JSON.stringify(loginRes.body)}`)

  return { user: loginRes.body.data.user, token: loginRes.body.data.token, email, password }
}

/** A YYYY-MM-DD date relative to today, so slot fixtures never expire into the past. */
export function futureDate(daysFromNow: number) {
  return new Date(Date.now() + daysFromNow * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
}

export async function createPost(token: string, overrides: Record<string, unknown> = {}) {
  const res = await api
    .post('/api/posts')
    .set('Authorization', `Bearer ${token}`)
    .send({
      title: 'Test Post',
      domain: 'cardiology',
      expertiseRequired: 'Machine Learning',
      description: 'A test post for integration tests.',
      projectStage: 'idea',
      collaborationType: 'research_partner',
      levelOfCommitment: 'flexible',
      confidentiality: 'public_pitch',
      city: 'Istanbul',
      country: 'Turkey',
      expiryDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
      ...overrides,
    })
  if (res.status !== 201) throw new Error(`createPost failed: ${JSON.stringify(res.body)}`)
  return res.body.data
}

export async function createPublishedPost(token: string, overrides: Record<string, unknown> = {}) {
  const post = await createPost(token, overrides)
  const res = await api.post(`/api/posts/${post.id ?? post._id}/publish`).set('Authorization', `Bearer ${token}`)
  if (res.status !== 200) throw new Error(`publish failed: ${JSON.stringify(res.body)}`)
  return res.body.data
}
