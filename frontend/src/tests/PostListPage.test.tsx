import { beforeEach, describe, it, expect, vi } from 'vitest'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import i18n from '../i18n'
import api from '../lib/api'
import PostListPage from '../pages/posts/PostListPage'
import { useAuthStore } from '../store/authStore'
import { renderWithQuery } from './renderWithQuery'

vi.mock('../lib/api', () => ({ default: { get: vi.fn(), post: vi.fn(), delete: vi.fn() } }))
vi.mock('../lib/gemini', () => ({
  useSmartSuggestions: () => ({ suggestions: new Map(), isLoading: false, error: null, load: vi.fn(), reset: vi.fn() }),
}))

const ana = {
  id: 'ana', name: 'Ana Costa', email: 'ana.costa@ulisboa.pt', role: 'healthcare_professional' as const,
  institution: 'Universidade de Lisboa', city: 'Lisbon', country: 'Portugal', expertiseTags: [],
  createdAt: '', isVerified: true, isSuspended: false, lastActive: '',
}

const post = (id: string, title: string) => ({
  _id: id, title, authorId: 'x', authorName: 'Someone', authorRole: 'engineer', domain: 'Cardiology', domains: ['Cardiology'],
  expertiseRequired: 'Signal processing', description: `${title} description`, projectStage: 'prototype',
  collaborationType: 'research_partner', confidentiality: 'public_pitch', city: 'Lisbon', country: 'Portugal',
  expiryDate: '2030-01-01T00:00:00.000Z', status: 'active', createdAt: '2026-09-01T10:00:00.000Z',
  updatedAt: '2026-09-01T10:00:00.000Z', interestCount: 0, meetingCount: 0,
})

let listResponse = { posts: [post('p1', 'Prototype A')], total: 137, page: 1, limit: 5, pages: 28 }

function CurrentSearch() {
  return <p data-testid="search">{useLocation().search}</p>
}

const renderAt = (url: string) => renderWithQuery(
  <MemoryRouter initialEntries={[url]}>
    <Routes><Route path="/posts" element={<><PostListPage /><CurrentSearch /></>} /></Routes>
  </MemoryRouter>,
)

const listRequests = () => vi.mocked(api.get).mock.calls.map(c => c[0] as string).filter(u => u.startsWith('/posts?'))
const lastListRequest = () => listRequests().slice(-1)[0] ?? ''

// The same words appear in the filter sidebar; these look only at the list itself.
const inList = (text: string) => screen.getAllByText(text).find(el => !el.closest('aside')) as HTMLElement

