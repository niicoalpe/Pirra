import { useEffect } from 'react'
import { ExternalLink, Trophy, X } from 'lucide-react'

interface ProofImageModalProps {
  title: string
  winnerLabel: string
  imageUrl: string
  onClose: () => void
}

function getSafeHttpsImageUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl.trim())
    return parsed.protocol === 'https:' ? parsed.href : null
  } catch {
    return null
  }
}

export function ProofImageModal({
  title,
  winnerLabel,
  imageUrl,
  onClose,
}: ProofImageModalProps) {
  const safeImageUrl = getSafeHttpsImageUrl(imageUrl)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Foto de prueba"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="w-full max-w-md rounded-3xl bg-zinc-900 border border-zinc-800 shadow-2xl overflow-hidden">
        <div className="flex items-start justify-between gap-3 px-4 py-3.5 border-b border-zinc-800">
          <div className="min-w-0">
            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-lime-400">
              <Trophy className="w-3 h-3" />
              Ganó: {winnerLabel}
            </span>
            <p className="text-sm font-bold text-zinc-100 truncate mt-0.5">
              {title}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar foto de prueba"
            className="w-8 h-8 rounded-full bg-zinc-800 hover:bg-zinc-700 text-zinc-300 flex items-center justify-center shrink-0 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="bg-zinc-950 flex items-center justify-center max-h-[68vh] overflow-hidden">
          {safeImageUrl ? (
            <img
              src={safeImageUrl}
              alt={`Prueba de: ${title}`}
              className="w-full h-full max-h-[68vh] object-contain"
            />
          ) : (
            <p className="px-4 py-10 text-xs text-zinc-400 text-center">
              La URL de la imagen de prueba no es válida.
            </p>
          )}
        </div>

        <div className="px-4 py-3 flex items-center justify-between gap-2 border-t border-zinc-800">
          {safeImageUrl ? (
            <a
              href={safeImageUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-400 hover:text-lime-400 transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Abrir imagen original</span>
            </a>
          ) : (
            <span />
          )}

          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-bold text-zinc-100 transition-colors"
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>
  )
}
