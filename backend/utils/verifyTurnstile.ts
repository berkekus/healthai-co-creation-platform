export function validTurnstileSecret(secret: string | undefined): secret is string {
  return Boolean(secret?.trim() && !/^[123]x0+AA$/.test(secret.trim()))
}

export async function verifyTurnstile(token: string | undefined, ip?: string): Promise<boolean> {
  if (process.env.NODE_ENV !== 'production') return true
  const secret = process.env.TURNSTILE_SECRET_KEY?.trim()
  if (!validTurnstileSecret(secret) || typeof token !== 'string' || !token) return false

  try {
    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      signal: AbortSignal.timeout(8000),
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ secret, response: token, remoteip: ip }),
    })
    const data = await res.json() as { success: boolean }
    return data.success === true
  } catch {
    return false
  }
}
