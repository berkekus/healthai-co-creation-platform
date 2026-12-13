/**
 * End-to-end smoke test of the built server: npm run smoke
 *
 * Starts a throwaway MongoDB and the compiled server on a free port, goes through
 * registration, posting and a meeting request over HTTP, then removes everything.
 * It never talks to a server or database you already have.
 */
import { createHash, randomBytes } from 'crypto'
import { ChildProcess, spawn } from 'child_process'
import { mkdtempSync, rmSync } from 'fs'
import { createServer } from 'net'
import { tmpdir } from 'os'
import path from 'path'
import { MongoMemoryReplSet } from 'mongodb-memory-server'
import mongoose from 'mongoose'
import User from '../models/User'
import Post from '../models/Post'
import jwt from 'jsonwebtoken'
import { hashPassword } from '../utils/passwordHash'

const testSecret = 'smoke-test-secret-that-is-long-enough'
const capacity = process.argv.includes('--capacity')

const SERVER_ENTRY = path.join(__dirname, '..', 'src', 'index.js')
const PASSWORD = 'smoke-password-1'

let base = ''
let failures = 0

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

async function step(label: string, check: () => Promise<void>) {
  try {
    await check()
    console.log(`  ok    ${label}`)
  } catch (err) {
    failures++
    console.log(`  FAIL  ${label}\n        ${(err as Error).message}`)
  }
}

async function call(method: string, route: string, options: { token?: string; body?: unknown } = {}) {
  const res = await fetch(`${base}${route}`, {
    signal: AbortSignal.timeout(45_000),
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
    },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  })
  const text = await res.text()
  return { status: res.status, body: text ? JSON.parse(text) : null }
}

function expect(condition: unknown, message: string) {
  if (!condition) throw new Error(message)
}

function expectStatus(res: { status: number; body: unknown }, status: number) {
  expect(res.status === status, `expected ${status}, got ${res.status}: ${JSON.stringify(res.body)}`)
}

