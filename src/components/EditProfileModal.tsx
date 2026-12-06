import { useEffect, useState } from 'react'
import { AlertCircle, Check, Loader2, UserPen, X } from 'lucide-react'
import type { GroupMember } from '../types/database'

const AVATAR_EMOJIS = ['😎', '🔥', '🤡', '👑', '🍺', '🦊', '💀', '🎯'] as const

interface EditProfileModalProps {
  groupName: string
  member: GroupMember
  onClose: () => void
  onSave: (nickname: string, avatarEmoji: string | null) => Promise<void>
}

export function EditProfileModal({
  groupName,
  member,
  onClose,
  onSave,
}: EditProfileModalProps) {
  const [nickname, setNickname] = useState(member.nickname)
  const [selectedEmoji, setSelectedEmoji] = useState<string | null>(
    member.avatar_emoji ?? null
  )
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose, submitting])

  const trimmedNickname = nickname.trim()
  const isNicknameValid =
    trimmedNickname.length >= 1 && trimmedNickname.length <= 24

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (submitting) return

    if (!isNicknameValid) {
      setError('El apodo debe tener entre 1 y 24 caracteres')
      return
    }

    setSubmitting(true)
    setError(null)
    try {
      await onSave(trimmedNickname, selectedEmoji)
      onClose()
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'No se pudo actualizar tu perfil'
      )
      setSubmitting(false)
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-profile-modal-title"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) {
          onClose()
        }
      }}
    >
      <div className="w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-zinc-900 border-t sm:border border-zinc-800 shadow-2xl shadow-black/80 overflow-hidden animate-in fade-in slide-in-from-bottom-4 duration-200">
        {/* Handle visual móvil */}
        <div className="flex justify-center pt-2.5 pb-1 sm:hidden">
          <div className="w-10 h-1 rounded-full bg-zinc-700" />
        </div>

        {/* Cabecera */}
        <div className="flex items-start justify-between gap-3 px-5 pt-3 sm:pt-5 pb-3 border-b border-zinc-800/80">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center justify-center w-6 h-6 rounded-lg bg-lime-400/15 text-lime-400">
                <UserPen className="w-3.5 h-3.5" />
              </span>
              <h2
                id="edit-profile-modal-title"
                className="text-lg font-black tracking-tight text-zinc-50"
              >
                Editar mi perfil
              </h2>
            </div>
            <p className="text-xs text-zinc-400 mt-1 truncate">
              En <span className="font-semibold text-zinc-200">{groupName}</span>
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Cerrar"
            className="w-8 h-8 rounded-xl bg-zinc-800/90 hover:bg-zinc-800 text-zinc-400 hover:text-zinc-100 flex items-center justify-center transition-colors disabled:opacity-50 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="p-5 space-y-5">
          {/* Vista previa */}
          <div className="flex items-center gap-3 rounded-2xl bg-zinc-950/80 border border-zinc-800/90 px-3.5 py-3">
            <div className="w-10 h-10 rounded-full bg-zinc-800 border border-zinc-700 flex items-center justify-center text-lg font-bold text-zinc-100 shrink-0">
              {selectedEmoji ? (
                <span className="leading-none">{selectedEmoji}</span>
              ) : (
                <span className="text-sm">
                  {(trimmedNickname[0] ?? member.nickname[0] ?? 'P').toUpperCase()}
                </span>
              )}
            </div>
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                Así te verán tus colegas
              </p>
              <p className="text-sm font-bold text-zinc-100 truncate">
                {selectedEmoji ? `${selectedEmoji} ` : ''}@
                {trimmedNickname || member.nickname}
              </p>
            </div>
          </div>

          {/* Campo apodo */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label
                htmlFor="profile-nickname-input"
                className="text-xs font-bold uppercase tracking-wider text-zinc-400"
              >
                Tu apodo
              </label>
              <span className="text-[11px] text-zinc-500 tabular-nums">
                {trimmedNickname.length}/24
              </span>
            </div>
            <input
              id="profile-nickname-input"
              type="text"
              value={nickname}
              onChange={(e) => {
                setNickname(e.target.value)
                if (error) setError(null)
              }}
              maxLength={24}
              autoFocus
              disabled={submitting}
              placeholder="Ej: El Oráculo"
              className="w-full rounded-xl bg-zinc-950 border border-zinc-700 focus:border-lime-400 focus:outline-none px-3.5 py-2.5 text-sm font-semibold text-zinc-100 placeholder:text-zinc-600 transition-colors"
            />
          </div>

          {/* Selector rápido de emoji */}
          <div className="space-y-2">
            <p className="text-xs font-bold uppercase tracking-wider text-zinc-400">
              Emoji de avatar
            </p>
            <div className="grid grid-cols-5 gap-2">
              {AVATAR_EMOJIS.map((emoji) => {
                const isSelected = selectedEmoji === emoji
                return (
                  <button
                    key={emoji}
                    type="button"
                    disabled={submitting}
                    onClick={() => setSelectedEmoji(emoji)}
                    aria-label={`Elegir avatar ${emoji}`}
                    aria-pressed={isSelected}
                    className={`h-11 rounded-xl border text-xl flex items-center justify-center transition-all active:scale-95 ${
                      isSelected
                        ? 'bg-lime-400/20 border-lime-400 shadow-[0_0_14px_rgba(163,230,53,0.25)]'
                        : 'bg-zinc-950/80 border-zinc-800 hover:border-zinc-700 hover:bg-zinc-800/70'
                    }`}
                  >
                    {emoji}
                  </button>
                )
              })}

              <button
                type="button"
                disabled={submitting}
                onClick={() => setSelectedEmoji(null)}
                aria-label="Sin emoji de avatar"
                aria-pressed={selectedEmoji === null}
                className={`h-11 rounded-xl border text-[11px] font-bold flex items-center justify-center transition-all active:scale-95 ${
                  selectedEmoji === null
                    ? 'bg-lime-400/20 border-lime-400 text-lime-300 shadow-[0_0_14px_rgba(163,230,53,0.2)]'
                    : 'bg-zinc-950/80 border-zinc-800 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
                }`}
              >
                Ninguno
              </button>
            </div>
          </div>

          {error && (
            <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-3 py-2.5 flex items-center gap-2 text-xs text-rose-300">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Botones de acción */}
          <div className="flex items-center gap-2 pt-1 pb-[max(0.25rem,env(safe-area-inset-bottom))]">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="flex-1 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 font-bold text-sm py-3 px-4 transition-colors disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting || !isNicknameValid}
              className="flex-1 rounded-xl bg-lime-400 hover:bg-lime-300 active:scale-[0.99] text-zinc-950 font-black text-sm py-3 px-4 flex items-center justify-center gap-2 transition-all disabled:opacity-50 shadow-[0_0_20px_rgba(163,230,53,0.25)]"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Guardando...</span>
                </>
              ) : (
                <>
                  <Check className="w-4 h-4 stroke-[2.5]" />
                  <span>Guardar</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
