import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import PageWrapper from '../components/layout/PageWrapper'
import { feedbackKeys, fetchStories } from '../lib/feedbackApi'
import { uiLocale } from '../utils/formatDate'
import type { CollaborationStory } from '../types/feedback.types'

/**
 * Collaboration stories: comments from the feedback check-in that both people agreed to
 * share and an admin approved. Anonymised: a quote, two field labels and a month.
 */
export default function StoriesPage() {
  const { t } = useTranslation()
  const stories = useQuery({ queryKey: feedbackKeys.stories, queryFn: ({ signal }) => fetchStories(signal) })

  return (
    <PageWrapper maxWidth={1280} className="min-w-0 font-body">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-headline text-3xl font-black text-hai-plum md:text-4xl">{t('stories.title')}</h1>
          <p className="mt-2 max-w-[640px] text-base font-semibold leading-7 text-ink-muted">{t('stories.intro')}</p>
        </div>
        <p className="text-sm font-semibold text-ink-muted">{t('stories.consentNote')}</p>
      </div>

      <div className="mt-8">
        {stories.isPending ? (
          <p className="text-sm font-semibold text-ink-muted">{t('common.loading')}</p>
        ) : stories.isError ? (
          <p role="alert" className="text-sm font-semibold text-red-600">{t('stories.loadFailed')}</p>
        ) : stories.data.length === 0 ? (
          <div className="rounded-[22px] border border-line bg-white px-7 py-10 text-center">
            <p className="text-base font-black text-hai-plum">{t('stories.emptyTitle')}</p>
            <p className="mt-2 text-sm font-semibold text-ink-muted">{t('stories.emptyBody')}</p>
          </div>
        ) : (
          <ul className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-4">
            {stories.data.map(story => <StoryCard key={story.id} story={story} />)}
          </ul>
        )}
      </div>
    </PageWrapper>
  )
}

function StoryCard({ story }: { story: CollaborationStory }) {
  const month = new Date(story.date).toLocaleDateString(uiLocale(), { month: 'short', year: 'numeric' })
  return (
    <li className="flex flex-col justify-between gap-6 rounded-[18px] border-l-4 border-[#E8A33D] bg-white px-6 py-6 shadow-[0_24px_60px_-48px_rgba(45,24,56,0.6)]">
      <blockquote className="text-[15px] italic leading-8 text-hai-plum">
        <span aria-hidden="true" className="mr-1 font-headline text-2xl not-italic text-[#E8A33D]">“</span>
        {story.quote}
        <span aria-hidden="true" className="ml-1 font-headline text-2xl not-italic text-[#E8A33D]">”</span>
      </blockquote>
      <div className="flex items-end justify-between gap-3">
        {/* Domain and field names are English data, so they keep their own language. */}
        <p lang="en" className="text-xs font-black text-hai-teal-dark">{story.tags.join(' · ')}</p>
        <p className="shrink-0 text-xs font-semibold text-ink-muted">{month}</p>
      </div>
    </li>
  )
}
