import { fetchWithAuth, type AuthResponse } from '@/lib/api/auth'
import { API_BASE_URL } from '@/lib/config'
import { useConfigStore } from '@/stores/config'
import { useSessionStore } from '@/stores/session'
import { generateCodeChallenge, generateRandomString } from './pkce'

const OAUTH_STATE_KEY = 'frisbee_wiki_oauth_state'
const OAUTH_VERIFIER_KEY = 'frisbee_wiki_oauth_verifier'
const OAUTH_RETURN_TO_KEY = 'frisbee_wiki_oauth_return_to'

const ADMIN_SIG_STORAGE_KEY = 'frisbee_wiki_admin_signature'
const ADMIN_ELEVATE_STATE_KEY = 'frisbee_wiki_admin_elevate_state'
const ADMIN_ELEVATE_VERIFIER_KEY = 'frisbee_wiki_admin_elevate_verifier'
const ADMIN_ELEVATE_RETURN_TO_KEY = 'frisbee_wiki_admin_elevate_return_to'
const ADMIN_ELEVATE_GUARD_KEY = 'frisbee_wiki_admin_elevate_ts'

export interface AdminSignatureInfo {
  signature: string
  expiresAt: number
  method: 'mtls' | 'totp'
}

let inMemoryAdminSig: AdminSignatureInfo | null = null

export function getValidAdminSignature(): string | null {
  if (!inMemoryAdminSig && typeof window !== 'undefined') {
    try {
      const raw = sessionStorage.getItem(ADMIN_SIG_STORAGE_KEY)
      if (raw) {
        const parsed = JSON.parse(raw) as AdminSignatureInfo
        if (parsed?.signature && typeof parsed.expiresAt === 'number') {
          inMemoryAdminSig = parsed
        }
      }
    } catch {
      // ignore
    }
  }
  if (!inMemoryAdminSig) return null
  const nowSec = Math.floor(Date.now() / 1000)
  if (inMemoryAdminSig.expiresAt <= nowSec + 10) {
    clearAdminSignature()
    return null
  }
  return inMemoryAdminSig.signature
}

export function clearAdminSignature(): void {
  inMemoryAdminSig = null
  if (typeof window !== 'undefined') {
    try {
      sessionStorage.removeItem(ADMIN_SIG_STORAGE_KEY)
    } catch {
      // ignore
    }
  }
}

export async function redirectToAdminElevation(returnTo?: string): Promise<void> {
  if (typeof window === 'undefined') return
  const now = Date.now()
  try {
    const last = Number(sessionStorage.getItem(ADMIN_ELEVATE_GUARD_KEY) || '0')
    if (last && now - last < 2500) return
    sessionStorage.setItem(ADMIN_ELEVATE_GUARD_KEY, String(now))
  } catch {
    // ignore
  }

  const { authUrl, clientId, redirectUri } = getOAuthSettings()
  if (!authUrl || !clientId) {
    throw new Error('OAuth не настроен (отсутствует oauthUrl или clientId)')
  }

  const state = generateRandomString(32)
  const codeVerifier = generateRandomString(128)
  const codeChallenge = await generateCodeChallenge(codeVerifier)

  sessionStorage.setItem(ADMIN_ELEVATE_STATE_KEY, state)
  sessionStorage.setItem(ADMIN_ELEVATE_VERIFIER_KEY, codeVerifier)
  if (returnTo && returnTo.startsWith('/') && !returnTo.startsWith('/callback')) {
    sessionStorage.setItem(ADMIN_ELEVATE_RETURN_TO_KEY, returnTo)
  }

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    state,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
  })

  window.location.href = `${authUrl}/admin-elevate?${params.toString()}`
}

export async function handleAdminElevateCallback(
  adminCode: string,
  state: string | null,
): Promise<string> {
  const { authUrl, clientId, redirectUri } = getOAuthSettings()
  const expectedState = sessionStorage.getItem(ADMIN_ELEVATE_STATE_KEY)
  const codeVerifier = sessionStorage.getItem(ADMIN_ELEVATE_VERIFIER_KEY)
  const returnTo = sessionStorage.getItem(ADMIN_ELEVATE_RETURN_TO_KEY) || '/'

  sessionStorage.removeItem(ADMIN_ELEVATE_STATE_KEY)
  sessionStorage.removeItem(ADMIN_ELEVATE_VERIFIER_KEY)
  sessionStorage.removeItem(ADMIN_ELEVATE_RETURN_TO_KEY)
  sessionStorage.removeItem(ADMIN_ELEVATE_GUARD_KEY)

  if (!expectedState || state !== expectedState) {
    throw new Error('Несовпадение параметра state при подтверждении прав администратора')
  }
  if (!codeVerifier) {
    throw new Error('Отсутствует PKCE code_verifier для админ-подтверждения')
  }

  const res = await fetch(`${authUrl}/api/auth/admin/exchange`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      admin_code: adminCode,
      client_id: clientId,
      redirect_uri: redirectUri,
      code_verifier: codeVerifier,
    }),
  })
  if (!res.ok) {
    throw new Error(`Не удалось получить админ-сигнатуру (${res.status})`)
  }
  const data = (await res.json()) as {
    admin_signature?: string
    expires_at?: number
    method?: 'mtls' | 'totp'
  }
  if (!data?.admin_signature || !data?.expires_at) {
    throw new Error('Сервер авторизации не вернул админ-сигнатуру')
  }

  const info: AdminSignatureInfo = {
    signature: data.admin_signature,
    expiresAt: data.expires_at,
    method: data.method || 'totp',
  }
  inMemoryAdminSig = info
  sessionStorage.setItem(ADMIN_SIG_STORAGE_KEY, JSON.stringify(info))
  return returnTo.startsWith('/') ? returnTo : '/'
}

