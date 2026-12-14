import { useConfigStore } from '@/stores/config'
import { useSessionStore } from '@/stores/session'
import { useEffect } from 'react'
import { ApiError, ensureRefresh, fetchMe } from './api/auth'
import { silentRenewToken, syncOAuthProfile } from './oauth/frisbeeOAuth'

export function useBootstrapAuth(enabled = true) {
  const setUser = useSessionStore((s) => s.setUser)
  const setRefreshing = useSessionStore((s) => s.setRefreshing)
  const httpRemoteUserEnabled = useConfigStore((s) => s.httpRemoteUserEnabled)
  const oauthEnabled = useConfigStore((s) => s.oauthEnabled)
  const configLoadSucceeded = useConfigStore((s) => s.configLoadSucceeded)

  useEffect(() => {
    if (!enabled) {
      setRefreshing(false)
      return
    }
    if (
      typeof window !== 'undefined' &&
      (window.location.pathname.endsWith('/callback') ||
        (oauthEnabled && window.location.pathname.endsWith('/login')))
    ) {
      setRefreshing(false)
      return
    }
    let cancelled = false

    ;(async () => {
      setRefreshing(true)
      try {
        if (oauthEnabled) {
          const user = await fetchMe()
          if (!cancelled) setUser(user)
          // Automatically sync fresh OAuth user info (name, username, avatar, role)
          // on every Wiki visit so revision history always reflects up-to-date author info.
          const renewed = await silentRenewToken()
          if (!renewed && user && !cancelled) {
            await syncOAuthProfile()
          }
        } else if (httpRemoteUserEnabled || !configLoadSucceeded) {
          const user = await fetchMe()
          if (!cancelled) setUser(user)
        } else {
          await ensureRefresh()
        }
      } catch (err) {
        const isAuthFailure =
          err instanceof ApiError && err.status >= 400 && err.status < 500
        if (!cancelled && isAuthFailure) setUser(null)
        console.debug('[bootstrapAuth] Auth bootstrap failed:', err)
      } finally {
        if (!cancelled) setRefreshing(false)
      }
    })()

    return () => {
      cancelled = true
    }
  }, [
    setUser,
    setRefreshing,
    enabled,
    httpRemoteUserEnabled,
    oauthEnabled,
    configLoadSucceeded,
  ])
}
