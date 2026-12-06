import { useState, type FormEvent } from 'react'
import { KeyRound, Loader2, Lock, X } from 'lucide-react'
import { supabase } from '../lib/supabase'

interface PasswordRecoveryModalProps {
  onSuccess: () => void
  onClose: () => void
}

function mapUpdatePasswordError(message: string): string {
  const lower = message.toLowerCase()
  if (lower.includes('different from the old password')) {
    return 'La nueva contraseña debe ser diferente a la anterior.'
  }
  if (lower.includes('password should be at least')) {
    return 'La contraseña debe tener al menos 6 caracteres.'
  }
  if (lower.includes('session') || lower.includes('expired')) {
    return 'El enlace de recuperación ha caducado. Solicita uno nuevo.'
  }
  if (lower.includes('failed to fetch') || lower.includes('network')) {
    return 'Error de conexión. Comprueba tu internet e inténtalo de nuevo.'
  }
  return message
}

export function PasswordRecoveryModal({
  onSuccess,
  onClose,
}: PasswordRecoveryModalProps) {
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)

    if (password.length < 6) {
      setError('La contraseña debe tener al menos 6 caracteres.')
      return
    }
    if (password !== confirmPassword) {
      setError('Las contraseñas no coinciden.')
      return
    }

    setSaving(true)
    try {
      const { error: updateError } = await supabase.auth.updateUser({
        password,
      })
      if (updateError) {
        setError(mapUpdatePasswordError(updateError.message))
        return
      }
      onSuccess()
    } catch {
      setError('No se pudo actualizar la contraseña. Inténtalo de nuevo.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="password-recovery-title"
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center px-4 py-6"
    >
      <div className="w-full max-w-md bg-zinc-900/95 border border-zinc-800/90 rounded-2xl p-5 shadow-2xl shadow-black/60 space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-lime-400/15 border border-lime-400/30 text-lime-400 flex items-center justify-center shrink-0">
              <KeyRound className="w-4 h-4" />
            </div>
            <div>
              <h2
                id="password-recovery-title"
                className="text-base font-black text-zinc-50"
              >
                Nueva contraseña
              </h2>
              <p className="text-xs text-zinc-400">
                Introduce tu nueva contraseña para recuperar el acceso.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="recovery-new-password"
              className="block text-xs font-semibold text-zinc-300"
            >
              Nueva contraseña
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                id="recovery-new-password"
                type="password"
                autoComplete="new-password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Mínimo 6 caracteres"
                className="w-full rounded-xl bg-zinc-950 border border-zinc-800 pl-10 pr-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-lime-400/60"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="recovery-confirm-password"
              className="block text-xs font-semibold text-zinc-300"
            >
              Repite la contraseña
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                id="recovery-confirm-password"
                type="password"
                autoComplete="new-password"
                required
                minLength={6}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Vuelve a escribirla"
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

          <button
            type="submit"
            disabled={saving}
            className="w-full py-3 rounded-xl bg-lime-400 hover:bg-lime-300 disabled:opacity-60 disabled:cursor-not-allowed text-zinc-950 font-black text-sm tracking-wide transition-colors shadow-[0_0_24px_rgba(163,230,53,0.25)] flex items-center justify-center gap-2"
          >
            {saving ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Guardando...</span>
              </>
            ) : (
              <span>Guardar nueva contraseña</span>
            )}
          </button>
        </form>
      </div>
    </div>
  )
}