async function journey() {
  const engineer = { name: 'Smoke Engineer', email: 'engineer@smoke.edu', role: 'engineer', token: '' }
  const doctor = { name: 'Smoke Doctor', email: 'doctor@smoke.edu', role: 'healthcare_professional', token: '' }
  const signIn = (email: string, password = PASSWORD) => call('POST', '/api/auth/login', { body: { email, password } })

  await step('two people register', async () => {
    for (const { name, email, role } of [engineer, doctor]) {
      expectStatus(await call('POST', '/api/auth/register', {
        body: { name, email, role, password: PASSWORD, institution: 'Smoke University', city: 'Ankara', country: 'Turkey' },
      }), 201)
    }
  })

  await step('an unverified account cannot sign in', async () => {
    expectStatus(await signIn(engineer.email), 403)
  })

  await step('both confirm their registration password with a verification link', async () => {
    for (const { email } of [engineer, doctor]) {
      // Supply a test link in place of delivery to an external mailbox.
      const token = randomBytes(32).toString('hex')
      await User.updateOne({ email }, { $set: { verifyToken: createHash('sha256').update(token).digest('hex') } })
      expectStatus(await call('POST', '/api/auth/verify-email', { body: { token, password: PASSWORD } }), 200)
    }
  })

  await step('both sign in once verified', async () => {
    for (const person of [engineer, doctor]) {
      const res = await signIn(person.email)
      expectStatus(res, 200)
      person.token = res.body.data.token
    }
  })

  await step('the session knows who is signed in', async () => {
    const res = await call('GET', '/api/auth/me', { token: engineer.token })
    expectStatus(res, 200)
    expect(res.body.data.email === engineer.email, `signed in as ${res.body.data.email}`)
  })

  let postId = ''
  await step('the engineer drafts a post and publishes it', async () => {
    const draft = await call('POST', '/api/posts', {
      token: engineer.token,
      body: {
        title: 'Smoke test: ECG alerting',
        domain: 'cardiology',
        expertiseRequired: 'Cardiology',
        description: 'A post made by the smoke test to walk through the platform.',
        projectStage: 'idea',
        collaborationType: 'research_partner',
        levelOfCommitment: 'flexible',
        confidentiality: 'public_pitch',
        city: 'Ankara',
        country: 'Turkey',
        expiryDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
      },
    })
    expectStatus(draft, 201)
    postId = draft.body.data.id
    const published = await call('POST', `/api/posts/${postId}/publish`, { token: engineer.token })
    expectStatus(published, 200)
    expect(published.body.data.status === 'active', `post status is ${published.body.data.status}`)
  })

  await step('the doctor finds the post in the list', async () => {
    const res = await call('GET', '/api/posts', { token: doctor.token })
    expectStatus(res, 200)
    const ids = res.body.data.posts.map((p: { id?: string; _id?: string }) => p.id ?? p._id)
    expect(ids.includes(postId), `post ${postId} is not listed`)
  })

  let meetingId = ''
  await step('the doctor asks for a meeting', async () => {
    const date = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
    const res = await call('POST', '/api/meetings', {
      token: doctor.token,
      body: {
        postId,
        message: 'I would like to talk about the clinical side of this.',
        ndaAccepted: true,
        proposedSlots: [{ date, time: '10:00' }],
      },
    })
    expectStatus(res, 201)
    meetingId = res.body.data.id
  })

  await step('the engineer accepts it', async () => {
    const res = await call('POST', `/api/meetings/${meetingId}/accept`, { token: engineer.token })
    expectStatus(res, 200)
    expect(res.body.data.status === 'time_proposed', `meeting status is ${res.body.data.status}`)
  })

  if (process.argv.includes('--chat')) {
    await step('two participants exchange live messages after meeting acceptance', async () => {
      // Optional full-stack check using the exact client installed for the frontend.
      const { io } = require(require.resolve('socket.io-client', {
        paths: [path.resolve(__dirname, '../../../frontend')],
      }))
      const chat = await call('GET', '/api/conversations/by-meeting/' + meetingId, { token: doctor.token })
      expectStatus(chat, 200)
      const id = chat.body.data.id ?? chat.body.data._id
      for (const [sender, recipient] of [[doctor, engineer], [engineer, doctor]]) {
        const socket = io(base, { auth: { token: recipient.token }, transports: ['websocket'], reconnection: false })
        let timer: ReturnType<typeof setTimeout> | undefined
        try {
          const content = 'Meeting follow-up from ' + sender.name
          const received = new Promise<void>((resolve, reject) => {
            timer = setTimeout(() => reject(new Error('Chat delivery timeout')), 5000)
            socket.once('connect_error', reject)
            socket.once('new_message', (event: { conversationId: string; message: { content: string } }) => {
              if (event.conversationId === id && event.message.content === content) resolve()
              else reject(new Error('Unexpected chat message'))
            })
          })
          const sent = new Promise<void>((resolve, reject) => {
            socket.once('connect', () => {
              call('POST', '/api/conversations/' + id + '/messages', { token: sender.token, body: { content } })
                .then(response => expectStatus(response, 201)).then(resolve, reject)
            })
          })
          await Promise.all([sent, received])
        } finally {
          clearTimeout(timer)
          socket.disconnect()
        }
      }
    })
  }

  await step('the doctor is notified', async () => {
    // The notice is written just after the response, so give it a moment.
    for (let attempt = 0; attempt < 20; attempt++) {
      const res = await call('GET', '/api/notifications', { token: doctor.token })
      expectStatus(res, 200)
      if (res.body.data.notifications.some((n: { type: string }) => n.type === 'meeting_accepted')) return
      await sleep(250)
    }
    throw new Error('no meeting_accepted notification arrived')
  })

  await step('a wrong password is refused', async () => {
    expectStatus(await signIn(engineer.email, 'not-the-password'), 401)
  })

  await step('a request without a token is refused', async () => {
    expectStatus(await call('GET', '/api/auth/me'), 401)
  })
}

function freePort() {
  return new Promise<number>((resolve, reject) => {
    const probe = createServer()
    probe.once('error', reject)
    probe.listen(0, () => {
      const { port } = probe.address() as { port: number }
      probe.close(() => resolve(port))
    })
  })
}

async function waitUntilHealthy(server: ChildProcess) {
  const deadline = Date.now() + 60_000
  while (Date.now() < deadline) {
    if (server.exitCode !== null) throw new Error(`the server stopped with exit code ${server.exitCode}`)
    try {
      if ((await call('GET', '/api/health')).body?.status === 'ok') return
    } catch {
      // not listening yet
    }
    await sleep(250)
  }
  throw new Error('the server did not become healthy within 60 seconds')
}

function stop(server: ChildProcess) {
  return new Promise<void>(resolve => {
    if (server.exitCode !== null) return resolve()
    server.once('exit', () => resolve())
    server.kill()
  })
}

