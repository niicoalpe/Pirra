import { Dices } from 'lucide-react'

interface RouletteGateCardProps {
  description: string
  onOpenRoulette: () => void
  compact?: boolean
  isTrip?: boolean
}

export function RouletteGateCard({
  description,
  onOpenRoulette,
  compact = false,
  isTrip = false,
}: RouletteGateCardProps) {
  return (
    <div
      className={`rounded-2xl bg-gradient-to-br from-lime-400/10 via-zinc-900/95 to-zinc-900 border border-lime-400/30 text-center space-y-4 shadow-lg shadow-black/30 ${
        compact ? 'p-5' : 'p-6'
      }`}
    >
      <div className="w-12 h-12 rounded-2xl bg-lime-400/15 border border-lime-400/35 flex items-center justify-center mx-auto text-lime-400">
        <Dices className="w-6 h-6" />
      </div>

      <div className="space-y-1.5">
        <h3 className="text-base font-black tracking-tight text-zinc-50">
          {isTrip
            ? '🎡 Tira la ruleta del viaje primero'
            : '🎡 Tira la ruleta semanal primero'}
        </h3>
        <p className="text-xs text-zinc-300 leading-relaxed max-w-xs mx-auto">
          {description}
        </p>
      </div>

      <button
        type="button"
        onClick={onOpenRoulette}
        className="w-full py-3.5 px-4 rounded-2xl bg-lime-400 hover:bg-lime-300 active:scale-[0.99] text-zinc-950 font-black text-sm tracking-wide flex items-center justify-center gap-2 transition-all shadow-[0_0_24px_rgba(163,230,53,0.28)]"
      >
        <Dices className="w-4 h-4 stroke-[2.5]" />
        <span>{isTrip ? 'Tirar la ruleta del viaje' : 'Tirar la ruleta'}</span>
      </button>
    </div>
  )
}
