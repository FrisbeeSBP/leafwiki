import { useConfigStore } from '@/stores/config'
import { useSessionStore } from '@/stores/session'

export function useIsReadOnly() {
  const user = useSessionStore((s) => s.user)
  const publicAccess = useConfigStore((s) => s.publicAccess)
  const oauthEnabled = useConfigStore((s) => s.oauthEnabled)
  const authDisabled = useConfigStore((s) => s.authDisabled)

  // if auth is disabled, everyone has read and write access
  if (authDisabled) return false

  // Not logged in: allow anonymous read of public articles when publicAccess or OAuth ACL mode is active
  if (!user) {
    return publicAccess || oauthEnabled
  }

  // viewer role -> only read (per-node allowedEditors overrides this on specific pages/folders)
  if (user.role === 'viewer') {
    return true
  }

  // admin and editor roles -> read and write
  return false
}
