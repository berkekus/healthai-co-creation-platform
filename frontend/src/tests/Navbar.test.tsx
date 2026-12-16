import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import i18n from '../i18n'
import Navbar from '../components/layout/Navbar'
import { useAuthStore } from '../store/authStore'
import { useNotificationStore } from '../store/notificationStore'
import { useConversationStore } from '../store/conversationStore'
import { ROUTES } from '../constants/routes'

vi.mock('../lib/api', () => ({ default: { get: vi.fn(), post: vi.fn(), patch: vi.fn() } }))
vi.mock('../lib/socket', () => ({ connectSocket: vi.fn(), disconnectSocket: vi.fn(), getSocket: vi.fn() }))

const ana = {
  id: 'ana', name: 'Ana Costa', email: 'ana.costa@ulisboa.pt', role: 'healthcare_professional' as const,
  institution: 'Universidade de Lisboa', city: 'Lisbon', country: 'Portugal', expertiseTags: [],
  createdAt: '', isVerified: true, isSuspended: false, lastActive: '',
}

function renderNavbar() {
  return render(
    <MemoryRouter initialEntries={['/dashboard']}>
      <Navbar />
    </MemoryRouter>,
  )
}

describe('Navbar', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('tr')
    useAuthStore.setState({ user: ana, isAuthenticated: true })
    useNotificationStore.setState({ notifications: [], unreadTotal: 2, unreadCount: () => 2, fetchByUser: vi.fn() })
  })

  afterEach(async () => {
    await i18n.changeLanguage('en')
  })

  it('names the role in words in the account menu', () => {
    renderNavbar()
    fireEvent.click(screen.getByRole('button', { name: 'Hesap menüsü' }))

    const menu = screen.getByRole('menu')
    expect(menu).toHaveTextContent('Sağlık Profesyoneli')
    expect(menu).not.toHaveTextContent('healthcare_professional')
  })

  it('announces unread notifications in the interface language', () => {
    renderNavbar()
    expect(screen.getByRole('button', { name: 'Bildirimler (2 okunmamış)' })).toBeInTheDocument()
  })

  it('links to messages from the header with the unread count', () => {
    useConversationStore.setState({ unreadCount: 3 })
    renderNavbar()
    const link = screen.getByRole('link', { name: 'Mesajlar (3 okunmamış)' })
    expect(link).toHaveAttribute('href', '/messages')
    expect(link).toHaveTextContent('3')
  })

  it('shows How it works, Trust and About before Dashboard for a signed-in user (keeping Stories hidden for now)', () => {
    renderNavbar()
    const hrefs = within(screen.getByRole('navigation')).getAllByRole('link').map(a => a.getAttribute('href'))
    expect(hrefs.slice(0, 4)).toEqual(['/#how', '/#trust', ROUTES.ABOUT, ROUTES.DASHBOARD])
    expect(hrefs).not.toContain(ROUTES.STORIES)
  })

  it('shows the same info links to guests, with sign in and sign up', () => {
    useAuthStore.setState({ user: null, isAuthenticated: false })
    renderNavbar()
    const hrefs = within(screen.getByRole('navigation')).getAllByRole('link').map(a => a.getAttribute('href'))
    expect(hrefs).toEqual(['/#how', '/#trust', ROUTES.ABOUT])
    expect(screen.getByRole('link', { name: i18n.t('nav.signUp') })).toHaveAttribute('href', ROUTES.REGISTER)
  })

  it('gives guests a menu button on small screens too', () => {
    useAuthStore.setState({ user: null, isAuthenticated: false })
    renderNavbar()
    fireEvent.click(screen.getByRole('button', { name: i18n.t('nav.toggleMenu') }))
    expect(screen.getAllByRole('link', { name: i18n.t('nav.about') })).toHaveLength(2)
  })

  it('defers the guest inline link row until lg so tablet widths (768–900px) use the drawer instead of overlapping', () => {
    useAuthStore.setState({ user: null, isAuthenticated: false })
    renderNavbar()
    const nav = screen.getByRole('navigation')
    const menuBtn = screen.getByRole('button', { name: i18n.t('nav.toggleMenu') })

    expect(nav.className).toContain('lg:flex')
    expect(nav.className).not.toContain('md:flex')
    expect(menuBtn.className).toContain('lg:hidden')
    expect(menuBtn.className).not.toContain('md:hidden')
  })

  it('keeps the account menu, and with it sign out, on the landing page', () => {
    render(<MemoryRouter initialEntries={['/']}><Navbar variant="landing" /></MemoryRouter>)
    fireEvent.click(screen.getByRole('button', { name: 'Hesap menüsü' }))
    expect(screen.getByRole('menuitem', { name: i18n.t('nav.signOut') })).toBeInTheDocument()
  })

  it('is see-through over the landing hero and turns solid once the page scrolls', () => {
    render(<MemoryRouter initialEntries={['/']}><Navbar variant="landing" /></MemoryRouter>)
    const header = screen.getByRole('banner')
    expect(header).toHaveAttribute('data-scrolled', 'false')
    Object.defineProperty(window, 'scrollY', { value: 200, configurable: true })
    fireEvent.scroll(window)
    expect(header).toHaveAttribute('data-scrolled', 'true')
    Object.defineProperty(window, 'scrollY', { value: 0, configurable: true })
  })

  it('keeps Admin out of the desktop link row so the header fits at 1280px, and offers it in the drawer', () => {
    useAuthStore.setState({ user: { ...ana, role: 'admin' as never }, isAuthenticated: true })
    renderNavbar()
    const rowHrefs = within(screen.getByRole('navigation')).getAllByRole('link').map(a => a.getAttribute('href'))
    expect(rowHrefs).not.toContain(ROUTES.ADMIN)
    fireEvent.click(screen.getByRole('button', { name: i18n.t('nav.toggleMenu') }))
    expect(screen.getAllByRole('link').map(a => a.getAttribute('href'))).toContain(ROUTES.ADMIN)
  })
})
