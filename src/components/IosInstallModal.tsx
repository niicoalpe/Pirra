import { useEffect } from 'react'
import { Download, PlusSquare, Share, X } from 'lucide-react'

interface IosInstallModalProps {
  onClose: () => void
}

export function IosInstallModal({ onClose }: IosInstallModalProps) {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="ios-install-modal-title"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose()
        }
      }}
    >
      <div className="w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-zinc-900 border-t sm:border border-zinc-800 shadow-2xl shadow-black/80 animate-in fade-in slide-in-from-bottom-4 duration-200">
        {/* Handle visual móvil */}
        <div className="flex justify-center pt-2.5 pb-1 sm:hidden">
          <div className="w-10 h-1 rounded-full bg-zinc-700" />
        </div>

        {/* Cabecera */}
        <div className="flex items-start justify-between gap-3 px-5 pt-3 sm:pt-5 pb-3 border-b border-zinc-800/80">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="inline-flex items-center justify-center w-8 h-8 rounded-xl bg-lime-400/15 border border-lime-400/30 text-lime-400 shrink-0">
              <Download className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h2
                id="ios-install-modal-title"
                className="text-base font-black tracking-tight text-zinc-50"
              >
                Instalar Pirra en iPhone
              </h2>
              <p className="text-xs text-zinc-400">
                Accede a pantalla completa y recibe avisos
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="w-8 h-8 rounded-xl bg-zinc-800/90 hover:bg-zinc-800 text-zinc-400 hover:text-zinc-100 flex items-center justify-center transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Pasos visuales */}
        <div
          className="px-5 pt-5 space-y-3"
          style={{
            paddingBottom:
              'calc(env(safe-area-inset-bottom, 0px) + var(--safe-bottom-fallback, 0px) + 0.75rem)',
          }}
        >
          <div className="rounded-2xl bg-zinc-950/80 border border-zinc-800/90 p-3.5 flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-sky-500/15 border border-sky-400/30 text-sky-400 flex items-center justify-center shrink-0">
              <Share className="w-4 h-4" />
            </div>
            <p className="text-xs text-zinc-200 leading-relaxed">
              <span className="font-black text-lime-400">1.</span> Pulsa el icono{' '}
              <strong className="text-zinc-50">Compartir</strong> abajo en la
              barra de Safari.
            </p>
          </div>

          <div className="rounded-2xl bg-zinc-950/80 border border-zinc-800/90 p-3.5 flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-lime-400/15 border border-lime-400/30 text-lime-400 flex items-center justify-center shrink-0">
              <PlusSquare className="w-4 h-4" />
            </div>
            <p className="text-xs text-zinc-200 leading-relaxed">
              <span className="font-black text-lime-400">2.</span> Selecciona{' '}
              <strong className="text-zinc-50">
                &lsquo;Añadir a pantalla de inicio&rsquo;
              </strong>{' '}
              y pulsa <strong className="text-zinc-50">Añadir</strong>.
            </p>
          </div>

          <div className="pt-2 pb-1">
            <button
              type="button"
              onClick={onClose}
              className="w-full rounded-xl bg-lime-400 hover:bg-lime-300 text-zinc-950 font-black text-sm py-3 px-4 transition-colors"
            >
              Entendido
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
