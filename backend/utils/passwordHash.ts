import bcrypt from 'bcrypt'
import { makeError } from './AppError'

const SALT_ROUNDS = 10
const MAX_WAIT_MS = 30_000

// Native async bcrypt uses libuv workers. Keep spare capacity for other I/O.
export function createPasswordQueue(concurrency: number) {
  let running = 0
  const queue: Array<() => void> = []

  return async function run<T>(work: () => Promise<T>, maxWaitMs = MAX_WAIT_MS): Promise<T> {
    if (running < concurrency) {
      running++
    } else {
      await new Promise<void>((resolve, reject) => {
        const turn = () => { clearTimeout(timer); resolve() }
        const timer = setTimeout(() => {
          queue.splice(queue.indexOf(turn), 1)
          reject(makeError('The server is busy. Please try again in a moment.', 503))
        }, maxWaitMs)
        queue.push(turn)
      })
    }
    try {
      return await work()
    } finally {
      const next = queue.shift()
      if (next) next() // transfer the reserved worker slot directly to the next request
      else running--
    }
  }
}

const workers = process.env.BCRYPT_CONCURRENCY
const run = createPasswordQueue(workers === '4' && Number(process.env.UV_THREADPOOL_SIZE) >= 6 ? 4 : workers === '2' ? 2 : 1)

export function hashPassword(password: string): Promise<string> {
  return run(() => bcrypt.hash(password, SALT_ROUNDS))
}

export function verifyPassword(password: string, hash: string): Promise<boolean> {
  return run(() => bcrypt.compare(password, hash))
}
