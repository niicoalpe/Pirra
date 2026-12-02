import { useState, type FormEvent } from 'react'
import { Loader2, Mail, Lock, Sparkles, ArrowRight } from 'lucide-react'
import { isSupabaseConfigured, supabase } from '../lib/supabase'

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
  return message
}

export function AuthScreen({ pendingJoinCode }: AuthScreenProps) {
  const [mode, setMode] = useState<AuthMode>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [infoMessage, setInfoMessage] = useState<string | null>(null)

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

  const toggleMode = (nextMode: AuthMode) => {
    setMode(nextMode)
    setError(null)
    setInfoMessage(null)
  }

  return (
    <div className="min-h-dvh bg-zinc-950 text-zinc-100 flex items-center justify-center px-4 py-8">
      <div className="w-full max-w-md space-y-6">
        {/* Branding */}
        <div className="flex flex-col items-center text-center space-y-3">
          <div className="w-14 h-14 rounded-2xl bg-lime-400 text-zinc-950 font-black text-3xl flex items-center justify-center shadow-[0_0_32px_rgba(163,230,53,0.4)]">
            P
          </div>
          <div className="flex items-baseline gap-2">
            <h1 className="text-3xl font-black tracking-wider text-zinc-50">
              PIRRA
            </h1>
            <span className="w-2.5 h-2.5 rounded-full bg-rose-500 shadow-[0_0_12px_rgba(244,63,94,0.85)]" />
          </div>
          <p className="text-sm text-zinc-400">
            Apuestas sociales entre colegas. Sin dinero real, solo pique sano.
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
              disabled={loading}
              className="w-full py-3 rounded-xl bg-lime-400 hover:bg-lime-300 disabled:opacity-60 disabled:cursor-not-allowed text-zinc-950 font-black text-sm tracking-wide transition-colors shadow-[0_0_24px_rgba(163,230,53,0.25)] flex items-center justify-center gap-2"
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
