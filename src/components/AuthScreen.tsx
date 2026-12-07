import { useEffect, useState, type FormEvent } from 'react'
import { Loader2, Mail, Lock, Sparkles, ArrowRight } from 'lucide-react'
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

function GoogleIcon() {
  return (
    <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
      />
    </svg>
  )
}

export function AuthScreen({ pendingJoinCode }: AuthScreenProps) {
  const [mode, setMode] = useState<AuthMode>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [googleLoading, setGoogleLoading] = useState(false)
  const [resetLoading, setResetLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [infoMessage, setInfoMessage] = useState<string | null>(null)

  const isBusy = loading || googleLoading || resetLoading

  useEffect(() => {
    // Al volver con "atrás" desde Google (bfcache) el botón no debe quedarse bloqueado
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) setGoogleLoading(false)
    }
    window.addEventListener('pageshow', onPageShow)
    return () => window.removeEventListener('pageshow', onPageShow)
  }, [])

  const handleGoogleSignIn = async () => {
    setError(null)
    setInfoMessage(null)

    if (pendingJoinCode) {
      try {
        sessionStorage.setItem(PENDING_JOIN_CODE_STORAGE_KEY, pendingJoinCode)
      } catch {
        // Ignore storage errors (e.g. private browsing)
      }
    }

    setGoogleLoading(true)
    try {
      const { error: oauthError } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: window.location.href,
        },
      })
      if (oauthError) {
        const mapped = mapAuthError(oauthError.message)
        setError(
          mapped === oauthError.message
            ? 'No se pudo iniciar sesión con Google. Inténtalo de nuevo.'
            : mapped
        )
        setGoogleLoading(false)
      }
    } catch {
      setError('No se pudo conectar con Google. Inténtalo de nuevo.')
      setGoogleLoading(false)
    }
  }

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
          <div className="w-14 h-14 rounded-2xl bg-lime-400 text-zinc-950 font-black text-3xl flex items-center justify-center">
            P
          </div>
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
          {/* Google OAuth primary button */}
          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={isBusy}
            className="w-full py-3 px-4 rounded-xl bg-white hover:bg-zinc-100 disabled:opacity-60 disabled:cursor-not-allowed text-zinc-950 font-bold text-sm transition-colors shadow-sm flex items-center justify-center gap-3"
          >
            {googleLoading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin text-zinc-700" />
                <span>Conectando con Google...</span>
              </>
            ) : (
              <>
                <GoogleIcon />
                <span>Continuar con Google</span>
              </>
            )}
          </button>

          {/* Divider */}
          <div className="relative flex items-center">
            <div className="flex-grow border-t border-zinc-800" />
            <span className="mx-3 shrink-0 text-xs font-medium text-zinc-500">
              o con tu email
            </span>
            <div className="flex-grow border-t border-zinc-800" />
          </div>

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
