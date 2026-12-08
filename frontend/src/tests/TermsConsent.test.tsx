import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import '../i18n'
import api from '../lib/api'
import AppLayout from '../components/layout/AppLayout'
import LandingShell from '../components/layout/LandingShell'
import { useAuthStore } from '../store/authStore'
import type { User } from '../types/auth.types'

vi.mock('../lib/api', () => ({ default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() } }))
vi.mock('../lib/socket', () => ({ connectSocket: vi.fn(), disconnectSocket: vi.fn(), getSocket: vi.fn() }))

const member: User = {
  id: 'ana', name: 'Ana Costa', email: 'ana@ulisboa.pt', role: 'healthcare_professional', institution: 'ULisboa',
  city: 'Lisbon', country: 'Portugal', expertiseTags: [], createdAt: '', isVerified: true, isSuspended: false, lastActive: '',
}

const signIn = (extra: Partial<User>) =>
  useAuthStore.setState({ user: { ...member, ...extra }, isAuthenticated: true, isHydrating: false })

const renderApp = (path = '/dashboard') => render(
  <MemoryRouter initialEntries={[path]}>
    <Routes>
      <Route element={<AppLayout />}>
        <Route path="/dashboard" element={<p>Dashboard page</p>} />
        <Route path="/terms" element={<p>Terms page</p>} />
        <Route path="/privacy" element={<p>Privacy page</p>} />
        <Route path="/login" element={<p>Sign-in page</p>} />
      </Route>
    </Routes>
  </MemoryRouter>,
)

const TITLE = 'Please review our Terms of Use and Privacy Policy'
const popup = () => screen.queryByRole('dialog', { name: TITLE })
const cookieBanner = () => screen.queryByRole('dialog', { name: 'Cookie consent' })
const acceptButton = () => screen.getByRole('button', { name: 'Accept and continue' })
const tickBoth = async () => {
  await userEvent.click(screen.getByRole('checkbox', { name: 'I accept the HealthAI Terms of Use.' }))
  await userEvent.click(screen.getByRole('checkbox', { name: 'I have read the HealthAI Privacy Policy.' }))
}

describe('first sign-in: accepting the Terms of Use', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(api.get).mockResolvedValue({ data: { data: [] } })
    vi.mocked(api.post).mockImplementation(async url =>
      url === '/auth/me/terms' ? { data: { data: { ...member, termsAccepted: true } } } : { data: {} })
  })

  afterEach(() => {
    localStorage.clear()
    useAuthStore.setState({ user: null, isAuthenticated: false })
  })

  it('shows the instructor’s text to a user who has not accepted yet', () => {
    signIn({ termsAccepted: false })
    renderApp()

    const dialog = popup()!
    expect(dialog).toHaveAttribute('aria-modal', 'true')
    for (const text of [
      'Before you continue',
      'We have published the HealthAI Terms of Use and Privacy Policy, version 1.0, effective 7 December 2026. You need to accept the terms to keep using the platform.',
      'HealthAI supports first contact only. Work after the first meeting happens outside the platform.',
      'Do not write patient information or confidential technical details in your posts or messages.',
      'Çankaya University runs the platform and stores your data in Türkiye, under the GDPR and KVKK.',
      'You can see, correct, export or delete your data at any time.',
      'We record your acceptance with the date and the document version. If you decline, you can still close your account from the sign-in page.',
    ]) expect(within(dialog).getByText(text)).toBeInTheDocument()
  })

  it('accepts only after both boxes are ticked', async () => {
    signIn({ termsAccepted: false })
    renderApp()
    expect(acceptButton()).toBeDisabled()

    await userEvent.click(screen.getByRole('checkbox', { name: 'I accept the HealthAI Terms of Use.' }))
    expect(acceptButton()).toBeDisabled()

    await userEvent.click(screen.getByRole('checkbox', { name: 'I have read the HealthAI Privacy Policy.' }))
    expect(acceptButton()).toBeEnabled()
  })

  it('records the accepted version and gets out of the way', async () => {
    signIn({ termsAccepted: false })
    renderApp()
    await tickBoth()

    await userEvent.click(acceptButton())

    expect(api.post).toHaveBeenCalledWith('/auth/me/terms', { version: '1.0' })
    expect(popup()).not.toBeInTheDocument()
    expect(screen.getByText('Dashboard page')).toBeInTheDocument()
  })

  it('stays, with the reason, when the acceptance could not be saved', async () => {
    vi.mocked(api.post).mockRejectedValue(new Error('The server could not be reached.'))
    signIn({ termsAccepted: false })
    renderApp()
    await tickBoth()

    await userEvent.click(acceptButton())

    expect(within(popup()!).getByRole('alert')).toHaveTextContent('The server could not be reached.')
    expect(acceptButton()).toBeEnabled()
  })

  it('signs the user out on decline', async () => {
    localStorage.setItem('token', 'session-token')
    signIn({ termsAccepted: false })
    renderApp()

    await userEvent.click(screen.getByRole('button', { name: 'Decline and sign out' }))

    expect(useAuthStore.getState().isAuthenticated).toBe(false)
    expect(localStorage.getItem('token')).toBeNull()
    expect(screen.getByText('Sign-in page')).toBeInTheDocument()
    expect(popup()).not.toBeInTheDocument()
  })

  it('opens both documents in a new tab', () => {
    signIn({ termsAccepted: false })
    renderApp()

    const terms = screen.getByRole('link', { name: /^Read the Terms of Use/ })
    const privacy = screen.getByRole('link', { name: /^Read the Privacy Policy/ })

    expect(terms).toHaveAttribute('href', '/terms')
    expect(terms).toHaveAttribute('target', '_blank')
    expect(privacy).toHaveAttribute('href', '/privacy')
    expect(privacy).toHaveAttribute('target', '_blank')
  })

  it.each(['/terms', '/privacy'])('does not cover %s, so the document can be read', path => {
    signIn({ termsAccepted: false })
    renderApp(path)

    expect(popup()).not.toBeInTheDocument()
  })

  it('does not ask a user who has accepted', () => {
    signIn({ termsAccepted: true })
    renderApp()

    expect(popup()).not.toBeInTheDocument()
  })

  it('does not ask when the server says nothing about it, so an older server locks nobody out', () => {
    signIn({})
    renderApp()

    expect(popup()).not.toBeInTheDocument()
  })

  it('holds the cookie banner back until the terms are settled', async () => {
    signIn({ termsAccepted: false })
    renderApp()
    expect(cookieBanner()).not.toBeInTheDocument()

    await tickBoth()
    await userEvent.click(acceptButton())

    expect(cookieBanner()).toBeInTheDocument()
  })

  it('asks on the landing page too', () => {
    signIn({ termsAccepted: false })
    render(
      <MemoryRouter>
        <Routes>
          <Route element={<LandingShell />}>
            <Route path="/" element={<p>Landing page</p>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    )

    expect(popup()).toBeInTheDocument()
  })
})
