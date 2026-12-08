import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertCircle,
  Camera,
  Check,
  Gavel,
  Loader2,
  Trash2,
  X,
} from 'lucide-react'
import {
  compressProofImage,
  formatFileSize,
  isLikelyImageFile,
  validateImageFileSize,
} from '../lib/imageCompression'
import type { Bet, BetOption } from '../types/database'
import { errorMessage } from '../lib/errors'

interface ResolveBetModalProps {
  bet: Bet
  onClose: () => void
  onConfirm: (
    betId: string,
    winnerOption: BetOption,
    proofFile: File | null
  ) => Promise<void>
}

export function ResolveBetModal({
  bet,
  onClose,
  onConfirm,
}: ResolveBetModalProps) {
  const [winnerOption, setWinnerOption] = useState<BetOption | null>(null)
  const [proofFile, setProofFile] = useState<File | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [showPhotoMenu, setShowPhotoMenu] = useState(false)

  const cameraInputRef = useRef<HTMLInputElement | null>(null)
  const galleryInputRef = useRef<HTMLInputElement | null>(null)

  const previewUrl = useMemo(
    () => (proofFile ? URL.createObjectURL(proofFile) : null),
    [proofFile]
  )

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
    if (!previewUrl) return
    return () => {
      URL.revokeObjectURL(previewUrl)
    }
  }, [previewUrl])

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0] ?? null
    e.target.value = ''
    setShowPhotoMenu(false)
    setError(null)
    if (!selected) return

    if (!isLikelyImageFile(selected)) {
      setError('Selecciona un archivo de imagen válido')
      return
    }

    try {
      validateImageFileSize(selected)
    } catch (err) {
      setError(errorMessage(err, 'La imagen seleccionada es demasiado pesada'))
      return
    }

    setProofFile(selected)
  }

  const handleClearPhoto = () => {
    setProofFile(null)
    setShowPhotoMenu(false)
    if (cameraInputRef.current) {
      cameraInputRef.current.value = ''
    }
    if (galleryInputRef.current) {
      galleryInputRef.current.value = ''
    }
  }

  const canSubmit = !submitting && winnerOption !== null

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!canSubmit || !winnerOption) return

    setSubmitting(true)
    setError(null)
    try {
      const preparedProofFile = proofFile
        ? (await compressProofImage(proofFile)).file
        : null
      await onConfirm(bet.id, winnerOption, preparedProofFile)
      onClose()
    } catch (err) {
      setError(
        errorMessage(err, 'No se pudo resolver la apuesta')
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="resolve-modal-title"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) {
          onClose()
        }
      }}
    >
      <div className="w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-zinc-900 border-t sm:border border-zinc-800 shadow-2xl shadow-black/80 animate-in fade-in slide-in-from-bottom-4 duration-200 max-h-[85dvh] flex flex-col">
        {/* Handle visual móvil */}
        <div className="flex justify-center pt-2.5 pb-1 sm:hidden shrink-0">
          <div className="w-10 h-1 rounded-full bg-zinc-700" />
        </div>

        {/* Cabecera */}
        <div className="flex items-start justify-between gap-3 px-5 pt-3 sm:pt-5 pb-3 border-b border-zinc-800/80 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center justify-center w-6 h-6 rounded-lg bg-amber-400/15 text-amber-400">
                <Gavel className="w-3.5 h-3.5" />
              </span>
              <h2
                id="resolve-modal-title"
                className="text-lg font-black tracking-tight text-zinc-50"
              >
                Resolver apuesta
              </h2>
            </div>
            <p className="text-xs text-zinc-400 mt-1 line-clamp-2">
              {bet.title}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Cerrar"
            className="w-8 h-8 rounded-full bg-zinc-800/90 hover:bg-zinc-700 text-zinc-400 hover:text-zinc-100 flex items-center justify-center shrink-0 transition-colors disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="px-5 pt-4 space-y-5 overflow-y-auto"
          style={{
            paddingBottom:
              'calc(env(safe-area-inset-bottom, 0px) + var(--safe-bottom-fallback, 0px) + 0.75rem)',
          }}
        >
          {/* Selector de Opción Ganadora */}
          <div className="space-y-2">
            <span className="block text-xs font-semibold uppercase tracking-wider text-zinc-400">
              ¿Qué opción ha ganado?
            </span>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setWinnerOption('A')}
                className={`relative rounded-2xl border p-3 text-left transition-all ${
                  winnerOption === 'A'
                    ? 'bg-lime-400/15 border-lime-400 text-lime-200 shadow-[0_0_20px_rgba(163,230,53,0.18)]'
                    : 'bg-zinc-950/80 border-zinc-800 text-zinc-300 hover:border-zinc-700'
                }`}
              >
                <div className="flex items-center justify-between gap-1 mb-1">
                  <span
                    className={`text-[10px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded-md ${
                      winnerOption === 'A'
                        ? 'bg-lime-400 text-zinc-950'
                        : 'bg-zinc-800 text-zinc-400'
                    }`}
                  >
                    Opción A
                  </span>
                  {winnerOption === 'A' && (
                    <Check className="w-4 h-4 text-lime-400 shrink-0" />
                  )}
                </div>
                <p className="text-sm font-bold leading-snug break-words">
                  {bet.option_a}
                </p>
              </button>

              <button
                type="button"
                disabled={submitting}
                onClick={() => setWinnerOption('B')}
                className={`relative rounded-2xl border p-3 text-left transition-all ${
                  winnerOption === 'B'
                    ? 'bg-rose-500/15 border-rose-500 text-rose-200 shadow-[0_0_20px_rgba(244,63,94,0.18)]'
                    : 'bg-zinc-950/80 border-zinc-800 text-zinc-300 hover:border-zinc-700'
                }`}
              >
                <div className="flex items-center justify-between gap-1 mb-1">
                  <span
                    className={`text-[10px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded-md ${
                      winnerOption === 'B'
                        ? 'bg-rose-500 text-zinc-50'
                        : 'bg-zinc-800 text-zinc-400'
                    }`}
                  >
                    Opción B
                  </span>
                  {winnerOption === 'B' && (
                    <Check className="w-4 h-4 text-rose-400 shrink-0" />
                  )}
                </div>
                <p className="text-sm font-bold leading-snug break-words">
                  {bet.option_b}
                </p>
              </button>
            </div>
          </div>

          {/* Foto de prueba opcional */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                📸 Pruebas del delito (opcional)
              </span>
            </div>

            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              disabled={submitting}
              onChange={handleFileChange}
              className="hidden"
            />
            <input
              ref={galleryInputRef}
              type="file"
              accept="image/*"
              disabled={submitting}
              onChange={handleFileChange}
              className="hidden"
            />

            {previewUrl && proofFile ? (
              <div className="rounded-2xl bg-zinc-950 border border-zinc-800 overflow-hidden">
                <div className="relative bg-zinc-950 flex items-center justify-center max-h-52 overflow-hidden">
                  <img
                    src={previewUrl}
                    alt="Vista previa de la foto de prueba"
                    className="w-full max-h-52 object-contain"
                  />
                </div>
                <div className="flex items-center justify-between gap-2 px-3 py-2 border-t border-zinc-800/80">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-zinc-200 truncate">
                      {proofFile.name}
                    </p>
                    <p className="text-[10px] text-zinc-500">
                      {formatFileSize(proofFile.size)} · Se optimizará a máx. 1200px (WebP)
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => setShowPhotoMenu((prev) => !prev)}
                      className="px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-[11px] font-bold text-zinc-200 transition-colors disabled:opacity-50"
                    >
                      Cambiar
                    </button>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={handleClearPhoto}
                      aria-label="Quitar foto"
                      className="w-7 h-7 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 flex items-center justify-center transition-colors disabled:opacity-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <button
                type="button"
                disabled={submitting}
                onClick={() => setShowPhotoMenu((prev) => !prev)}
                className="w-full flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-zinc-700/90 hover:border-lime-400/50 bg-zinc-950/70 hover:bg-zinc-950 px-4 py-5 text-center transition-colors disabled:opacity-50"
              >
                <span className="w-10 h-10 rounded-xl bg-zinc-900 border border-zinc-800 flex items-center justify-center text-lime-400">
                  <Camera className="w-5 h-5" />
                </span>
                <div className="space-y-0.5">
                  <p className="text-xs font-bold text-zinc-200">
                    Hacer foto o subir imagen de prueba
                  </p>
                  <p className="text-[11px] text-zinc-500">
                    Se comprime automáticamente a máx. 1200px antes de subir
                  </p>
                </div>
              </button>
            )}

            {showPhotoMenu && (
              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => {
                    setShowPhotoMenu(false)
                    cameraInputRef.current?.click()
                  }}
                  className="flex items-center justify-center gap-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-zinc-700/80 px-3 py-2.5 text-xs font-bold text-zinc-100 transition-colors disabled:opacity-50"
                >
                  <span>📷</span>
                  <span>Hacer foto</span>
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => {
                    setShowPhotoMenu(false)
                    galleryInputRef.current?.click()
                  }}
                  className="flex items-center justify-center gap-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-zinc-700/80 px-3 py-2.5 text-xs font-bold text-zinc-100 transition-colors disabled:opacity-50"
                >
                  <span>🖼️</span>
                  <span>Galería</span>
                </button>
              </div>
            )}
          </div>

          {error && (
            <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-3.5 py-2.5 text-xs text-rose-300 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
              <span>{error}</span>
            </div>
          )}

          {/* Confirmar resolución */}
          <button
            type="submit"
            disabled={!canSubmit}
            className="w-full py-3.5 rounded-2xl bg-lime-400 hover:bg-lime-300 active:scale-[0.99] text-zinc-950 font-black text-sm tracking-wide transition-all shadow-[0_0_24px_rgba(163,230,53,0.3)] disabled:opacity-45 disabled:shadow-none disabled:cursor-not-allowed flex items-center justify-center gap-2"
          >
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>
                  {proofFile
                    ? 'Subiendo foto y resolviendo...'
                    : 'Resolviendo apuesta...'}
                </span>
              </>
            ) : (
              <>
                <Gavel className="w-4 h-4" />
                <span>Confirmar resultado y repartir bote</span>
              </>
            )}
          </button>
        </form>
      </div>
    </div>
  )
}
