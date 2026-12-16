import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import { screen, fireEvent, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import i18n from '../i18n'
import api from '../lib/api'
import PostDetailPage from '../pages/posts/PostDetailPage'
import { useAuthStore } from '../store/authStore'
import { useMeetingStore } from '../store/meetingStore'
import { usePostStore } from '../store/postStore'
import type { Post } from '../types/post.types'
import type { User } from '../types/auth.types'
import type { FeedbackOpportunity } from '../types/feedback.types'
import { renderWithQuery } from './renderWithQuery'

vi.mock('../lib/api', () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() } }))
vi.mock('../lib/socket', () => ({ connectSocket: vi.fn(), disconnectSocket: vi.fn(), getSocket: vi.fn() }))

const owner: User = {
  id: 'owner-1', name: 'Ana Costa', email: 'ana@ul.pt', role: 'healthcare_professional', institution: 'ULisboa',
  city: 'Lisbon', country: 'Portugal', expertiseTags: [], createdAt: '', isVerified: true, isSuspended: false, lastActive: '',
}
const visitor: User = { ...owner, id: 'visitor-1', name: 'Mert Aydın', email: 'mert@metu.edu.tr', role: 'engineer' }

const inAMonth = new Date(Date.now() + 30 * 86400000).toISOString()

function makePost(extra: Partial<Post> = {}): Post {
  return {
    id: 'post-1',
    title: 'Midwife-led postpartum monitoring',
    authorId: owner.id,
    authorName: owner.name,
    authorRole: 'healthcare_professional',
    domain: 'Midwifery',
    domains: ['Midwifery', 'Nursing'],
    expertiseRequired: 'Signal processing',
    description: 'We want to detect postpartum haemorrhage risk early from wearable data.',
    projectStage: 'concept_validation',
    collaborationType: 'research_partner',
    levelOfCommitment: 'medium',
    confidentiality: 'public_pitch',
    city: 'Lisbon',
    country: 'Portugal',
    expiryDate: inAMonth,
    status: 'active',
    createdAt: '2026-09-01T00:00:00.000Z',
    updatedAt: '2026-09-01T00:00:00.000Z',
    interestCount: 2,
    meetingCount: 0,
    ...extra,
  }
}

const markPartnerFound = vi.fn()
const reopen = vi.fn()
const publish = vi.fn()

// People the author met through the post, offered as the partner when closing it.
let partnerCandidates: { id: string; name: string }[] = []
// Partner Found posts the signed-in user can give feedback on.
let myFeedback: FeedbackOpportunity[] = []

function feedbackOpportunity(extra: Partial<FeedbackOpportunity> = {}): FeedbackOpportunity {
  return {
    postId: 'post-1',
    postTitle: 'Midwife-led postpartum monitoring',
    role: 'owner',
    counterpartName: 'Mert Aydın',
    counterpartOnPlatform: true,
    partnerFoundAt: '2026-10-01T00:00:00.000Z',
    feedback: null,
    ...extra,
  }
}

// The page loads its post from the server (GET /posts/:id); comments come from their own endpoint.
async function renderAs(user: User, post: Post, entry: string | { pathname: string; state: unknown } = '/posts/post-1') {
  useAuthStore.setState({ user, isAuthenticated: true })
  usePostStore.setState({ markPartnerFound, reopen, publish })
  useMeetingStore.setState({ meetings: [], fetchByUser: vi.fn() })
  vi.mocked(api.get).mockImplementation(async (url: string) => {
    if (url === `/posts/${post.id}`) return { data: { success: true, data: post } }
    if (url === `/posts/${post.id}/partner-candidates`) return { data: { success: true, data: partnerCandidates } }
    if (url === '/feedback/mine') return { data: { success: true, data: myFeedback } }
    return { data: { success: true, data: { comments: [], total: 0, page: 1, pages: 1 } } }
  })
  renderWithQuery(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route path="/posts/:id" element={<PostDetailPage />} />
      </Routes>
    </MemoryRouter>,
  )
  await screen.findAllByText(post.title)
}

