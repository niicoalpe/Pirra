import { useEffect, useState } from 'react'
import { AlertCircle, Check, Coins, Flame, Loader2, X } from 'lucide-react'
import type { Bet, BetOption } from '../types/database'
import { errorMessage } from '../lib/errors'
import { RouletteGateCard } from './RouletteGateCard'

interface EmpirrarModalProps {
  bet: Bet
  initialOption?: BetOption
  balance: number
  hasSpunThisWeek: boolean
  isTrip?: boolean
  onOpenRoulette: () => void
  onClose: () => void
  onConfirm: (betId: string, option: BetOption, amount: number) => Promise<void>
}

const QUICK_AMOUNTS = [50, 100, 250] as const

export function EmpirrarModal({
  bet,
  initialOption = 'A',
  balance,
  hasSpunThisWeek,
  isTrip = false,
  onOpenRoulette,
  onClose,
  onConfirm,
}: EmpirrarModalProps) {
  const safeBalance = Math.max(0, Math.floor(balance))
  const defaultAmount = safeBalance > 0 ? Math.min(50, safeBalance) : 0

  const [selectedOption, setSelectedOption] = useState<BetOption>(initialOption)
  const [amount, setAmount] = useState<number>(defaultAmount)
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

  const canSubmit =
    hasSpunThisWeek &&
    !submitting &&
    safeBalance > 0 &&
    amount >= 1 &&
    amount <= safeBalance

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!hasSpunThisWeek) {
      setError(
        isTrip
          ? 'Tira la ruleta del viaje antes de empirrarte.'
          : 'Tira la ruleta semanal antes de empirrarte.'
      )
      return
    }
    if (!canSubmit) return

    setSubmitting(true)
    setError(null)
    try {
      await onConfirm(bet.id, selectedOption, amount)
      onClose()
    } catch (err) {
      setError(
        errorMessage(err, 'No se pudo registrar tu apuesta')
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="empirrar-modal-title"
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
              <span className="inline-flex items-center justify-center w-6 h-6 rounded-lg bg-lime-400/15 text-lime-400">
                <Flame className="w-3.5 h-3.5" />
              </span>
              <h2
                id="empirrar-modal-title"
                className="text-lg font-black tracking-tight text-zinc-50"
              >
                ¿Cuánto te empirras?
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

        {!hasSpunThisWeek ? (
          <div
            className="px-5 pt-4"
            style={{
              paddingBottom:
                'calc(env(safe-area-inset-bottom, 0px) + var(--safe-bottom-fallback, 0px) + 0.75rem)',
            }}
          >
            <RouletteGateCard
              compact
              isTrip={isTrip}
              description={
                isTrip
                  ? 'Antes de empirrarte en este viaje, gira la ruleta del viaje para descubrir quién dicta La Sentencia.'
                  : 'Antes de empirrarte esta semana, gira la ruleta para descubrir quién dicta La Sentencia.'
              }
              onOpenRoulette={() => {
                onClose()
                onOpenRoulette()
              }}
            />
          </div>
        ) : (
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="px-5 pt-4 space-y-5"
          style={{
            paddingBottom:
              'calc(env(safe-area-inset-bottom, 0px) + var(--safe-bottom-fallback, 0px) + 0.75rem)',
          }}
        >
          {/* Selector de Opción A o B */}
          <div className="space-y-2">
            <span className="block text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Elige tu bando
            </span>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setSelectedOption('A')}
                className={`relative rounded-2xl border p-3 text-left transition-all ${
                  selectedOption === 'A'
                    ? 'bg-lime-400/15 border-lime-400 text-lime-200 shadow-[0_0_20px_rgba(163,230,53,0.18)]'
                    : 'bg-zinc-950/80 border-zinc-800 text-zinc-300 hover:border-zinc-700'
                }`}
              >
                <div className="flex items-center justify-between gap-1 mb-1">
                  <span
                    className={`text-[10px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded-md ${
                      selectedOption === 'A'
                        ? 'bg-lime-400 text-zinc-950'
                        : 'bg-zinc-800 text-zinc-400'
                    }`}
                  >
                    Opción A
                  </span>
                  {selectedOption === 'A' && (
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
                onClick={() => setSelectedOption('B')}
                className={`relative rounded-2xl border p-3 text-left transition-all ${
                  selectedOption === 'B'
                    ? 'bg-rose-500/15 border-rose-500 text-rose-200 shadow-[0_0_20px_rgba(244,63,94,0.18)]'
                    : 'bg-zinc-950/80 border-zinc-800 text-zinc-300 hover:border-zinc-700'
                }`}
              >
                <div className="flex items-center justify-between gap-1 mb-1">
                  <span
                    className={`text-[10px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded-md ${
                      selectedOption === 'B'
                        ? 'bg-rose-500 text-zinc-50'
                        : 'bg-zinc-800 text-zinc-400'
                    }`}
                  >
                    Opción B
                  </span>
                  {selectedOption === 'B' && (
                    <Check className="w-4 h-4 text-rose-400 shrink-0" />
                  )}
                </div>
                <p className="text-sm font-bold leading-snug break-words">
                  {bet.option_b}
                </p>
              </button>
            </div>
          </div>

          {/* Cantidad + Saldo */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Cantidad
              </span>
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-zinc-400">
                <Coins className="w-3.5 h-3.5 text-lime-400" />
                Saldo:{' '}
                <span className="text-zinc-100 font-bold">
                  {safeBalance.toLocaleString('es-ES')} 🪙
                </span>
              </span>
            </div>

            {safeBalance === 0 ? (
              <div className="rounded-2xl bg-rose-500/10 border border-rose-500/25 px-3.5 py-3 text-xs text-rose-300 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
                <span>
                  Te has quedado a 0 🪙. Necesitas monedas para poder empirrarte.
                </span>
              </div>
            ) : (
              <>
                {/* Botones rápidos */}
                <div className="grid grid-cols-4 gap-2">
                  {QUICK_AMOUNTS.map((preset) => {
                    const disabled = preset > safeBalance || submitting
                    const isActive = amount === preset
                    return (
                      <button
                        key={preset}
                        type="button"
                        disabled={disabled}
                        onClick={() => setAmount(preset)}
                        className={`py-2 rounded-xl text-xs font-extrabold border transition-all ${
                          isActive
                            ? 'bg-lime-400/20 border-lime-400 text-lime-300'
                            : 'bg-zinc-950 border-zinc-800 text-zinc-300 hover:border-zinc-700'
                        } disabled:opacity-35 disabled:cursor-not-allowed`}
                      >
                        {preset} 🪙
                      </button>
                    )
                  })}

                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => setAmount(safeBalance)}
                    className={`py-2 rounded-xl text-xs font-black border transition-all ${
                      amount === safeBalance
                        ? 'bg-amber-400/20 border-amber-400 text-amber-300 shadow-[0_0_16px_rgba(251,191,36,0.18)]'
                        : 'bg-zinc-950 border-zinc-800 text-amber-400 hover:border-amber-400/50'
                    } disabled:opacity-35`}
                  >
                    🔥 All-in
                  </button>
                </div>

                {/* Slider + display */}
                <div className="rounded-2xl bg-zinc-950 border border-zinc-800/90 px-4 py-3 space-y-2.5">
                  <div className="flex items-baseline justify-between">
                    <span className="text-xs text-zinc-500">Tu apuesta</span>
                    <span className="text-2xl font-black tabular-nums text-lime-400">
                      {amount.toLocaleString('es-ES')}{' '}
                      <span className="text-base">🪙</span>
                    </span>
                  </div>

                  <input
                    type="range"
                    aria-label="Cantidad a apostar"
                    min={1}
                    max={safeBalance}
                    step={safeBalance >= 50 ? 5 : 1}
                    value={amount}
                    disabled={submitting}
                    onChange={(e) => setAmount(Number(e.target.value))}
                    className="w-full accent-lime-400 cursor-pointer h-2 bg-zinc-800 rounded-lg"
                  />

                  <div className="flex items-center justify-between text-[11px] text-zinc-500 tabular-nums">
                    <span>1 🪙</span>
                    <span>
                      Restante:{' '}
                      {(safeBalance - amount).toLocaleString('es-ES')} 🪙
                    </span>
                    <span>{safeBalance.toLocaleString('es-ES')} 🪙</span>
                  </div>
                </div>
              </>
            )}
          </div>

          {error && (
            <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-3.5 py-2.5 text-xs text-rose-300 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
              <span>{error}</span>
            </div>
          )}

          {/* Botón de confirmación dinámico */}
          <button
            type="submit"
            disabled={!canSubmit}
            className="w-full py-3.5 rounded-2xl bg-lime-400 hover:bg-lime-300 active:scale-[0.99] text-zinc-950 font-black text-sm tracking-wide transition-all shadow-[0_0_24px_rgba(163,230,53,0.3)] disabled:opacity-45 disabled:shadow-none disabled:cursor-not-allowed flex items-center justify-center gap-2"
          >
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Empirrándote...</span>
              </>
            ) : (
              <span>
                Empírrate con {amount.toLocaleString('es-ES')} 🪙
              </span>
            )}
          </button>
        </form>
        )}
      </div>
    </div>
  )
}
