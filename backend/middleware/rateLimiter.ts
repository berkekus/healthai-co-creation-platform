import { createHash } from 'crypto'
import type { Request } from 'express'
import { rateLimit, ipKeyGenerator, type Options } from 'express-rate-limit'

/**
 * Always on in production. Other environments can opt in.
 *
 * The October usability session had a whole classroom behind one university IP, and
 * per-IP limits locked them out together. So limits that matter are now counted per
 * account (or per email address), and the per-IP limit is only a high ceiling.
 */
function limitsEnabled(): boolean {
  return process.env.NODE_ENV === 'production' || process.env.RATE_LIMIT_ENABLED === 'true'
}

const ipKey = (req: Request) => ipKeyGenerator(req.ip ?? '')
const emailOf = (req: Request) =>
  typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : ''
const userKey = (req: Request) => {
  const userId = (req as Request & { userId?: string }).userId
  return userId ? `user:${userId}` : `ip:${ipKey(req)}`
}

function limiter(options: Partial<Options>) {
  return rateLimit({
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, message: 'Too many requests, please try again later' },
    skip: () => !limitsEnabled(),
    ...options,
  })
}

const MINUTE = 60 * 1000
const HOUR = 60 * MINUTE

/**
 * Ceiling on all sign-in/sign-up traffic from one address; only a flood guard.
 * A launch can put several hundred people on one venue network, each making two
 * to four auth calls (sign up, re-send link, sign in, a mistyped password), so it
 * sits well above that. Bots are stopped by Turnstile, and CPU by the hashing queue.
 */
export const authIpLimiter = limiter({ windowMs: 15 * MINUTE, limit: 3000, keyGenerator: ipKey })

/** Wrong passwords per address and account: stops guessing one account without locking out the room. */
export const loginLimiter = limiter({
  windowMs: 15 * MINUTE,
  limit: 10,
  skipSuccessfulRequests: true,
  keyGenerator: req => `${ipKey(req)}|${emailOf(req)}`,
})

// A classroom can share one IP. Count failures separately for each email link.
export const verificationLimiter = limiter({
  windowMs: 15 * MINUTE,
  limit: 10,
  skipSuccessfulRequests: true,
  keyGenerator: req => createHash('sha256').update(typeof req.body?.token === 'string' ? req.body.token : '').digest('hex'),
})

/**
 * Requests that send an email (sign-up link, reset link, re-sent link), per recipient.
 * A rejected request (typo'd domain, address already registered) sends nothing,
 * so it does not use up that address's budget.
 */
export const emailActionLimiter = limiter({
  windowMs: HOUR,
  limit: 5,
  skipFailedRequests: true,
  keyGenerator: req => emailOf(req) || `ip:${ipKey(req)}`,
})

/**
 * /api/ai/* — requests per member per hour, cached answers included; only a flood guard.
 * What protects the Gemini quota shared by everyone is the smaller daily allowance of
 * real Gemini calls per member, in utils/geminiClient.ts.
 */
export const aiLimiter = limiter({ windowMs: HOUR, limit: 100, keyGenerator: userKey })

// Bound authentication work before protect, then isolate each member's query budget.
export const dashboardIpLimiter = limiter({ windowMs: MINUTE, limit: 1200, keyGenerator: ipKey })
export const dashboardUserLimiter = limiter({ windowMs: MINUTE, limit: 60, keyGenerator: userKey })

/** POST /api/posts — new posts per member per day. */
export const postCreateLimiter = limiter({ windowMs: 24 * HOUR, limit: 30, keyGenerator: userKey })

/** POST /api/meetings — meeting requests per member per hour. */
export const meetingRequestLimiter = limiter({ windowMs: HOUR, limit: 20, keyGenerator: userKey })

/** POST /api/notifications (admins) — notifications per admin per minute. */
export const notificationCreateLimiter = limiter({ windowMs: MINUTE, limit: 60, keyGenerator: userKey })

/**
 * PUT /api/auth/me/password and DELETE /api/auth/me — each one runs bcrypt, which shares a
 * small worker queue with every sign-in. Counted per member and whether or not the password
 * was right, so one account cannot keep the queue full and slow everyone's sign-in down.
 */
export const passwordConfirmLimiter = limiter({ windowMs: 15 * MINUTE, limit: 5, keyGenerator: userKey })

/**
 * POST /api/posts/:id/comments — a short burst limit stops a script, the hourly one stops
 * a slow flood. A person writing by hand stays far below both.
 */
export const commentLimiter = [
  limiter({ windowMs: MINUTE, limit: 5, keyGenerator: userKey }),
  limiter({ windowMs: HOUR, limit: 60, keyGenerator: userKey }),
]

/** POST /api/conversations/:id/messages — chat is quicker than comments, so the limits are higher. */
export const messageLimiter = [
  limiter({ windowMs: MINUTE, limit: 20, keyGenerator: userKey }),
  limiter({ windowMs: HOUR, limit: 300, keyGenerator: userKey }),
]
