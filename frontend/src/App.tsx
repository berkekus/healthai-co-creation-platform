import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import AppRouter from './router/AppRouter'
import { useAuthStore } from './store/authStore'
import { useNotificationStore } from './store/notificationStore'
import { subscribeToSocketMessages } from './store/conversationStore'

export default function App() {
  const { i18n } = useTranslation()
  const hydrate         = useAuthStore(s => s.hydrate)
  const isAuthenticated = useAuthStore(s => s.isAuthenticated)
  const startPolling    = useNotificationStore(s => s.startPolling)
  const stopPolling     = useNotificationStore(s => s.stopPolling)

  useEffect(() => {
    hydrate()
  }, [hydrate])

  useEffect(() => {
    const language = i18n.language.split('-')[0]
    document.documentElement.lang = ['en', 'tr', 'pt', 'es', 'nl'].includes(language) ? language : 'en'
  }, [i18n.language])

  useEffect(() => {
    if (!isAuthenticated) return
    startPolling()
    return () => stopPolling()
  }, [isAuthenticated, startPolling, stopPolling])

  const userId = useAuthStore(s => s.user?.id)
  useEffect(() => {
    if (isAuthenticated) return subscribeToSocketMessages()
  }, [isAuthenticated, userId])

  return <AppRouter />
}