describe('PostListPage (server-side list)', () => {
  beforeEach(() => {
    localStorage.clear()
    listResponse = { posts: [post('p1', 'Prototype A')], total: 137, page: 1, limit: 5, pages: 28 }
    vi.mocked(api.get).mockReset()
    vi.mocked(api.get).mockImplementation(async (url: string) =>
      url.startsWith('/posts?') ? { data: { success: true, data: listResponse } } : { data: { success: true, data: [] } })
    useAuthStore.setState({ user: ana, isAuthenticated: true })
  })

  it('restores filters from the URL into the server request, so coming back from a post keeps them', async () => {
    renderAt('/posts?stage=prototype&by=clinician&page=3')
    await screen.findByText('Prototype A')
    expect(lastListRequest()).toContain('projectStage=prototype')
    expect(lastListRequest()).toContain('authorRole=healthcare_professional')
    expect(lastListRequest()).toContain('page=3')
  })

  it('opens on every status, with Open one choice away', async () => {
    renderAt('/posts')
    await screen.findByText('Prototype A')
    expect(lastListRequest()).not.toContain('status=')

    fireEvent.click(within(screen.getByRole('complementary')).getByRole('button', { name: 'Open' }))
    await waitFor(() => expect(lastListRequest()).toContain('status=open'))
  })

  it('still honours old links that asked for every status', async () => {
    renderAt('/posts?status=all')
    await screen.findByText('Prototype A')
    expect(lastListRequest()).not.toContain('status=')
  })

  it('lists my posts when Posted by is Myself, and keeps old ?mine=true links working', async () => {
    renderAt('/posts?by=me')
    await screen.findByText('Prototype A')
    expect(lastListRequest()).toContain('mine=true')

    renderAt('/posts?mine=true&status=draft')
    await waitFor(() => expect(lastListRequest()).toMatch(/mine=true.*status=draft|status=draft.*mine=true/))
  })

  it('puts Posted by first, Myself first within it', async () => {
    renderAt('/posts')
    await screen.findByText('Prototype A')
    const sidebar = within(screen.getByRole('complementary'))
    const postedBy = sidebar.getByText(i18n.t('posts.postedBy'))
    const domain = sidebar.getByText(i18n.t('posts.domain'))
    expect(postedBy.compareDocumentPosition(domain) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    const choices = ['Myself', 'Anyone', 'Engineer', 'Clinician'].map(name => sidebar.getByRole('button', { name }))
    choices.slice(1).forEach((el, i) =>
      expect(choices[i].compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy())
  })

  it('writes by=me and drops the legacy mine flag when the Posted by choice changes', async () => {
    renderAt('/posts?mine=true')
    await screen.findByText('Prototype A')
    fireEvent.click(screen.getByRole('button', { name: 'Anyone' }))
    await waitFor(() => expect(screen.getByTestId('search').textContent).not.toContain('mine='))
    fireEvent.click(screen.getByRole('button', { name: 'Myself' }))
    await waitFor(() => expect(screen.getByTestId('search').textContent).toContain('by=me'))
  })

  it('does not offer to save a search of my own posts', async () => {
    renderAt('/posts?by=me')
    await screen.findByText('Prototype A')
    expect(screen.queryByRole('button', { name: i18n.t('posts.saveSearch') })).not.toBeInTheDocument()
  })

  it('has no separate "View full directory" switch', async () => {
    renderAt('/posts?mine=true')
    await screen.findByText('Prototype A')
    expect(screen.queryByText(/View full directory/)).not.toBeInTheDocument()
  })

  it('lists every status of your own posts, drafts included, unless one is chosen', async () => {
    renderAt('/posts?mine=true')
    await screen.findByText('Prototype A')
    expect(lastListRequest()).toContain('mine=true')
    expect(lastListRequest()).not.toContain('status=')
  })

  it('shows the total the server counted, not the length of what was downloaded', async () => {
    renderAt('/posts')
    await screen.findByText('Prototype A')
    expect(screen.getAllByText(/137/).length).toBeGreaterThan(0)
  })

  it('writes a changed filter to the URL, drops the page number and asks the server again', async () => {
    renderAt('/posts?page=2')
    await screen.findByText('Prototype A')

    fireEvent.click(screen.getByRole('button', { name: 'Clinician' }))

    expect(screen.getByRole('button', { name: 'Clinician' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Anyone' })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByTestId('search')).toHaveTextContent('?by=clinician')
    await waitFor(() => expect(lastListRequest()).toContain('authorRole=healthcare_professional'))
    expect(lastListRequest()).not.toContain('page=2')
  })

  it('sends one search request after the user stops typing', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      renderAt('/posts')
      await screen.findByText('Prototype A')
      const before = listRequests().length
      const box = screen.getByRole('searchbox')
      fireEvent.change(box, { target: { value: 'e' } })
      fireEvent.change(box, { target: { value: 'ec' } })
      fireEvent.change(box, { target: { value: 'ecg' } })
      await vi.advanceTimersByTimeAsync(350)
      await waitFor(() => expect(listRequests().length).toBe(before + 1))
      expect(lastListRequest()).toContain('search=ecg')
    } finally {
      vi.useRealTimers()
    }
  })

  it('moves to the last real page when the URL points past the end', async () => {
    listResponse = { posts: [], total: 6, page: 9, limit: 5, pages: 2 }
    renderAt('/posts?page=9')
    await waitFor(() => expect(screen.getByTestId('search')).toHaveTextContent('page=2'))
  })

  it('shows the status as its own badge, so expired and closed posts stand out', async () => {
    listResponse = { posts: [{ ...post('p1', 'Closed project'), status: 'partner_found' }, { ...post('p2', 'Old project'), status: 'expired' }], total: 2, page: 1, limit: 5, pages: 1 }
    renderAt('/posts?status=all')
    await screen.findByText('Closed project')

    expect(inList('Partner Found').className).toContain('bg-hai-plum')
    expect(inList('Expired').className).toContain('bg-tone-amber-soft')
  })

  it('styles every domain alike, whatever its name', async () => {
    listResponse = { posts: [{ ...post('p1', 'Two domains'), domains: ['Cardiology', 'Midwifery'] }], total: 1, page: 1, limit: 5, pages: 1 }
    renderAt('/posts')
    await screen.findByText('Two domains')

    expect(inList('Cardiology').className).toBe(inList('Midwifery').className)
  })

  it('shows a load error with retry instead of an empty state when the server fails', async () => {
    vi.mocked(api.get).mockImplementation(async (url: string) => {
      if (url.startsWith('/posts?')) throw new Error('Server down')
      return { data: { success: true, data: [] } }
    })
    renderAt('/posts')

    expect(await screen.findByRole('alert')).toHaveTextContent(/could not be loaded/i)
    expect(screen.getByRole('button', { name: /try again/i })).toBeInTheDocument()
    expect(screen.queryByText(i18n.t('posts.emptyState.opportunitiesTitle'))).not.toBeInTheDocument()
  })
})
