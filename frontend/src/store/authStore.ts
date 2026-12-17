import { create } from 'zustand'
import type { User, LoginCredentials, RegisterData, NotifPrefs } from '../types/auth.types'
import api from '../lib/api'
import { TERMS_VERSION } from '../constants/config'
import { connectSocket, disconnectSocket } from '../lib/socket'

export type ProfileUpdate = Partial<Pick<User,
  'name' | 'institution' | 'city' | 'country' | 'bio' | 'avatarUrl' | 'expertiseTags' |
  'position' | 'department' | 'orcid' | 'institutionWebsite' | 'contactEmail' | 'linkedinUrl'
>>

/** What the person typed at registration, minus the passwords, so a mistyped email can be fixed without starting over. */
export type RegistrationDraft = Pick<RegisterData, 'email' | 'institution' | 'city' | 'country'> & {
  firstName: string
  lastName: string
  role: 'engineer' | 'healthcare_professional'
}

interface AuthState {
  user: User | null
  isAuthenticated: boolean
  isLoading: boolean
  isHydrating: boolean
  error: string | null
  /** HTTP status of the last failed auth request, so pages can explain it. */
  errorStatus: number | null
  /** Set after registration; UI uses this to redirect to /verify-email */
  pendingVerificationEmail: string | null
  /** True when the email already had a pending registration and got a fresh link instead. */
  verificationResent: boolean
  /** Kept in memory only (never stored), for the "wrong address? change it" link. */
  registrationDraft: RegistrationDraft | null
  setRegistrationDraft: (draft: RegistrationDraft | null) => void
  login: (credentials: LoginCredentials) => Promise<void>
  logout: () => void
  register: (data: RegisterData) => Promise<{ requiresVerification: boolean }>
  verifyEmail: (token: string, password: string) => Promise<void>
  /** Resolves true when the link was sent; on failure the reason is left in `error`. */
  resendVerification: (email: string, captchaToken?: string) => Promise<boolean>
  updateProfile: (data: ProfileUpdate) => Promise<void>
  updateNotifPrefs: (prefs: Partial<NotifPrefs>) => Promise<void>
  uploadAvatar: (photo: Blob) => Promise<void>
  changePassword: (oldPassword: string, newPassword: string) => Promise<void>
  deleteAccount: (password: string) => Promise<void>
  /** For the sign-in page: deletes an account without signing in to the app. Resolves false and sets `error` on failure. */
  closeAccount: (credentials: LoginCredentials) => Promise<boolean>
  acceptTerms: () => Promise<void>
  hydrate: () => Promise<void>
  clearError: () => void
}