function getOAuthSettings() {
  const cfg = useConfigStore.getState()
  const authUrl = (
    cfg.oauthUrl ||
    (import.meta.env.VITE_AUTH_URL as string | undefined) ||
    ''
  ).replace(/\/$/, '')
  const clientId =
    cfg.oauthClientId ||
    (import.meta.env.VITE_OAUTH_CLIENT_ID as string | undefined) ||
    ''
  const redirectUri = `${window.location.origin}/callback`
  return { authUrl, clientId, redirectUri }
}

export async function redirectToOAuth(returnTo?: string): Promise<void> {
  const { authUrl, clientId, redirectUri } = getOAuthSettings()
  if (!authUrl || !clientId) {
    throw new Error('OAuth не настроен (отсутствует oauthUrl или clientId)')
  }

  const state = generateRandomString(32)
  const codeVerifier = generateRandomString(128)
  const codeChallenge = await generateCodeChallenge(codeVerifier)

  localStorage.setItem(OAUTH_STATE_KEY, state)
  localStorage.setItem(OAUTH_VERIFIER_KEY, codeVerifier)
  if (returnTo && returnTo.startsWith('/') && !returnTo.startsWith('/login') && !returnTo.startsWith('/callback')) {
    sessionStorage.setItem(OAUTH_RETURN_TO_KEY, returnTo)
  }

  const params = new URLSearchParams({
    response_type: 'code',
    client_id: clientId,
    redirect_uri: redirectUri,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
    state,
    scope: 'openid profile email',
  })

  window.location.href = `${authUrl}?${params.toString()}`
}

export function consumeOAuthReturnTo(): string {
  const target = sessionStorage.getItem(OAUTH_RETURN_TO_KEY) || '/'
  sessionStorage.removeItem(OAUTH_RETURN_TO_KEY)
  return target.startsWith('/') ? target : '/'
}

export async function exchangeAccessTokenWithLeafWiki(
  accessToken: string,
): Promise<AuthResponse> {
  const res = await fetch(`${API_BASE_URL}/api/auth/oauth/exchange`, {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ accessToken }),
  })
  if (!res.ok) {
    let msg = `OAuth exchange failed (${res.status})`
    try {
      const body = (await res.json()) as { error?: string }
      if (body?.error) msg = body.error
    } catch {
      // ignore
    }
    throw new Error(msg)
  }
  const data = (await res.json()) as AuthResponse
  useSessionStore.getState().setUser(data.user)
  useSessionStore
    .getState()
    .setAccessTokenExpiresAt(data.accessTokenExpiresAt ?? null)
  return data
}

export async function handleOAuthCallbackCode(
  code: string,
  state: string | null,
): Promise<AuthResponse> {
  const { authUrl, clientId, redirectUri } = getOAuthSettings()
  const expectedState = localStorage.getItem(OAUTH_STATE_KEY)
  const codeVerifier = localStorage.getItem(OAUTH_VERIFIER_KEY)

  localStorage.removeItem(OAUTH_STATE_KEY)
  localStorage.removeItem(OAUTH_VERIFIER_KEY)

  if (!expectedState || state !== expectedState) {
    throw new Error('Неверный параметр state OAuth. Повторите вход.')
  }
  if (!codeVerifier) {
    throw new Error('Отсутствует PKCE code_verifier. Повторите вход.')
  }

  const form = new URLSearchParams()
  form.append('grant_type', 'authorization_code')
  form.append('client_id', clientId)
  form.append('redirect_uri', redirectUri)
  form.append('code', code)
  form.append('code_verifier', codeVerifier)

  const tokenRes = await fetch(`${authUrl}/api/auth/token`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: form.toString(),
  })
  if (!tokenRes.ok) {
    throw new Error(`Не удалось обменять код авторизации (${tokenRes.status})`)
  }
  const tokenData = (await tokenRes.json()) as { access_token?: string }
  if (!tokenData?.access_token) {
    throw new Error('Сервер авторизации не вернул access_token')
  }

  return await exchangeAccessTokenWithLeafWiki(tokenData.access_token)
}

let silentRenewPromise: Promise<boolean> | null = null

export async function silentRenewToken(): Promise<boolean> {
  if (typeof window === 'undefined') return false
  if (silentRenewPromise) return silentRenewPromise

  silentRenewPromise = (async () => {
    try {
      const { authUrl, clientId } = getOAuthSettings()
      const headers = { 'Content-Type': 'application/x-www-form-urlencoded' }

      // Refresh only this service's own session via its client_id-scoped cookie
      const refreshForm = new URLSearchParams()
      refreshForm.append('grant_type', 'refresh_token')
      refreshForm.append('client_id', clientId)

      const refreshRes = await fetch(`${authUrl}/api/auth/token`, {
        method: 'POST',
        credentials: 'include',
        headers,
        body: refreshForm.toString(),
      })
      if (refreshRes.ok) {
        const data = (await refreshRes.json()) as { access_token?: string }
        if (data?.access_token) {
          await exchangeAccessTokenWithLeafWiki(data.access_token)
          return true
        }
      }
      return false
    } catch {
      return false
    } finally {
      silentRenewPromise = null
    }
  })()

  return silentRenewPromise
}

export async function syncOAuthProfile(): Promise<boolean> {
  if (typeof window === 'undefined') return false
  try {
    const data = await fetchWithAuth<{
      synced?: boolean
      user?: AuthResponse['user']
    }>('/api/auth/oauth/sync', {
      method: 'POST',
    })
    if (data?.synced && data.user) {
      useSessionStore.getState().setUser(data.user)
      return true
    }
    return false
  } catch {
    return false
  }
}
