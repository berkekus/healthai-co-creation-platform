import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen, within, fireEvent } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import LandingPage from '../pages/LandingPage'
import GuestRoute from '../router/GuestRoute'
import { useAuthStore } from '../store/authStore'
import { ROUTES } from '../constants/routes'
import i18n from '../i18n'

vi.mock('../lib/api', () => ({ default: { get: vi.fn(), post: vi.fn() } }))
vi.mock('../lib/socket', () => ({ connectSocket: vi.fn(), disconnectSocket: vi.fn() }))

beforeEach(async () => {
  await i18n.changeLanguage('en')
  useAuthStore.setState({ user: null, isAuthenticated: false, isHydrating: false })
})
afterEach(() => useAuthStore.setState({ user: null, isAuthenticated: false, isHydrating: false }))

function signIn() {
  useAuthStore.setState({ isAuthenticated: true, user: { id: 'member', name: 'Member' } as NonNullable<ReturnType<typeof useAuthStore.getState>['user']> })
}

describe('landing authentication navigation', () => {
  it('gives members the app navbar on the landing page, with no registration offers', () => {
    signIn()
    render(<MemoryRouter><LandingPage /></MemoryRouter>)
    const nav = within(screen.getByRole('navigation'))
    expect(nav.getByRole('link', { name: i18n.t('nav.dashboard') })).toHaveAttribute('href', ROUTES.DASHBOARD)
    expect(nav.getByRole('link', { name: i18n.t('nav.browse') })).toHaveAttribute('href', ROUTES.POSTS)
    expect(screen.getByRole('button', { name: i18n.t('nav.accountMenu') })).toBeInTheDocument()
    expect(document.querySelector(`a[href="${ROUTES.REGISTER}"]`)).toBeNull()
  })

  it('offers guests Sign up, never Request Access', () => {
    render(<MemoryRouter><LandingPage /></MemoryRouter>)
    expect(screen.queryByText('Request Access')).not.toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: i18n.t('nav.signUp') })[0]).toHaveAttribute('href', ROUTES.REGISTER)
  })

  it('drops the repeated GDPR headline and hides unverified numbers and upcoming features', () => {
    render(<MemoryRouter><LandingPage /></MemoryRouter>)
    expect(screen.queryByText(i18n.t('landing.trust.gdprNative'))).not.toBeInTheDocument()
    expect(screen.queryByText('1000+')).not.toBeInTheDocument()
    expect(screen.queryByText('30+')).not.toBeInTheDocument()
    expect(screen.queryByText(i18n.t('landing.upcoming.subtitle'))).not.toBeInTheDocument()
    expect(document.getElementById('trust')).toHaveTextContent(i18n.t('landing.structured.titleLine1'))
    expect(document.getElementById('how')).not.toBeNull()
  })
})

it('opens a Structured collaboration card to explain it', () => {
  render(<MemoryRouter><LandingPage /></MemoryRouter>)
  const card = screen.getByRole('button', { name: 'Directory & Matching' })
  expect(card).toHaveAttribute('aria-expanded', 'false')
  expect(screen.queryByText(/found by design/)).not.toBeInTheDocument()
  fireEvent.click(card)
  expect(card).toHaveAttribute('aria-expanded', 'true')
  expect(screen.getByText(/found by design/)).toBeVisible()
})

function registrationRoute() {
  return render(<MemoryRouter initialEntries={[ROUTES.REGISTER]}><Routes>
    <Route path={ROUTES.REGISTER} element={<GuestRoute><h1>Create account</h1></GuestRoute>} />
    <Route path={ROUTES.DASHBOARD} element={<h1>Member dashboard</h1>} />
  </Routes></MemoryRouter>)
}

it('redirects members away from account creation', () => {
  signIn()
  registrationRoute()
  expect(screen.getByText('Member dashboard')).toBeInTheDocument()
  expect(screen.queryByText('Create account')).not.toBeInTheDocument()
})
it('waits for session restoration before showing registration', () => {
  useAuthStore.setState({ isHydrating: true })
  registrationRoute()
  expect(screen.queryByText('Create account')).not.toBeInTheDocument()
})
it('allows guests to create an account', () => {
  registrationRoute()
  expect(screen.getByText('Create account')).toBeInTheDocument()
})
