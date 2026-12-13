import { Router } from 'express'
import {
  createPost, dashboardPosts, getPost, listPosts, updatePost,
  publishPost, markPartnerFound, reopenPost, deletePost, expressInterest, getPartnerCandidates,
} from '../controllers/postController'
import { protect } from '../middleware/authMiddleware'
import { dashboardIpLimiter, dashboardUserLimiter, postCreateLimiter } from '../middleware/rateLimiter'

const router = Router()

router.get('/', protect, listPosts)
router.post('/', protect, postCreateLimiter, createPost)
router.get('/dashboard', dashboardIpLimiter, protect, dashboardUserLimiter, dashboardPosts)
router.get('/:id', protect, getPost)
router.put('/:id', protect, updatePost)
router.post('/:id/publish', protect, publishPost)
router.get('/:id/partner-candidates', protect, getPartnerCandidates)
router.post('/:id/partner-found', protect, markPartnerFound)
router.post('/:id/reopen', protect, reopenPost)
router.post('/:id/interest', protect, expressInterest)
router.delete('/:id', protect, deletePost)

export default router
