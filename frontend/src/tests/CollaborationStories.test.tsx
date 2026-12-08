import { beforeEach, describe, it, expect, vi } from 'vitest'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import '../i18n'
import api from '../lib/api'
import StoriesPage from '../pages/StoriesPage'
import AdminFeedbackView from '../components/admin/AdminFeedbackView'
import type { AdminFeedback, CollaborationStory } from '../types/feedback.types'
import { renderWithQuery } from './renderWithQuery'

vi.mock('../lib/api', () => ({ default: { get: vi.fn(), post: vi.fn(), patch: vi.fn() } }))
vi.mock('../lib/socket', () => ({ connectSocket: vi.fn(), disconnectSocket: vi.fn(), getSocket: vi.fn() }))

function answer(extra: Partial<AdminFeedback> = {}): AdminFeedback {
  return {
    id: 'fb-1',
    postId: 'post-1',
    postTitle: 'ECG arrhythmia detection',
    respondentName: 'Narin Demir',
    respondentUserRole: 'healthcare_professional',
    respondentRole: 'owner',
    counterpartName: 'Mert Aydın',
    meetingHappened: 'yes',
    collaborationFormed: 'yes',
    rating: 5,
    comment: 'We had a working prototype within a month.',
    storyConsent: true,
    counterpartConsent: true,
    storyStatus: 'pending',
    canPublish: true,
    submittedAt: '2026-11-02T10:00:00.000Z',
    ...extra,
  }
}

describe('Stories page', () => {
  beforeEach(() => { vi.mocked(api.get).mockReset() })

  it('shows each story as a quote with its fields, without names', async () => {
    const stories: CollaborationStory[] = [
      { id: 's-1', quote: 'We had a working prototype within a month.', tags: ['Cardiology', 'Image processing'], date: '2026-11-02T10:00:00.000Z' },
    ]
    vi.mocked(api.get).mockResolvedValue({ data: { success: true, data: stories } })
    renderWithQuery(<MemoryRouter><StoriesPage /></MemoryRouter>)

    expect(await screen.findByText('We had a working prototype within a month.')).toBeInTheDocument()
    expect(screen.getByText('Cardiology · Image processing')).toHaveAttribute('lang', 'en')
    expect(screen.getByText(/published only with both parties’ consent/i)).toBeInTheDocument()
    expect(api.get).toHaveBeenCalledWith('/feedback/stories', expect.anything())
  })

  it('says so when there are no stories yet', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: { success: true, data: [] } })
    renderWithQuery(<MemoryRouter><StoriesPage /></MemoryRouter>)
    expect(await screen.findByText('No stories yet')).toBeInTheDocument()
  })
})

describe('admin feedback list', () => {
  beforeEach(() => {
    vi.mocked(api.get).mockReset()
    vi.mocked(api.patch).mockReset().mockResolvedValue({ data: { success: true } })
  })

  const show = (rows: AdminFeedback[]) => {
    vi.mocked(api.get).mockResolvedValue({ data: { success: true, data: { feedback: rows, total: rows.length, page: 1, limit: 20, pages: 1 } } })
    renderWithQuery(<MemoryRouter><AdminFeedbackView /></MemoryRouter>)
  }

  it('publishes a story both people agreed to', async () => {
    show([answer()])
    const row = (await screen.findByText('ECG arrhythmia detection')).closest('li') as HTMLElement
    expect(row).toHaveTextContent('Both people agreed to a story.')
    fireEvent.click(within(row).getByRole('button', { name: /publish/i }))
    await waitFor(() => expect(api.patch).toHaveBeenCalledWith('/feedback/fb-1/story', { storyStatus: 'approved' }))
  })

  it('offers no publishing while the other person has not agreed', async () => {
    show([answer({ counterpartConsent: false, canPublish: false })])
    const row = (await screen.findByText('ECG arrhythmia detection')).closest('li') as HTMLElement
    expect(row).toHaveTextContent('The other person has not agreed yet.')
    expect(within(row).queryByRole('button')).not.toBeInTheDocument()
  })

  it('lets the admin take a published story down', async () => {
    show([answer({ storyStatus: 'approved' })])
    const row = (await screen.findByText('ECG arrhythmia detection')).closest('li') as HTMLElement
    expect(within(row).queryByRole('button', { name: /^publish/i })).not.toBeInTheDocument()
    fireEvent.click(within(row).getByRole('button', { name: /unpublish/i }))
    await waitFor(() => expect(api.patch).toHaveBeenCalledWith('/feedback/fb-1/story', { storyStatus: 'rejected' }))
  })
})
