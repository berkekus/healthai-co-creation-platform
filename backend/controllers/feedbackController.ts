import { AuthenticatedRequest } from '../middleware/authMiddleware'
import * as feedbackService from '../services/feedbackService'
import { asyncHandler } from '../utils/asyncHandler'

export const listMine = asyncHandler<AuthenticatedRequest>(async (req, res) => {
  res.json({ success: true, data: await feedbackService.listMine(req.userId) })
})

export const submitFeedback = asyncHandler<AuthenticatedRequest>(async (req, res) => {
  const { meetingHappened, collaborationFormed, rating, comment, storyConsent } = req.body ?? {}
  const data = await feedbackService.submit(req.params.postId, req.userId, {
    meetingHappened, collaborationFormed, rating, comment, storyConsent,
  })
  res.json({ success: true, data })
})

export const skipFeedback = asyncHandler<AuthenticatedRequest>(async (req, res) => {
  res.json({ success: true, data: await feedbackService.skip(req.params.postId, req.userId) })
})

export const adminListFeedback = asyncHandler<AuthenticatedRequest>(async (req, res) => {
  const text = (value: unknown) => (typeof value === 'string' ? value : '')
  const page = Math.max(1, parseInt(text(req.query.page)) || 1)
  const limit = Math.min(100, Math.max(1, parseInt(text(req.query.limit)) || 20))
  res.json({ success: true, data: await feedbackService.adminList(page, limit) })
})

export const setStoryStatus = asyncHandler<AuthenticatedRequest>(async (req, res) => {
  res.json({ success: true, data: await feedbackService.setStoryStatus(req.params.id, req.body?.storyStatus) })
})

export const listStories = asyncHandler(async (_req, res) => {
  res.json({ success: true, data: await feedbackService.publicStories() })
})
