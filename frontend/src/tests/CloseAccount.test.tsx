import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import type { AxiosResponse, InternalAxiosRequestConfig } from 'axios'
import '../i18n'
import api from '../lib/api'
import LoginPage from '../pages/auth/LoginPage'
import { useAuthStore } from '../store/authStore'

vi.mock('../lib/prewarm', () => ({ prewarmBackend: vi.fn() }))
vi.mock('../lib/socket', () => ({ connectSocket: vi.fn(), disconnectSocket: vi.fn() }))
vi.mock('../lib/turnstile', () => ({ TURNSTILE_SITE_KEY: null, captchaConfigured: false, captchaBlocks: () => false }))

// People who decline the terms are signed out, so closing the account has to work from the sign-in page.
describe('closing an account from the sign-in page', () => {
  const originalAdapter = api.defaults.adapter
  let sent: InternalAxiosRequestConfig[] = []
  let rejectSignIn = false

  beforeEach(() => {
    sent = []
    rejectSignIn = false
    window.history.pushState({}, '', '/login')
    api.defaults.adapter = async (config: InternalAxiosRequestConfig) => {
      sent.push(config)
      if (config.url === '/auth/login' && rejectSignIn) {
        throw Object.assign(new Error('401'), { config, response: { status: 401, data: { message: 'Invalid credentials' } } })
      }
      const data = config.url === '/auth/login' ? { data: { token: 'fresh-token', user: { id: 'ana' } } } : {}
      return { status: 200, statusText: 'OK', headers: {}, config, data: { success: true, ...data } } as AxiosResponse
    }
    useAuthStore.setState({ user: null, isAuthenticated: false, isLoading: false, error: null })
  })

  afterEach(() => {
    api.defaults.adapter = originalAdapter
    localStorage.clear()
    sessionStorage.clear()
  })

  const openCloseForm = async () => {
    render(<MemoryRouter><LoginPage /></MemoryRouter>)
    await userEvent.click(screen.getByRole('button', { name: 'Close my account' }))
  }
  const submit = async () => {
    await userEvent.type(screen.getByLabelText('Email'), 'ana@ulisboa.pt')
    await userEvent.type(screen.getByLabelText('Password'), 'correct-password')
    await userEvent.click(screen.getByRole('button', { name: 'Delete account' }))
  }

  it('warns that it cannot be undone, and can be left again', async () => {
    await openCloseForm()

    expect(screen.getByRole('heading', { name: /Close your account/ })).toBeInTheDocument()
    expect(screen.getByText(/This cannot be undone/)).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Back to sign in' }))
    expect(screen.getByRole('button', { name: 'Sign in →' })).toBeInTheDocument()
    expect(screen.queryByText(/This cannot be undone/)).not.toBeInTheDocument()
  })

  it('checks the password, deletes the account and leaves nobody signed in', async () => {
    await openCloseForm()

    await submit()

    expect(await screen.findByRole('status')).toHaveTextContent('Your account has been deleted.')
    expect(sent.map(c => `${c.method} ${c.url}`)).toEqual(['post /auth/login', 'delete /auth/me'])
    expect(sent[1].headers.Authorization).toBe('Bearer fresh-token')
    expect(JSON.parse(sent[1].data as string)).toEqual({ password: 'correct-password' })
    expect(useAuthStore.getState().isAuthenticated).toBe(false)
    expect(localStorage.getItem('token')).toBeNull()
    expect(sessionStorage.getItem('token')).toBeNull()
  })

  it('deletes the account that was just checked, never one whose token is still stored', async () => {
    localStorage.setItem('token', 'someone-elses-token')
    await openCloseForm()

    await submit()

    await screen.findByRole('status')
    expect(sent[1].headers.Authorization).toBe('Bearer fresh-token')
  })

  it('deletes nothing when the password is wrong', async () => {
    rejectSignIn = true
    await openCloseForm()

    await submit()

    expect(await screen.findByText('Incorrect email or password.')).toBeInTheDocument()
    expect(sent.map(c => c.url)).toEqual(['/auth/login'])
  })
})
