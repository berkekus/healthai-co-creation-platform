import { AuthenticatedRequest } from '../middleware/authMiddleware'
import { asyncHandler } from '../utils/asyncHandler'
import * as aiMatchService from '../services/aiMatchService'
import * as aiProfileScoreService from '../services/aiProfileScoreService'
import * as aiMeetingSummaryService from '../services/aiMeetingSummaryService'
import { makeError } from '../utils/AppError'
import { fetchGeminiContent, extractGeminiText, RATE_LIMITED_MESSAGE, type GeminiResponse } from '../utils/geminiClient'
import { cacheKey, createAiCache, HOUR } from '../utils/aiCache'

// Many people read the same post, so one translation serves all of them.
const translationCache = createAiCache<string>(24 * HOUR, 3000)

export const rankPostMatches = asyncHandler<AuthenticatedRequest>(async (req, res) => {
  const posts = Array.isArray(req.body.posts) ? req.body.posts : []
  const matches = await aiMatchService.rankPostsForUser(req.userId, posts)
  res.json({ success: true, data: { matches } })
})

/** Interface languages a reader can ask for; anything else falls back to English. */
const TRANSLATION_LANGUAGES = new Map([
  ['en', 'English'],
  ['tr', 'Turkish'],
  ['pt', 'Portuguese'],
  ['es', 'Spanish'],
  ['nl', 'Dutch'],
])

export const translateText = asyncHandler<AuthenticatedRequest>(async (req, res) => {
  const apiKey = process.env.GEMINI_API_KEY
  if (!apiKey) throw makeError('Gemini API key is not configured', 503)

  const { text, targetLang } = req.body
  if (!text || typeof text !== 'string' || text.trim().length === 0) {
    res.status(400).json({ success: false, message: 'text is required' })
    return
  }
  const lang = TRANSLATION_LANGUAGES.get(targetLang) ?? 'English'
  const GEMINI_MODEL = process.env.GEMINI_MODEL ?? 'gemini-flash-latest'
  const source = text.slice(0, 2000)

  const key = cacheKey(lang, source)
  const cached = translationCache.get(key)
  if (cached !== undefined) {
    res.json({ success: true, data: { translated: cached } })
    return
  }

  const prompt = `Translate the following text to ${lang}. Return ONLY the translated text, no explanations, no quotes:\n\n${source}`
  const response = await fetchGeminiContent(GEMINI_MODEL, apiKey, prompt, 0.1, req.userId)
  if (response.status === 429) throw makeError(RATE_LIMITED_MESSAGE, 429)
  if (!response.ok) throw makeError(`Gemini ${response.status}`, 502)

  const payload = await response.json() as GeminiResponse
  const translated = extractGeminiText(payload).trim()
  if (translated) translationCache.set(key, translated)
  res.json({ success: true, data: { translated } })
})

export const improvePost = asyncHandler<AuthenticatedRequest>(async (req, res) => {
  const apiKey = process.env.GEMINI_API_KEY
  if (!apiKey) throw makeError('Gemini API key is not configured', 503)

  const { title, description, domain, expertiseRequired } = req.body
  if (!title && !description) {
    res.status(400).json({ success: false, message: 'At least title or description is required' })
    return
  }

  const GEMINI_MODEL = process.env.GEMINI_MODEL ?? 'gemini-flash-latest'
  const prompt = `You are helping a user improve a healthcare-AI collaboration post.
Return ONLY valid JSON (no markdown, no prose) in this exact shape:
{
  "improvedTitle": "string (max 80 chars, compelling, specific)",
  "improvedDescription": "string (max 500 chars, clear, professional)",
  "suggestedExpertise": ["tag1","tag2","tag3"],
  "tip": "string (1 sentence actionable advice, max 100 chars)"
}

Current post:
- Title: ${title || '(empty)'}
- Domain: ${domain || '(empty)'}
- Expertise required: ${expertiseRequired || '(empty)'}
- Description: ${description || '(empty)'}

Rules:
- Keep the author's intent; improve clarity, specificity, and appeal.
- suggestedExpertise should be 2-4 concise technical/clinical tags relevant to the domain.
- If a field is already good, return it unchanged.
- Do NOT include patient data or IP.`

  const response = await fetchGeminiContent(GEMINI_MODEL, apiKey, prompt, 0.3, req.userId)

  if (response.status === 429) throw makeError(RATE_LIMITED_MESSAGE, 429)
  if (!response.ok) {
    const errBody = await response.text().catch(() => '')
    throw makeError(`Gemini ${response.status}: ${errBody.slice(0, 200)}`, 502)
  }

  const payload = await response.json() as GeminiResponse
  const text = extractGeminiText(payload)
  const jsonMatch = text.match(/\{[\s\S]*\}/)
  if (!jsonMatch) throw makeError('Gemini returned an unexpected format', 502)

  let parsed: Record<string, unknown>
  try {
    parsed = JSON.parse(jsonMatch[0]) as Record<string, unknown>
  } catch {
    throw makeError('Gemini returned an unexpected format', 502)
  }
  const cleanText = (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim() : undefined)
  const result = {
    improvedTitle: cleanText(parsed.improvedTitle),
    improvedDescription: cleanText(parsed.improvedDescription),
    suggestedExpertise: Array.isArray(parsed.suggestedExpertise)
      ? parsed.suggestedExpertise.filter((tag): tag is string => typeof tag === 'string' && tag.trim() !== '')
      : undefined,
    tip: cleanText(parsed.tip),
  }

  res.json({ success: true, data: result })
})

export const getProfileScore = asyncHandler<AuthenticatedRequest>(async (req, res) => {
  const result = await aiProfileScoreService.getProfileScore(req.userId, req.query.lang)
  res.json({ success: true, data: result })
})

export const getMeetingSummary = asyncHandler<AuthenticatedRequest>(async (req, res) => {
  const result = await aiMeetingSummaryService.generateMeetingSummary(req.params.meetingId, req.userId)
  res.json({ success: true, data: result })
})