async function main() {
  const db = await MongoMemoryReplSet.create({ replSet: { count: 1 } })
  const workDir = mkdtempSync(path.join(tmpdir(), 'healthai-smoke-'))
  const port = await freePort()
  base = `http://127.0.0.1:${port}`

  // Only these variables are passed on, and the empty working folder holds no .env,
  // so the server cannot reach a real database, mail account or AI key.
  const server = spawn(process.execPath, ['--single-threaded-gc', SERVER_ENTRY], {
    cwd: workDir,
    env: {
      PATH: process.env.PATH,
      SystemRoot: process.env.SystemRoot, // Windows needs it for networking
      NODE_ENV: 'test',
      RATE_LIMIT_ENABLED: String(capacity),
      ...(capacity && process.argv.includes('--four-workers')
        ? { BCRYPT_CONCURRENCY: '4', UV_THREADPOOL_SIZE: '6' }
        : { BCRYPT_CONCURRENCY: capacity && process.argv.includes('--two-workers') ? '2' : '1' }),
      PORT: String(port),
      MONGO_URI: db.getUri(),
      JWT_SECRET: testSecret,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let output = ''
  server.stdout.on('data', chunk => { output += chunk })
  server.stderr.on('data', chunk => { output += chunk })

  console.log(`\n${capacity ? 'Capacity' : 'Smoke'} test of the built server on ${base}\n`)
  try {
    await mongoose.connect(db.getUri())
    await waitUntilHealthy(server)
    if (capacity) await measureCapacity()
    else await journey()
  } catch (err) {
    failures++
    console.log(`  FAIL  ${(err as Error).message}`)
  } finally {
    await stop(server)
    await mongoose.disconnect()
    await db.stop()
    rmSync(workDir, { recursive: true, force: true })
  }

  if (failures > 0) {
    console.log(`\n${failures} check(s) failed. Last server output:\n${output.slice(-4000)}`)
    process.exit(1)
  }
  console.log('\nAll checks passed.\n')
}

main().catch(err => {
  console.error(err)
  process.exit(1)
})

// Only runs against the temporary replica set and child server created above.
async function measureCapacity() {
  const password = await hashPassword(PASSWORD)
  const users = await User.insertMany(Array.from({ length: 200 }, (_, i) => ({
    name: 'Test User ' + i, email: 'test' + i + '@example.org', password,
    role: 'engineer', isVerified: true, institution: 'Test', city: 'Ankara', country: 'Turkey',
  })))
  await Post.insertMany(users.map(user => ({
    authorId: user._id, authorName: user.name, authorRole: user.role, title: 'Test project',
    domain: 'cardiology', expertiseRequired: 'Cardiology', description: 'Synthetic project',
    projectStage: 'idea', collaborationType: 'research_partner', confidentiality: 'public_pitch',
    city: user.city, country: user.country, status: 'active', expiryDate: new Date(Date.now() + 86400000),
  })))
  await Promise.all([Post.init(), User.init()])
  const routes = [
    '/api/posts/dashboard',
    '/api/meetings', '/api/notifications/unread-count', '/api/conversations/unread',
  ]
  const loginInterval = process.argv.includes('--spread') ? 150 : process.argv.includes('--one-second') ? 5 : 0
  const samples = new Map<string, number[]>()
  async function timed<T>(name: string, operation: () => Promise<T>) {
    const start = performance.now()
    try {
      const result = await operation()
      const values = samples.get(name) ?? []
      values.push(performance.now() - start)
      samples.set(name, values)
      return result
    } catch (error) {
      failures++
      if (failures <= 5) console.error(name, (error as Error).message, (error as { cause?: Error }).cause?.message)
    }
  }
  async function dashboard(token: string) {
    const results = await Promise.allSettled(routes.map(async route => {
      const response = await call('GET', route, { token })
      expect(response.status === 200 && response.body?.success, route + ' HTTP ' + response.status)
    }))
    for (const result of results) if (result.status === 'rejected') throw result.reason
  }
  // Use separate sessions so a login failure cannot shrink the panel workload.
  const panelBurst = () => Promise.all(users.map(async (user, i) => {
    await sleep(i * 5)
    const token = jwt.sign({ id: user.id, role: user.role, tokenVersion: user.tokenVersion }, testSecret, { expiresIn: '5m' })
    await timed('dashboard burst', () => dashboard(token))
  }))
  const loginFirst = process.argv.includes('--login-first')
  if (!loginFirst) await panelBurst()
  console.log('Login interval (ms)', loginInterval, 'login first', loginFirst)
  await Promise.all(users.map(async (user, i) => {
    if (loginInterval) await sleep(i * loginInterval)
    const token = await timed('login', async () => {
      const response = await call('POST', '/api/auth/login', { body: { email: user.email, password: PASSWORD } })
      expect(response.status === 200 && response.body?.data?.token && response.body.data.user.email === user.email,
        'login HTTP ' + response.status)
      return response.body.data.token as string
    })
    if (token) {
      await timed('dashboard after login', () => dashboard(token))
    }
  }))
  if (loginFirst) await panelBurst()
  for (const [name, values] of samples) {
    values.sort((a, b) => a - b)
    const ms = (p: number) => Math.round(values[Math.ceil(values.length * p) - 1])
    console.log(name, { passed: values.length, p50ms: ms(.5), p95ms: ms(.95), maxMs: ms(1) })
  }
}
