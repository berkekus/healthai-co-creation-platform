import { Router } from 'express'
import {
  listMine, submitFeedback, skipFeedback, adminListFeedback, setStoryStatus, listStories,
} from '../controllers/feedbackController'
import { protect, adminOnly } from '../middleware/authMiddleware'

const router = Router()

// Public: the anonymised stories shown on the Stories page.
router.get('/stories', listStories)

router.get('/mine', protect, listMine)
router.put('/posts/:postId', protect, submitFeedback)
router.post('/posts/:postId/skip', protect, skipFeedback)

router.get('/', protect, adminOnly, adminListFeedback)
router.patch('/:id/story', protect, adminOnly, setStoryStatus)

export default router
