const localOrigins = ['http://localhost:5173', 'http://127.0.0.1:5173', 'http://localhost:4173', 'http://127.0.0.1:4173']
const preview = /^https:\/\/healthai-co-creation-platform(-[a-z0-9]+)?(-[a-z0-9]+-[a-z0-9]+-projects)?\.vercel\.app$/

export function allowedOrigin(origin: string | undefined): boolean {
  if (!origin) return true
  const configured = [process.env.CLIENT_ORIGIN, ...(process.env.CLIENT_ORIGIN_EXTRA ?? '').split(',')]
  if (configured.some(value => value?.trim() === origin)) return true
  return process.env.NODE_ENV !== 'production' && (localOrigins.includes(origin) || preview.test(origin))
}
