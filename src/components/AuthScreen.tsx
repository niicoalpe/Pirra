import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Loader2, Mail, Lock, Sparkles, ArrowRight, RotateCw } from 'lucide-react'
import {
  generateGoogleNoncePair,
  googleClientId,
  isGoogleAuthConfigured,
  loadGoogleIdentityScript,
  type GoogleAccountsId,
  type GoogleCredentialResponse,
} from '../lib/googleAuth'
import { isSupabaseConfigured, supabase } from '../lib/supabase'
import { PENDING_JOIN_CODE_STORAGE_KEY } from '../hooks/usePirraSession'

type AuthMode = 'login' | 'signup'

interface AuthScreenProps {
  pendingJoinCode: string | null
}

function mapAuthError(message: string): string {
  const lower = message.toLowerCase()
  if (lower.includes('invalid login credentials')) {
    return 'Email o contraseña incorrectos.'
  }
  if (lower.includes('user already registered')) {
    return 'Ya existe una cuenta con este email. Prueba a entrar.'
  }
  if (lower.includes('password should be at least')) {
    return 'La contraseña debe tener al menos 6 caracteres.'
  }
  if (lower.includes('email not confirmed')) {
    return 'Confirma tu email antes de entrar.'
  }
  if (lower.includes('unable to validate email')) {
    return 'Introduce un email válido.'
  }
  if (lower.includes('provider is not enabled')) {
    return 'El inicio de sesión con Google no está habilitado.'
  }
  if (lower.includes('nonce')) {
    return 'La verificación de seguridad con Google caducó. Inténtalo de nuevo.'
  }
  if (lower.includes('unacceptable audience') || lower.includes('aud claim')) {
    return 'El Client ID de Google no coincide con la configuración del servidor.'
  }
  if (lower.includes('id_token') || lower.includes('token is expired')) {
    return 'La credencial de Google caducó. Inténtalo de nuevo.'
  }
  if (lower.includes('access_denied')) {
    return 'Acceso cancelado. Inténtalo de nuevo.'
  }
  if (lower.includes('rate limit') || lower.includes('for security purposes')) {
    return 'Demasiados intentos. Espera unos segundos e inténtalo de nuevo.'
  }
  if (lower.includes('failed to fetch') || lower.includes('network')) {
    return 'Error de conexión. Comprueba tu internet e inténtalo de nuevo.'
  }
  return message
}

