import { useEffect } from 'react'
import {
  CalendarClock,
  Camera,
  Coins,
  EyeOff,
  HelpCircle,
  LifeBuoy,
  X,
} from 'lucide-react'

interface HowItWorksModalProps {
  onClose: () => void
}

const RULES = [
  {
    icon: Coins,
    iconBoxClass: 'bg-lime-400/15 border-lime-400/30 text-lime-400',
    title: '1.000 monedas cada semana',
    description:
      'Empiezas cada semana con 1.000 monedas para empirrarte en los retos del grupo.',
  },
  {
    icon: EyeOff,
    iconBoxClass: 'bg-sky-500/15 border-sky-400/30 text-sky-400',
    title: 'Modo sin spoilers',
    description:
      'No ves qué eligen ni cuánto apuestan los demás hasta que tú te empirras.',
  },
  {
    icon: Camera,
    iconBoxClass: 'bg-amber-400/15 border-amber-400/30 text-amber-400',
    title: 'Bote y prueba del delito',
    description:
      'Al sentenciarse se reparte el bote (+200 extra en la Apuesta del Día) y puedes ver o subir la prueba del delito.',
  },
  {
    icon: LifeBuoy,
    iconBoxClass: 'bg-emerald-500/15 border-emerald-400/30 text-emerald-400',
    title: 'Rescate diario',
    description:
      'Si llegas a 0 monedas, puedes reclamar +150 monedas cada 24h para seguir jugando.',
  },
  {
    icon: CalendarClock,
    iconBoxClass: 'bg-rose-500/15 border-rose-400/30 text-rose-400',
    title: 'La Sentencia',
    description:
      'Cierra el domingo a las 23:59 (hora de Madrid): el Capo se lleva la gloria y el Paga-rondas cumple La Sentencia antes de reiniciar saldos.',
  },
] as const

export function HowItWorksModal({ onClose }: HowItWorksModalProps) {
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
      aria-labelledby="how-it-works-modal-title"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose()
        }
      }}
    >
      <div className="w-full max-w-md max-h-[90dvh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-zinc-900 border-t sm:border border-zinc-800 shadow-2xl shadow-black/80 animate-in fade-in slide-in-from-bottom-4 duration-200">
        {/* Handle visual móvil */}
        <div className="flex justify-center pt-2.5 pb-1 sm:hidden shrink-0">
          <div className="w-10 h-1 rounded-full bg-zinc-700" />
        </div>

        {/* Cabecera */}
        <div className="flex items-start justify-between gap-3 px-5 pt-3 sm:pt-5 pb-3 border-b border-zinc-800/80 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="inline-flex items-center justify-center w-8 h-8 rounded-xl bg-lime-400/15 border border-lime-400/30 text-lime-400 shrink-0">
              <HelpCircle className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h2
                id="how-it-works-modal-title"
                className="text-base font-black tracking-tight text-zinc-50"
              >
                ¿Cómo funciona Pirra?
              </h2>
              <p className="text-xs text-zinc-400">
                5 claves rápidas para empezar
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

        {/* Puntos clave */}
        <div
          className="px-5 pt-5 space-y-2.5 overflow-y-auto"
          style={{
            paddingBottom:
              'calc(env(safe-area-inset-bottom, 0px) + var(--safe-bottom-fallback, 0px) + 0.75rem)',
          }}
        >
          {RULES.map(({ icon: Icon, iconBoxClass, title, description }) => (
            <div
              key={title}
              className="rounded-2xl bg-zinc-950/80 border border-zinc-800/90 p-3 flex items-start gap-3"
            >
              <div
                className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 mt-0.5 ${iconBoxClass}`}
              >
                <Icon className="w-4 h-4" />
              </div>
              <div className="min-w-0 space-y-0.5">
                <p className="text-xs font-bold text-zinc-100">{title}</p>
                <p className="text-xs text-zinc-400 leading-relaxed">
                  {description}
                </p>
              </div>
            </div>
          ))}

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
