import { useLocation } from 'react-router-dom'
import { useAuthStore } from '../store/authStore'
import { ROUTES } from '../constants/routes'

const DOCUMENT_PAGES: string[] = [ROUTES.TERMS, ROUTES.PRIVACY]

/**
 * Whether the signed-in user still has to accept the Terms of Use. Not on the documents themselves,
 * which have to stay readable, and only when the server says `false`: an older server says nothing.
 */
export function useTermsPending() {
  const termsAccepted = useAuthStore(s => s.user?.termsAccepted)
  const { pathname } = useLocation()
  return termsAccepted === false && !DOCUMENT_PAGES.includes(pathname)
}