export const useAuthStore = create<AuthState>()((set) => ({
  user: null,
  isAuthenticated: false,
  isLoading: false,
  isHydrating: true,
  error: null,
  errorStatus: null,
  pendingVerificationEmail: null,
  verificationResent: false,
  registrationDraft: null,

  setRegistrationDraft: (draft) => set({ registrationDraft: draft }),

  hydrate: async () => {
    const token = localStorage.getItem('token') ?? sessionStorage.getItem('token')
    if (!token) {
      set({ isHydrating: false })
      return
    }
    try {
      const { data } = await api.get<{ success: boolean; data: User }>('/auth/me')
      connectSocket(token)
      set({ user: data.data, isAuthenticated: true, isHydrating: false })
    } catch {
      localStorage.removeItem('token')
      sessionStorage.removeItem('token')
      set({ isHydrating: false })
    }
  },

  login: async ({ email, password, captchaToken, rememberMe = true }) => {
    set({ isLoading: true, error: null })
    try {
      const { data } = await api.post<{ success: boolean; data: { user: User; token: string } }>(
        '/auth/login',
        { email, password, captchaToken }
      )
      if (rememberMe) {
        localStorage.setItem('token', data.data.token)
        sessionStorage.removeItem('token')
      } else {
        sessionStorage.setItem('token', data.data.token)
        localStorage.removeItem('token')
      }
      connectSocket(data.data.token)
      set({ user: data.data.user, isAuthenticated: true, isLoading: false })
    } catch (err) {
      set({ isLoading: false, error: (err as Error).message })
    }
  },

  logout: () => {
    // The request interceptor reads the token only after this function has
    // already removed it, so pass it explicitly or the server answers 401 and
    // never records the logout.
    const token = localStorage.getItem('token') ?? sessionStorage.getItem('token')
    if (token) {
      api.post('/auth/logout', undefined, { headers: { Authorization: `Bearer ${token}` } }).catch(() => {})
    }
    localStorage.removeItem('token')
    sessionStorage.removeItem('token')
    disconnectSocket()
    set({ user: null, isAuthenticated: false })
  },

  register: async (data: RegisterData) => {
    set({ isLoading: true, error: null, errorStatus: null, verificationResent: false })
    try {
      const { data: res } = await api.post<{ success: boolean; data: { requiresVerification: boolean; pendingVerification?: boolean } }>('/auth/register', {
        name: data.name,
        email: data.email,
        password: data.password,
        role: data.role,
        institution: data.institution,
        city: data.city,
        country: data.country,
        captchaToken: data.captchaToken,
      })
      set({
        isLoading: false,
        pendingVerificationEmail: data.email,
        verificationResent: Boolean(res.data?.pendingVerification),
      })
      return { requiresVerification: true }
    } catch (err) {
      set({ isLoading: false, error: (err as Error).message, errorStatus: (err as { status?: number }).status ?? null })
      return { requiresVerification: false }
    }
  },

  verifyEmail: async (token: string, password: string) => {
    set({ isLoading: true, error: null, errorStatus: null })
    try {
      const { data: res } = await api.post<{ success: boolean; data: { user: User; token: string } }>(
        '/auth/verify-email',
        { token, password }
      )
      localStorage.setItem('token', res.data.token)
      sessionStorage.removeItem('token')
      connectSocket(res.data.token)
      set({ user: res.data.user, isAuthenticated: true, isLoading: false, pendingVerificationEmail: null, registrationDraft: null })
    } catch (err) {
      set({ isLoading: false, error: (err as Error).message, errorStatus: (err as { status?: number }).status ?? null })
    }
  },

  resendVerification: async (email: string, captchaToken?: string) => {
    set({ isLoading: true, error: null })
    try {
      await api.post('/auth/resend-verification', captchaToken ? { email, captchaToken } : { email })
      set({ isLoading: false })
      return true
    } catch (err) {
      set({ isLoading: false, error: (err as Error).message })
      return false
    }
  },

  changePassword: async (oldPassword: string, newPassword: string) => {
    await api.put('/auth/me/password', { oldPassword, newPassword })
  },

  deleteAccount: async (password: string) => {
    set({ isLoading: true, error: null })
    try {
      await api.delete('/auth/me', { data: { password } })
      localStorage.removeItem('token')
      sessionStorage.removeItem('token')
      disconnectSocket()
      set({ user: null, isAuthenticated: false, isLoading: false })
    } catch (err) {
      set({ isLoading: false, error: (err as Error).message })
      throw err
    }
  },

  closeAccount: async ({ email, password, captchaToken }) => {
    set({ isLoading: true, error: null })
    try {
      // The login only proves who is asking: its token is used once and never stored.
      const { data } = await api.post<{ success: boolean; data: { token: string } }>(
        '/auth/login',
        { email, password, captchaToken }
      )
      await api.delete('/auth/me', { data: { password }, headers: { Authorization: `Bearer ${data.data.token}` } })
      set({ isLoading: false })
      return true
    } catch (err) {
      set({ isLoading: false, error: (err as Error).message })
      return false
    }
  },

  acceptTerms: async () => {
    const { data: res } = await api.post<{ success: boolean; data: User }>('/auth/me/terms', { version: TERMS_VERSION })
    set((s) => (s.user ? { user: res.data } : {}))
  },

  updateProfile: async (data) => {
    set({ isLoading: true, error: null })
    try {
      const { data: res } = await api.put<{ success: boolean; data: User }>('/auth/me/profile', data)
      set({ user: res.data, isLoading: false })
    } catch (err) {
      set({ isLoading: false, error: (err as Error).message })
      throw err
    }
  },

  updateNotifPrefs: async (prefs) => {
    const { data: res } = await api.put<{ success: boolean; data: User }>('/auth/me/notif-prefs', prefs)
    set((s) => ({ user: s.user ? { ...s.user, notifPrefs: res.data.notifPrefs } : s.user }))
  },

  uploadAvatar: async (photo: Blob) => {
    set({ isLoading: true, error: null })
    try {
      const form = new FormData()
      // The server wants an image extension on the name; a shrunk photo is a nameless JPEG blob.
      const ext = { 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' }[photo.type] ?? 'jpg'
      form.append('avatar', photo, photo instanceof File ? photo.name : `avatar.${ext}`)
      const { data: res } = await api.post<{ success: boolean; data: User }>('/auth/me/avatar', form, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      set({ user: res.data, isLoading: false })
    } catch (err) {
      set({ isLoading: false, error: (err as Error).message })
    }
  },

  clearError: () => set({ error: null, errorStatus: null }),
}))
