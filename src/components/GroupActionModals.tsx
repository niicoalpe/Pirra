import { useEffect, useState } from 'react'
import {
  AlertCircle,
  AlertTriangle,
  DoorOpen,
  Loader2,
  Trash2,
  X,
} from 'lucide-react'
import { errorMessage } from '../lib/errors'
import { supabase } from '../lib/supabase'
import type { Group } from '../types/database'

interface LeaveGroupModalProps {
  group: Group
  currentUserId: string
  initialMemberCount: number | null
  onConfirm: () => Promise<void>
  onClose: () => void
}

export function LeaveGroupModal({
  group,
  currentUserId,
  initialMemberCount,
  onConfirm,
  onClose,
}: LeaveGroupModalProps) {
  const [memberCount, setMemberCount] = useState<number | null>(
    initialMemberCount
  )
  const [leaderId, setLeaderId] = useState<string>(group.created_by)
  const [checkingGroupState, setCheckingGroupState] = useState<boolean>(
    initialMemberCount === null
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

  useEffect(() => {
    let cancelled = false

    void (async () => {
      try {
        const [countRes, groupRes] = await Promise.all([
          supabase
            .from('group_members')
            .select('id', { count: 'exact', head: true })
            .eq('group_id', group.id),
          supabase
            .from('groups')
            .select('created_by')
            .eq('id', group.id)
            .maybeSingle(),
        ])

        if (cancelled) return

        if (!countRes.error && typeof countRes.count === 'number') {
          setMemberCount(countRes.count)
        } else {
          setMemberCount((prev) => prev ?? 1)
        }

        if (!groupRes.error && groupRes.data?.created_by) {
          setLeaderId(groupRes.data.created_by)
        }
      } catch {
        if (!cancelled) {
          setMemberCount((prev) => prev ?? 1)
        }
      } finally {
        if (!cancelled) {
          setCheckingGroupState(false)
        }
      }
    })()

    return () => {
      cancelled = true
    }
  }, [group.id])

  const isLeader = leaderId === currentUserId
  const isLastMember = memberCount !== null && memberCount <= 1

  const confirmationMessage = isLastMember
    ? 'Eres el último miembro. Si sales, el grupo se eliminará definitivamente.'
    : isLeader
      ? 'Eres el líder del grupo. Si sales, el liderazgo pasará automáticamente a otro miembro del grupo.'
      : `¿Seguro que quieres salir de «${group.name}»? Dejarás de ver sus apuestas y el ranking.`

  const handleConfirm = async () => {
    if (submitting || checkingGroupState) return
    setSubmitting(true)
    setError(null)
    try {
      await onConfirm()
    } catch (err) {
      setError(errorMessage(err, 'No se pudo salir del grupo'))
      setSubmitting(false)
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="leave-group-modal-title"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) {
          onClose()
        }
      }}
    >
      <div className="w-full max-w-md max-h-[85dvh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-zinc-900 border-t sm:border border-zinc-800 shadow-2xl shadow-black/80 animate-in fade-in slide-in-from-bottom-4 duration-200">
        {/* Handle visual móvil */}
        <div className="flex justify-center pt-2.5 pb-1 sm:hidden">
          <div className="w-10 h-1 rounded-full bg-zinc-700" />
        </div>

        {/* Cabecera */}
        <div className="flex items-start justify-between gap-3 px-5 pt-3 sm:pt-5 pb-3 border-b border-zinc-800/80">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span
                className={`inline-flex items-center justify-center w-6 h-6 rounded-lg ${
                  isLastMember
                    ? 'bg-rose-500/15 text-rose-400'
                    : 'bg-amber-400/15 text-amber-400'
                }`}
              >
                <DoorOpen className="w-3.5 h-3.5" />
              </span>
              <h2
                id="leave-group-modal-title"
                className="text-lg font-black tracking-tight text-zinc-50"
              >
                Salir del grupo
              </h2>
            </div>
            <p className="text-xs text-zinc-400 mt-1 truncate">
              Grupo{' '}
              <span className="font-semibold text-zinc-200">
                «{group.name}»
              </span>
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

        <div
          className="px-5 pt-5 space-y-5"
          style={{
            paddingBottom:
              'calc(env(safe-area-inset-bottom, 0px) + var(--safe-bottom-fallback, 0px) + 0.75rem)',
          }}
        >
          {checkingGroupState ? (
            <div className="rounded-2xl bg-zinc-950/80 border border-zinc-800/90 p-4 flex items-center gap-3 text-xs text-zinc-400">
              <Loader2 className="w-4 h-4 text-lime-400 animate-spin shrink-0" />
              <span>Comprobando estado del grupo...</span>
            </div>
          ) : (
            <div
              className={`rounded-2xl border p-4 flex items-start gap-3 ${
                isLastMember
                  ? 'bg-rose-500/10 border-rose-500/30 text-rose-100'
                  : isLeader
                    ? 'bg-amber-500/10 border-amber-400/30 text-amber-100'
                    : 'bg-zinc-950/80 border-zinc-800/90 text-zinc-200'
              }`}
            >
              <AlertTriangle
                className={`w-5 h-5 shrink-0 mt-0.5 ${
                  isLastMember
                    ? 'text-rose-400'
                    : isLeader
                      ? 'text-amber-400'
                      : 'text-zinc-400'
                }`}
              />
              <p className="text-sm font-medium leading-relaxed">
                {confirmationMessage}
              </p>
            </div>
          )}

          {error && (
            <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-3 py-2.5 flex items-center gap-2 text-xs text-rose-300">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex items-center gap-2 pt-1 pb-2">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="flex-1 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 font-bold text-sm py-3 px-4 transition-colors disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={() => void handleConfirm()}
              disabled={submitting || checkingGroupState}
              className={`flex-1 rounded-xl active:scale-[0.99] font-black text-sm py-3 px-4 flex items-center justify-center gap-2 transition-all disabled:opacity-50 ${
                isLastMember
                  ? 'bg-rose-600 hover:bg-rose-500 text-white shadow-sm shadow-rose-600/25'
                  : 'bg-amber-400 hover:bg-amber-300 text-zinc-950 shadow-sm shadow-amber-400/20'
              }`}
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Saliendo...</span>
                </>
              ) : (
                <>
                  <DoorOpen className="w-4 h-4 stroke-[2.2]" />
                  <span>Salir del grupo</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

interface DeleteGroupModalProps {
  group: Group
  onConfirm: () => Promise<void>
  onClose: () => void
}

export function DeleteGroupModal({
  group,
  onConfirm,
  onClose,
}: DeleteGroupModalProps) {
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

  const handleConfirm = async () => {
    if (submitting) return
    setSubmitting(true)
    setError(null)
    try {
      await onConfirm()
    } catch (err) {
      setError(errorMessage(err, 'No se pudo eliminar el grupo'))
      setSubmitting(false)
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-group-modal-title"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) {
          onClose()
        }
      }}
    >
      <div className="w-full max-w-md max-h-[85dvh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-zinc-900 border-t sm:border border-zinc-800 shadow-2xl shadow-black/80 animate-in fade-in slide-in-from-bottom-4 duration-200">
        {/* Handle visual móvil */}
        <div className="flex justify-center pt-2.5 pb-1 sm:hidden">
          <div className="w-10 h-1 rounded-full bg-zinc-700" />
        </div>

        {/* Cabecera */}
        <div className="flex items-start justify-between gap-3 px-5 pt-3 sm:pt-5 pb-3 border-b border-zinc-800/80">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center justify-center w-6 h-6 rounded-lg bg-rose-500/15 text-rose-400">
                <Trash2 className="w-3.5 h-3.5" />
              </span>
              <h2
                id="delete-group-modal-title"
                className="text-lg font-black tracking-tight text-zinc-50"
              >
                Eliminar grupo
              </h2>
            </div>
            <p className="text-xs text-zinc-400 mt-1 truncate">
              Grupo{' '}
              <span className="font-semibold text-zinc-200">
                «{group.name}»
              </span>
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

        <div
          className="px-5 pt-5 space-y-5"
          style={{
            paddingBottom:
              'calc(env(safe-area-inset-bottom, 0px) + var(--safe-bottom-fallback, 0px) + 0.75rem)',
          }}
        >
          <div className="rounded-2xl bg-rose-500/10 border border-rose-500/35 p-4 space-y-2">
            <div className="flex items-center gap-2 text-rose-300">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
              <p className="text-xs font-extrabold uppercase tracking-wider">
                Acción irreversible
              </p>
            </div>
            <p className="text-sm font-medium text-rose-100 leading-relaxed">
              ¿Seguro que quieres eliminar{' '}
              <span className="font-bold text-white">«{group.name}»</span>? Se
              borrarán de forma permanente para todos los miembros las apuestas,
              el historial y el ranking.
            </p>
          </div>

          {error && (
            <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-3 py-2.5 flex items-center gap-2 text-xs text-rose-300">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex items-center gap-2 pt-1 pb-2">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="flex-1 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 font-bold text-sm py-3 px-4 transition-colors disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={() => void handleConfirm()}
              disabled={submitting}
              className="flex-1 rounded-xl bg-rose-600 hover:bg-rose-500 active:scale-[0.99] text-white font-black text-sm py-3 px-4 flex items-center justify-center gap-2 transition-all disabled:opacity-50 shadow-sm shadow-rose-600/25"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Eliminando...</span>
                </>
              ) : (
                <>
                  <Trash2 className="w-4 h-4" />
                  <span>Sí, eliminar grupo</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
