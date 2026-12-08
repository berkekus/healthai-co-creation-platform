import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { MessageSquareHeart } from 'lucide-react'
import { useMyFeedback } from '../../lib/feedbackApi'
import FeedbackModal from './FeedbackModal'

interface Props {
  postId: string
  /** Opens the form straight away, e.g. when the reminder notification links here. */
  autoOpen?: boolean
  size?: 'sm' | 'md'
}

/**
 * "Give feedback" for the two people on a collaboration marked Partner Found. Renders nothing
 * for anyone else. Stays available after a skip, and turns into "Edit feedback" once answered.
 */
export default function GiveFeedbackButton({ postId, autoOpen = false, size = 'sm' }: Props) {
  const { t } = useTranslation()
  const { byPost } = useMyFeedback()
  const opportunity = byPost.get(postId)
  const [open, setOpen] = useState(false)
  const hasOpportunity = Boolean(opportunity)

  useEffect(() => {
    if (autoOpen && hasOpportunity) setOpen(true)
  }, [autoOpen, hasOpportunity])

  if (!opportunity) return null
  const answered = opportunity.feedback?.status === 'submitted'

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`inline-flex items-center gap-2 rounded-full font-black transition ${
          answered
            ? 'border border-line-strong bg-white text-hai-plum hover:border-hai-teal'
            : 'bg-hai-plum text-white hover:bg-black'
        } ${size === 'md' ? 'h-[46px] px-7 text-sm' : 'h-9 px-4 text-xs'}`}
      >
        <MessageSquareHeart size={size === 'md' ? 16 : 14} aria-hidden="true" />
        {answered ? t('feedback.edit') : t('feedback.give')}
      </button>
      {open && <FeedbackModal opportunity={opportunity} onClose={() => setOpen(false)} />}
    </>
  )
}
