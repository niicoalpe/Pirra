import { Loader2 } from 'lucide-react'

interface PwaUpdateBannerProps {
  visible: boolean
  updating: boolean
  onUpdate: () => void
  withSafeAreaTop?: boolean
}

export function PwaUpdateBanner({
  visible,
  updating,
  onUpdate,
  withSafeAreaTop = false,
}: PwaUpdateBannerProps) {
  if (!visible) return null

  return (
    <div
      role="status"
      aria-live="polite"
      className="w-full max-w-md mx-auto px-4 pt-2.5 shrink-0"
      style={
        withSafeAreaTop
          ? {
              paddingTop:
                'calc(env(safe-area-inset-top, 0px) + var(--safe-top-fallback, 0px) + 0.625rem)',
            }
          : undefined
      }
    >
      <div className="flex items-center justify-between gap-2.5 rounded-2xl bg-zinc-900/95 border border-lime-400/35 px-3.5 py-2 shadow-lg shadow-black/40">
        <p className="text-xs font-bold text-zinc-100 truncate">
          ✨ Nueva versión de Pirra lista
        </p>

        <button
          type="button"
          onClick={onUpdate}
          disabled={updating}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-lime-400 hover:bg-lime-300 active:scale-[0.98] text-zinc-950 font-black text-xs px-3 py-1.5 shrink-0 transition-all disabled:opacity-60"
        >
          {updating ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Actualizando...</span>
            </>
          ) : (
            <span>Actualizar</span>
          )}
        </button>
      </div>
    </div>
  )
}
