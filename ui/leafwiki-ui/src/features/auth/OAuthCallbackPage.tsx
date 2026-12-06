import { Button } from '@/components/ui/button'
import {
  consumeOAuthReturnTo,
  handleAdminElevateCallback,
  handleOAuthCallbackCode,
  redirectToOAuth,
} from '@/lib/oauth/frisbeeOAuth'
import { Loader2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'

export default function OAuthCallbackPage() {
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const [error, setError] = useState<string | null>(null)
  const startedRef = useRef(false)

  useEffect(() => {
    if (startedRef.current) return
    startedRef.current = true

    const oauthError = searchParams.get('error')
    if (oauthError) {
      setError(searchParams.get('error_description') || oauthError)
      return
    }

    const adminCode = searchParams.get('admin_code')
    const code = searchParams.get('code')
    const state = searchParams.get('state')

    if (adminCode) {
      void handleAdminElevateCallback(adminCode, state)
        .then((returnTo) => {
          window.location.replace(returnTo)
        })
        .catch((err: unknown) => {
          const msg =
            err instanceof Error ? err.message : 'Ошибка подтверждения прав администратора'
          setError(msg)
        })
      return
    }

    if (!code) {
      const next = searchParams.get('redirect') || undefined
      void redirectToOAuth(next)
      return
    }

    void handleOAuthCallbackCode(code, state)
      .then(() => {
        const returnTo = consumeOAuthReturnTo()
        // Use a full navigation instead of react-router navigate(): updating
        // the session store above recreates the router instance in App.tsx,
        // which would otherwise discard the pending navigate() on the old
        // router and leave the callback spinner mounted.
        window.location.replace(returnTo)
      })
      .catch((err: unknown) => {
        const msg =
          err instanceof Error ? err.message : 'Ошибка авторизации через Frisbee'
        setError(msg)
      })
  }, [navigate, searchParams])

  if (error) {
    return (
      <div className="bg-background flex min-h-screen items-center justify-center p-4">
        <div className="border-border/70 bg-card w-full max-w-md space-y-4 rounded-xl border p-6 text-center shadow-sm">
          <h1 className="text-xl font-semibold tracking-tight">
            Ошибка входа через Frisbee
          </h1>
          <p className="text-muted-foreground text-sm">{error}</p>
          <div className="flex items-center justify-center gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => navigate('/')}>
              На главную
            </Button>
            <Button type="button" onClick={() => void redirectToOAuth('/')}>
              Повторить вход
            </Button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="bg-background flex min-h-screen items-center justify-center p-4">
      <div className="flex flex-col items-center gap-3 text-center">
        <Loader2 className="text-primary size-8 animate-spin" />
        <p className="text-muted-foreground text-sm">
          Выполняется вход через Frisbee ID...
        </p>
      </div>
    </div>
  )
}