describe('PostDetailPage', () => {
  beforeEach(() => {
    markPartnerFound.mockReset().mockResolvedValue(undefined)
    reopen.mockReset().mockResolvedValue(undefined)
    publish.mockReset().mockResolvedValue(undefined)
    vi.mocked(api.post).mockReset()
    partnerCandidates = []
    myFeedback = []
  })

  afterEach(async () => {
    await i18n.changeLanguage('en')
  })

  it('explains what Partner Found does and asks who the partner is before closing', async () => {
    partnerCandidates = [{ id: 'visitor-1', name: 'Mert Aydın' }]
    await renderAs(owner, makePost())

    fireEvent.click(screen.getByRole('button', { name: 'Mark partner found' }))
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByText(/will stop accepting meeting requests/i)).toBeInTheDocument()
    const confirm = within(dialog).getByRole('button', { name: /yes, mark partner found/i })
    expect(confirm).toBeDisabled()

    fireEvent.click(await within(dialog).findByRole('radio', { name: 'Mert Aydın' }))
    fireEvent.click(confirm)
    await waitFor(() => expect(markPartnerFound).toHaveBeenCalledWith('post-1', { partnerId: 'visitor-1' }))
  })

  it('lets the author name a partner from outside the platform', async () => {
    await renderAs(owner, makePost())

    fireEvent.click(screen.getByRole('button', { name: 'Mark partner found' }))
    const dialog = screen.getByRole('dialog')
    expect(await within(dialog).findByText(/no one has a confirmed meeting/i)).toBeInTheDocument()
    fireEvent.click(within(dialog).getByRole('radio', { name: /someone else/i }))
    fireEvent.change(within(dialog).getByLabelText('Their name (optional)'), { target: { value: '  Dr. Lee  ' } })
    fireEvent.click(within(dialog).getByRole('button', { name: /yes, mark partner found/i }))

    await waitFor(() => expect(markPartnerFound).toHaveBeenCalledWith('post-1', { external: true, partnerName: 'Dr. Lee' }))
  })

  it('offers the check-in to someone on the collaboration and sends their answers', async () => {
    myFeedback = [feedbackOpportunity()]
    vi.mocked(api.post).mockResolvedValue({ data: { success: true, data: {} } })
    vi.mocked(api.put).mockResolvedValue({ data: { success: true, data: {} } })
    await renderAs(owner, makePost({ status: 'partner_found' }))

    fireEvent.click(await screen.findByRole('button', { name: 'Give feedback' }))
    const dialog = screen.getByRole('dialog')
    expect(dialog).toHaveTextContent('Mert Aydın')
    const submit = within(dialog).getByRole('button', { name: 'Submit' })
    expect(submit).toBeDisabled()

    fireEvent.click(within(within(dialog).getByRole('radiogroup', { name: /first meeting/i })).getByRole('radio', { name: 'Yes' }))
    fireEvent.click(within(within(dialog).getByRole('radiogroup', { name: /collaboration form/i })).getByRole('radio', { name: 'Still discussing' }))
    fireEvent.click(within(dialog).getByRole('radio', { name: '4 stars out of 5' }))
    fireEvent.change(within(dialog).getByRole('textbox'), { target: { value: 'Clear goals from day one.' } })
    fireEvent.click(within(dialog).getByRole('checkbox'))
    fireEvent.click(submit)

    await waitFor(() => expect(api.put).toHaveBeenCalledWith('/feedback/posts/post-1', {
      meetingHappened: 'yes', collaborationFormed: 'discussing', rating: 4, comment: 'Clear goals from day one.', storyConsent: true,
    }))
    expect(await within(dialog).findByText('Thank you for your feedback.')).toBeInTheDocument()
  })

  it('records a skip so the reminder stops, and keeps the button', async () => {
    myFeedback = [feedbackOpportunity()]
    vi.mocked(api.post).mockResolvedValue({ data: { success: true, data: {} } })
    await renderAs(owner, makePost({ status: 'partner_found' }))

    fireEvent.click(await screen.findByRole('button', { name: 'Give feedback' }))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Skip' }))

    await waitFor(() => expect(api.post).toHaveBeenCalledWith('/feedback/posts/post-1/skip'))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(screen.getByRole('button', { name: 'Give feedback' })).toBeInTheDocument()
  })

  it('opens the check-in straight away from the reminder link', async () => {
    myFeedback = [feedbackOpportunity({ role: 'partner', counterpartName: 'Ana Costa' })]
    await renderAs(visitor, makePost({ status: 'partner_found' }), '/posts/post-1?feedback=1')
    expect(await screen.findByRole('dialog')).toHaveTextContent('Collaboration check-in')
  })

  it('keeps story consent off when the partner is outside the platform', async () => {
    myFeedback = [feedbackOpportunity({ counterpartName: null, counterpartOnPlatform: false })]
    await renderAs(owner, makePost({ status: 'partner_found' }))

    fireEvent.click(await screen.findByRole('button', { name: 'Give feedback' }))
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).queryByRole('checkbox')).not.toBeInTheDocument()
    expect(dialog).toHaveTextContent(/outside the platform stays private/i)
  })

  it('shows no check-in to people who were not on the collaboration', async () => {
    await renderAs(visitor, makePost({ status: 'partner_found' }))
    await waitFor(() => expect(api.get).toHaveBeenCalledWith('/feedback/mine', expect.anything()))
    expect(screen.queryByRole('button', { name: 'Give feedback' })).not.toBeInTheDocument()
  })

  it('lets the author reopen a post that was marked Partner Found', async () => {
    await renderAs(owner, makePost({ status: 'partner_found' }))

    fireEvent.click(screen.getByRole('button', { name: 'Reopen post' }))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Reopen post' }))

    await waitFor(() => expect(reopen).toHaveBeenCalledWith('post-1', undefined))
  })

  it('asks for a new expiry date before reopening a closed post that has expired', async () => {
    await renderAs(owner, makePost({ status: 'partner_found', expiryDate: '2026-01-01T00:00:00.000Z' }))

    fireEvent.click(screen.getByRole('button', { name: 'Reopen post' }))
    const dialog = screen.getByRole('dialog')
    const confirm = within(dialog).getByRole('button', { name: 'Reopen post' })
    expect(confirm).toBeDisabled()

    const targetYear = new Date().getFullYear() + 2
    fireEvent.click(within(dialog).getByLabelText('New expiry date'))
    fireEvent.change(within(dialog).getByLabelText('Year'), { target: { value: String(targetYear) } })
    fireEvent.change(within(dialog).getByLabelText('Month'), { target: { value: '4' } })
    fireEvent.click(within(dialog).getByRole('button', { name: new RegExp(`May 1, ${targetYear}|1 May ${targetYear}`, 'i') }))
    expect(confirm).toBeEnabled()
    fireEvent.click(confirm)

    await waitFor(() => expect(reopen).toHaveBeenCalledOnce())
    expect(reopen.mock.calls[0][1]).toBe(`${targetYear}-05-01`)
  })

  it('still takes meeting requests while a meeting is scheduled', async () => {
    await renderAs(visitor, makePost({ status: 'meeting_scheduled' }))
    expect(screen.getByRole('button', { name: 'Schedule a meeting' })).toBeInTheDocument()
  })

  it('points visitors of a closed post to the comments, where the author is notified', async () => {
    await renderAs(visitor, makePost({ status: 'partner_found' }))
    expect(screen.getByText(/the author is notified about comments/i)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /leave a note for the author/i })).toHaveAttribute('href', '#comments')
  })

  it('shows every domain the idea spans', async () => {
    await renderAs(visitor, makePost())
    expect(screen.getAllByText('Midwifery').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Nursing').length).toBeGreaterThan(0)
  })

  it('marks domain names as English so a Turkish page does not capitalise them as "MİDWİFERY"', async () => {
    await renderAs(visitor, makePost())
    for (const name of ['Midwifery', 'Nursing']) {
      for (const element of screen.getAllByText(name)) {
        expect(element.closest('[lang]')).toHaveAttribute('lang', 'en')
      }
    }
  })

  it('says the post was not found when the server answers 404, instead of offering a retry', async () => {
    useAuthStore.setState({ user: visitor, isAuthenticated: true })
    useMeetingStore.setState({ meetings: [], fetchByUser: vi.fn() })
    vi.mocked(api.get).mockRejectedValue(Object.assign(new Error('Post not found'), { status: 404 }))
    renderWithQuery(
      <MemoryRouter initialEntries={['/posts/gone']}>
        <Routes><Route path="/posts/:id" element={<PostDetailPage />} /></Routes>
      </MemoryRouter>,
    )
    expect(await screen.findByText(i18n.t('postDetail.notFoundTitle'))).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: i18n.t('postDetail.tryAgain') })).not.toBeInTheDocument()
  })

  it('offers a retry when loading fails for another reason', async () => {
    useAuthStore.setState({ user: visitor, isAuthenticated: true })
    useMeetingStore.setState({ meetings: [], fetchByUser: vi.fn() })
    vi.mocked(api.get).mockRejectedValue(Object.assign(new Error('Server error'), { status: 500 }))
    renderWithQuery(
      <MemoryRouter initialEntries={['/posts/post-1']}>
        <Routes><Route path="/posts/:id" element={<PostDetailPage />} /></Routes>
      </MemoryRouter>,
    )
    expect(await screen.findByRole('button', { name: i18n.t('postDetail.tryAgain') })).toBeInTheDocument()
  })

  it('speaks the interface language', async () => {
    await i18n.changeLanguage('tr')
    await renderAs(visitor, makePost())
    expect(screen.getByRole('button', { name: 'Toplantı planla' })).toBeInTheDocument()
  })

  it('confirms a post that was just published from the create page', async () => {
    await renderAs(owner, makePost(), { pathname: '/posts/post-1', state: { notice: 'published' } })

    expect(screen.getByRole('status')).toHaveTextContent('Your post is live.')
    fireEvent.click(within(screen.getByRole('status')).getByRole('button', { name: 'Close' }))
    expect(screen.queryByText(/Your post is live/)).not.toBeInTheDocument()
  })

  it('says why publishing a draft failed instead of doing nothing', async () => {
    publish.mockRejectedValue(new Error('Please fill in all required fields.'))
    await renderAs(owner, makePost({ status: 'draft' }))

    fireEvent.click(screen.getByRole('button', { name: 'Publish' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Please fill in all required fields.')
  })
})