export function AuthScreen({ pendingJoinCode }: AuthScreenProps) {
  const [mode, setMode] = useState<AuthMode>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [googleLoading, setGoogleLoading] = useState(false)
  const [gisReady, setGisReady] = useState(false)
  const [gisLoadError, setGisLoadError] = useState<string | null>(null)
  const [gisInitRevision, setGisInitRevision] = useState(0)
  const [resetLoading, setResetLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [infoMessage, setInfoMessage] = useState<string | null>(null)

  const googleWrapperRef = useRef<HTMLDivElement | null>(null)
  const googleButtonRef = useRef<HTMLDivElement | null>(null)
  const rawNonceRef = useRef<string | null>(null)
  const pendingJoinCodeRef = useRef<string | null>(pendingJoinCode)
  const mountedRef = useRef(true)

  const isBusy = loading || googleLoading || resetLoading

  useEffect(() => {
    pendingJoinCodeRef.current = pendingJoinCode
  }, [pendingJoinCode])

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      try {
        window.google?.accounts?.id?.cancel()
      } catch {
        // Ignore cleanup errors if GIS did not finish initializing
      }
    }
  }, [])

  const refreshGoogleIdentity = useCallback(() => {
    setGisReady(false)
    setGisLoadError(null)
    setGisInitRevision((rev) => rev + 1)
  }, [])

  const handleGoogleCredential = useCallback(
    async (response: GoogleCredentialResponse) => {
      setError(null)
      setInfoMessage(null)

      if (!response?.credential) {
        setError(
          'No se recibió una credencial válida de Google. Inténtalo de nuevo.'
        )
        return
      }

      const currentNonce = rawNonceRef.current
      if (!currentNonce) {
        setError(
          'La verificación de seguridad con Google caducó. Inténtalo de nuevo.'
        )
        refreshGoogleIdentity()
        return
      }

      const joinCode = pendingJoinCodeRef.current
      if (joinCode) {
        try {
          sessionStorage.setItem(PENDING_JOIN_CODE_STORAGE_KEY, joinCode)
        } catch {
          // Ignore storage errors (e.g. private browsing)
        }
      }

      setGoogleLoading(true)
      try {
        const { data, error: idTokenError } =
          await supabase.auth.signInWithIdToken({
            provider: 'google',
            token: response.credential,
            nonce: currentNonce,
          })

        if (!mountedRef.current) return

        if (idTokenError || !data.session) {
          const rawMessage = idTokenError?.message ?? ''
          const mapped = rawMessage ? mapAuthError(rawMessage) : ''
          setError(
            !rawMessage || mapped === rawMessage
              ? 'No se pudo iniciar sesión con Google. Inténtalo de nuevo.'
              : mapped
          )
          setGoogleLoading(false)
          refreshGoogleIdentity()
        }
      } catch {
        if (!mountedRef.current) return
        setError('No se pudo conectar con Google. Inténtalo de nuevo.')
        setGoogleLoading(false)
        refreshGoogleIdentity()
      }
    },
    [refreshGoogleIdentity]
  )

  useEffect(() => {
    if (!googleClientId) return

    let cancelled = false
    let resizeObserver: ResizeObserver | null = null
    let lastRenderedWidth = 0

    const computeButtonWidth = (container: HTMLElement): number => {
      const measured = Math.floor(container.getBoundingClientRect().width)
      if (!measured) return 320
      return Math.min(400, Math.max(200, measured))
    }

    const renderGsiButton = (googleId: GoogleAccountsId, width: number) => {
      const target = googleButtonRef.current
      if (!target) return
      target.innerHTML = ''
      googleId.renderButton(target, {
        type: 'standard',
        theme: 'filled_black',
        size: 'large',
        text: 'continue_with',
        shape: 'pill',
        logo_alignment: 'left',
        locale: 'es',
        width,
      })
      lastRenderedWidth = width
    }

    void (async () => {
      try {
        const [{ rawNonce, hashedNonce }, googleId] = await Promise.all([
          generateGoogleNoncePair(),
          loadGoogleIdentityScript(),
        ])
        if (cancelled) return

        rawNonceRef.current = rawNonce

        googleId.initialize({
          client_id: googleClientId,
          nonce: hashedNonce,
          use_fedcm_for_prompt: true,
          callback: (response) => {
            void handleGoogleCredential(response)
          },
        })

        const wrapper = googleWrapperRef.current
        if (wrapper) {
          const initialWidth = computeButtonWidth(wrapper)
          renderGsiButton(googleId, initialWidth)

          if (typeof ResizeObserver !== 'undefined') {
            resizeObserver = new ResizeObserver(() => {
              if (cancelled || !googleWrapperRef.current) return
              const nextWidth = computeButtonWidth(googleWrapperRef.current)
              if (Math.abs(nextWidth - lastRenderedWidth) >= 4) {
                renderGsiButton(googleId, nextWidth)
              }
            })
            resizeObserver.observe(wrapper)
          }
        }

        setGisReady(true)
      } catch {
        if (cancelled) return
        setGisLoadError(
          'No se pudo cargar el botón de Google. Revisa tu conexión o bloqueador de anuncios.'
        )
      }
    })()

    return () => {
      cancelled = true
      resizeObserver?.disconnect()
    }
  }, [gisInitRevision, handleGoogleCredential])

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    setInfoMessage(null)

    const trimmedEmail = email.trim()
    if (!trimmedEmail || !password) {
      setError('Introduce tu email y contraseña.')
      return
    }

    setLoading(true)
    try {
      if (mode === 'login') {
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email: trimmedEmail,
          password,
        })
        if (signInError) {
          setError(mapAuthError(signInError.message))
        }
      } else {
        const { data, error: signUpError } = await supabase.auth.signUp({
          email: trimmedEmail,
          password,
        })
        if (signUpError) {
          setError(mapAuthError(signUpError.message))
        } else if (data.user && !data.session) {
          setInfoMessage(
            'Cuenta creada. Revisa tu correo para confirmar tu cuenta y luego entra.'
          )
          setMode('login')
        }
      }
    } catch {
      setError('Ha ocurrido un error inesperado. Inténtalo de nuevo.')
    } finally {
      setLoading(false)
    }
  }

  const handleForgotPassword = async () => {
    setError(null)
    setInfoMessage(null)

    const trimmedEmail = email.trim()
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setError('Introduce tu email arriba para poder restablecer tu contraseña.')
      return
    }

    setResetLoading(true)
    try {
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(
        trimmedEmail,
        { redirectTo: window.location.origin }
      )
      if (resetError) {
        setError(mapAuthError(resetError.message))
      } else {
        setInfoMessage(
          'Te hemos enviado un correo para restablecer tu contraseña'
        )
      }
    } catch {
      setError('No se pudo enviar el correo de recuperación. Inténtalo de nuevo.')
    } finally {
      setResetLoading(false)
    }
  }

  const toggleMode = (nextMode: AuthMode) => {
    setMode(nextMode)
    setError(null)
    setInfoMessage(null)
  }

  return (
    <div
      className="min-h-dvh bg-[#09090b] text-zinc-100 flex items-center justify-center px-4"
      style={{
        paddingTop:
          'calc(env(safe-area-inset-top, 0px) + var(--safe-top-fallback, 0px) + 1.5rem)',
        paddingBottom:
          'calc(env(safe-area-inset-bottom, 0px) + var(--safe-bottom-fallback, 0px) + 2rem)',
      }}
    >
      <div className="w-full max-w-md space-y-6">
        {/* Branding */}
        <div className="flex flex-col items-center text-center space-y-3">
          <img
            src="/favicon.svg"
            alt="Pirra"
            className="w-14 h-14 rounded-2xl shrink-0"
          />
          <div className="flex items-baseline gap-2">
            <h1 className="text-3xl font-black tracking-wider text-zinc-50">
              PIRRA
            </h1>
            <span className="w-2.5 h-2.5 rounded-full bg-rose-500 shadow-[0_0_8px_rgba(244,63,94,0.65)]" />
          </div>
          <p className="text-sm text-zinc-400">
            El &quot;Te apuesto lo que quieras&quot; por fin tiene castigo.
          </p>
        </div>

        {pendingJoinCode && (
          <div className="rounded-2xl bg-lime-400/10 border border-lime-400/30 px-4 py-3 flex items-center gap-3">
            <Sparkles className="w-4 h-4 text-lime-400 shrink-0" />
            <p className="text-xs text-lime-200 leading-relaxed">
              Tienes una invitación al grupo{' '}
              <span className="font-mono font-bold text-lime-300 tracking-wider">
                {pendingJoinCode}
              </span>
              . Entra o crea cuenta para unirte.
            </p>
          </div>
        )}

        {!isSupabaseConfigured && (
          <div className="rounded-2xl bg-rose-500/10 border border-rose-500/30 px-4 py-3 text-xs text-rose-300">
            Faltan las variables <code className="font-mono">VITE_SUPABASE_URL</code>{' '}
            y <code className="font-mono">VITE_SUPABASE_ANON_KEY</code> en{' '}
            <code className="font-mono">.env</code>.
          </div>
        )}

        {/* Card */}
        <div className="bg-zinc-900/90 border border-zinc-800/80 rounded-2xl p-5 shadow-xl shadow-black/40 space-y-5">
          {/* Google Identity Services official button */}
          {isGoogleAuthConfigured && (
            <>
              {gisLoadError ? (
                <div className="rounded-xl bg-zinc-950 border border-zinc-800 px-3.5 py-2.5 flex items-center justify-between gap-3">
                  <p className="text-xs text-zinc-400 leading-snug">
                    {gisLoadError}
                  </p>
                  <button
                    type="button"
                    onClick={refreshGoogleIdentity}
                    disabled={isBusy}
                    className="shrink-0 inline-flex items-center gap-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 disabled:opacity-50 px-2.5 py-1.5 text-xs font-semibold text-zinc-100 transition-colors"
                  >
                    <RotateCw className="w-3.5 h-3.5" />
                    <span>Reintentar</span>
                  </button>
                </div>
              ) : (
                <div
                  ref={googleWrapperRef}
                  className="relative w-full min-h-[40px] flex items-center justify-center"
                >
                  <div
                    ref={googleButtonRef}
                    style={{ colorScheme: 'light' }}
                    className={`flex items-center justify-center transition-opacity ${
                      googleLoading || !gisReady
                        ? 'opacity-0 pointer-events-none'
                        : isBusy
                          ? 'opacity-50 pointer-events-none'
                          : 'opacity-100'
                    }`}
                  />

                  {(googleLoading || !gisReady) && (
                    <div
                      role="status"
                      aria-live="polite"
                      className="absolute inset-0 rounded-full bg-zinc-950 border border-zinc-700/80 px-4 flex items-center justify-center gap-2.5 text-xs font-semibold text-zinc-200"
                    >
                      <Loader2 className="w-4 h-4 animate-spin text-lime-400 shrink-0" />
                      <span>
                        {googleLoading
                          ? 'Conectando con Google...'
                          : 'Cargando Google...'}
                      </span>
                    </div>
                  )}
                </div>
              )}

              {/* Divider */}
              <div className="relative flex items-center">
                <div className="flex-grow border-t border-zinc-800" />
                <span className="mx-3 shrink-0 text-xs font-medium text-zinc-500">
                  o con tu email
                </span>
                <div className="flex-grow border-t border-zinc-800" />
              </div>
            </>
          )}

          {/* Toggle Entrar / Crear cuenta */}
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-zinc-950 border border-zinc-800/80">
            <button
              type="button"
              onClick={() => toggleMode('login')}
              className={`py-2 rounded-lg text-xs font-bold transition-colors ${
                mode === 'login'
                  ? 'bg-lime-400 text-zinc-950 shadow-sm'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Entrar
            </button>
            <button
              type="button"
              onClick={() => toggleMode('signup')}
              className={`py-2 rounded-lg text-xs font-bold transition-colors ${
                mode === 'signup'
                  ? 'bg-lime-400 text-zinc-950 shadow-sm'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Crear cuenta
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label
                htmlFor="auth-email"
                className="block text-xs font-semibold text-zinc-300"
              >
                Email
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="auth-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="tu@email.com"
                  className="w-full rounded-xl bg-zinc-950 border border-zinc-800 pl-10 pr-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-lime-400/60"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="auth-password"
                className="block text-xs font-semibold text-zinc-300"
              >
                Contraseña
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="auth-password"
                  type="password"
                  autoComplete={
                    mode === 'login' ? 'current-password' : 'new-password'
                  }
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Mínimo 6 caracteres"
                  className="w-full rounded-xl bg-zinc-950 border border-zinc-800 pl-10 pr-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-lime-400/60"
                />
              </div>
              {mode === 'login' && (
                <div className="flex justify-end pt-0.5">
                  <button
                    type="button"
                    onClick={() => void handleForgotPassword()}
                    disabled={isBusy}
                    className="text-xs font-medium text-zinc-400 hover:text-lime-300 disabled:opacity-50 transition-colors"
                  >
                    {resetLoading
                      ? 'Enviando correo...'
                      : '¿Has olvidado tu contraseña?'}
                  </button>
                </div>
              )}
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-3.5 py-2.5 text-xs text-rose-300"
              >
                {error}
              </div>
            )}

            {infoMessage && (
              <div
                role="status"
                className="rounded-xl bg-lime-400/10 border border-lime-400/30 px-3.5 py-2.5 text-xs text-lime-300"
              >
                {infoMessage}
              </div>
            )}

            <button
              type="submit"
              disabled={isBusy}
              className="w-full py-3 rounded-xl bg-lime-400 hover:bg-lime-300 disabled:opacity-60 disabled:cursor-not-allowed text-zinc-950 font-black text-sm tracking-wide transition-colors shadow-[0_2px_12px_rgba(163,230,53,0.18)] flex items-center justify-center gap-2"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{mode === 'login' ? 'Entrando...' : 'Creando cuenta...'}</span>
                </>
              ) : (
                <>
                  <span>{mode === 'login' ? 'Entrar a Pirra' : 'Crear cuenta'}</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>
        </div>
      </div>
    </div>
  )
}
