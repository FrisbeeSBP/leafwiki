import type { AuthResponse } from '@/lib/api/auth'
import { API_BASE_URL } from '@/lib/config'
import { useConfigStore } from '@/stores/config'
import { useSessionStore } from '@/stores/session'
import { generateCodeChallenge, generateRandomString } from './pkce'

const OAUTH_STATE_KEY = 'frisbee_wiki_oauth_state'
const OAUTH_VERIFIER_KEY = 'frisbee_wiki_oauth_verifier'
const OAUTH_RETURN_TO_KEY = 'frisbee_wiki_oauth_return_to'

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
      const { authUrl, clientId, redirectUri } = getOAuthSettings()
      const headers = { 'Content-Type': 'application/x-www-form-urlencoded' }

      // Fast path: refresh_token via HttpOnly cookie on auth domain
      try {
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
      } catch {
        // fall through to silent authorize
      }

      // Fallback: silent PKCE authorize using active SSO session cookie
      const codeVerifier = generateRandomString(128)
      const codeChallenge = await generateCodeChallenge(codeVerifier)

      const form = new URLSearchParams()
      form.append('client_id', clientId)
      form.append('redirect_uri', redirectUri)
      form.append('code_challenge', codeChallenge)
      form.append('code_challenge_method', 'S256')
      form.append('scope', 'openid profile email')

      const authRes = await fetch(`${authUrl}/api/auth/authorize`, {
        method: 'POST',
        credentials: 'include',
        headers,
        body: form.toString(),
      })
      if (!authRes.ok) return false

      const authData = (await authRes.json()) as { code?: string }
      if (!authData?.code) return false

      const tokenForm = new URLSearchParams()
      tokenForm.append('grant_type', 'authorization_code')
      tokenForm.append('client_id', clientId)
      tokenForm.append('redirect_uri', redirectUri)
      tokenForm.append('code', authData.code)
      tokenForm.append('code_verifier', codeVerifier)

      const tokenRes = await fetch(`${authUrl}/api/auth/token`, {
        method: 'POST',
        credentials: 'include',
        headers,
        body: tokenForm.toString(),
      })
      if (!tokenRes.ok) return false

      const tokenData = (await tokenRes.json()) as { access_token?: string }
      if (!tokenData?.access_token) return false

      await exchangeAccessTokenWithLeafWiki(tokenData.access_token)
      return true
    } catch {
      return false
    } finally {
      silentRenewPromise = null
    }
  })()

  return silentRenewPromise
}
