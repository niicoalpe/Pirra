import { useMemo, useState, type FormEvent } from 'react'
import {
  AlertCircle,
  Check,
  Users,
  KeyRound,
  PlusCircle,
  Loader2,
  LogOut,
  RotateCcw,
  X,
  Coins,
  Sparkles,
} from 'lucide-react'
import { useNow } from '../hooks/useGroupBets'
import type { CreateGroupOptions } from '../hooks/usePirraSession'
import type { Group, GroupMode } from '../types/database'
import { errorMessage } from '../lib/errors'

function mapJoinError(err: unknown): string {
  const raw = errorMessage(err, '')
  const lower = raw.toLowerCase()
  if (lower.includes('failed to fetch') || lower.includes('network')) {
    return 'Error de conexión. Comprueba tu internet e inténtalo de nuevo.'
  }
  if (
    lower.includes('invalid') ||
    lower.includes('not found') ||
    lower.includes('no existe') ||
    lower.includes('inválido')
  ) {
    return raw || 'El código de invitación no es válido o ya no existe.'
  }
  return (
    raw ||
    'No se pudo unir al grupo con ese código. Comprueba el código e inténtalo de nuevo.'
  )
}

type OnboardingTab = 'create' | 'join'
type TripDurationPreset = 'sunday' | '3d' | '5d' | 'custom'

function endOfLocalDay(base: Date, addDays: number): Date {
  return new Date(
    base.getFullYear(),
    base.getMonth(),
    base.getDate() + addDays,
    23,
    59,
    59,
    0
  )
}

function formatLocalInputDate(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function parseLocalInputDateEnd(dateStr: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim())
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const parsed = new Date(year, month - 1, day, 23, 59, 59, 0)
  if (
    parsed.getFullYear() !== year ||
    parsed.getMonth() !== month - 1 ||
    parsed.getDate() !== day
  ) {
    return null
  }
  return parsed
}

function computeTripEndDate(
  preset: TripDurationPreset,
  customDateStr: string,
  base: Date
): Date | null {
  if (preset === 'sunday') {
    const daysUntilSunday = (7 - base.getDay()) % 7
    const candidate = endOfLocalDay(base, daysUntilSunday)
    if (candidate.getTime() <= base.getTime() + 60_000) {
      return endOfLocalDay(base, 7)
    }
    return candidate
  }
  if (preset === '3d') {
    return endOfLocalDay(base, 3)
  }
  if (preset === '5d') {
    return endOfLocalDay(base, 5)
  }
  return parseLocalInputDateEnd(customDateStr)
}

function formatTripClosingConfirmation(target: Date, now: Date): string {
  const weekday = target
    .toLocaleDateString('es-ES', { weekday: 'long' })
    .toLowerCase()
  const dayNumber = target.getDate()
  const sameMonth =
    target.getMonth() === now.getMonth() &&
    target.getFullYear() === now.getFullYear()

  if (sameMonth) {
    return `📅 El ranking se cierra el ${weekday} ${dayNumber} a las 23:59`
  }

  const monthName = target
    .toLocaleDateString('es-ES', { month: 'long' })
    .toLowerCase()
  return `📅 El ranking se cierra el ${weekday} ${dayNumber} de ${monthName} a las 23:59`
}

interface GroupOnboardingProps {
  initialInviteCode: string | null
  defaultNickname?: string
  userEmail?: string
  onCreateGroup: (
    name: string,
    nickname: string,
    options?: CreateGroupOptions
  ) => Promise<Group>
  onJoinGroup: (inviteCode: string, nickname: string) => Promise<Group>
  onSignOut?: () => Promise<void>
  isModal?: boolean
  onClose?: () => void
}

export function GroupOnboarding({
  initialInviteCode,
  defaultNickname = '',
  userEmail,
  onCreateGroup,
  onJoinGroup,
  onSignOut,
  isModal = false,
  onClose,
}: GroupOnboardingProps) {
  const [tab, setTab] = useState<OnboardingTab>(
    initialInviteCode ? 'join' : 'create'
  )
  const [groupName, setGroupName] = useState('')
  const [groupMode, setGroupMode] = useState<GroupMode>('weekly')
  const [tripPreset, setTripPreset] = useState<TripDurationPreset>(() => {
    const day = new Date().getDay()
    const isWeekend = day === 0 || day === 6
    return isWeekend ? '3d' : 'sunday'
  })
  const [customDateStr, setCustomDateStr] = useState<string>(() =>
    formatLocalInputDate(endOfLocalDay(new Date(), 7))
  )
  const [inviteCode, setInviteCode] = useState(initialInviteCode ?? '')
  const [nickname, setNickname] = useState(defaultNickname)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const nowMs = useNow(30_000)

  const { minCustomDateStr, maxCustomDateStr, minCustomEndMs, maxCustomEndMs } =
    useMemo(() => {
      const now = new Date(nowMs)
      const minDate = endOfLocalDay(now, 1)
      const maxDate = endOfLocalDay(now, 30)
      return {
        minCustomDateStr: formatLocalInputDate(minDate),
        maxCustomDateStr: formatLocalInputDate(maxDate),
        minCustomEndMs: minDate.getTime(),
        maxCustomEndMs: maxDate.getTime(),
      }
    }, [nowMs])

  const previewTripEndDate = useMemo(() => {
    const now = new Date(nowMs)
    return computeTripEndDate(tripPreset, customDateStr, now)
  }, [tripPreset, customDateStr, nowMs])

  const liveTripConfirmation = useMemo(() => {
    if (!previewTripEndDate) return null
    return formatTripClosingConfirmation(previewTripEndDate, new Date(nowMs))
  }, [previewTripEndDate, nowMs])

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)

    const trimmedNickname = nickname.trim()
    if (!trimmedNickname) {
      setError('Elige un apodo para que te reconozcan en el grupo.')
      return
    }

    if (tab === 'create') {
      const trimmedName = groupName.trim()
      if (!trimmedName) {
        setError('Escribe un nombre para tu grupo.')
        return
      }

      let tripEndsAtIso: string | null = null
      if (groupMode === 'trip') {
        const freshNow = new Date()
        const resolvedEnd = computeTripEndDate(
          tripPreset,
          customDateStr,
          freshNow
        )
        if (!resolvedEnd || resolvedEnd.getTime() <= freshNow.getTime()) {
          setError('Elige una fecha válida en el futuro para cerrar el viaje.')
          return
        }
        if (tripPreset === 'custom') {
          if (
            resolvedEnd.getTime() < minCustomEndMs ||
            resolvedEnd.getTime() > maxCustomEndMs
          ) {
            setError(
              'La fecha personalizada debe estar entre mañana y 30 días vista.'
            )
            return
          }
        }
        tripEndsAtIso = resolvedEnd.toISOString()
      }

      setLoading(true)
      try {
        await onCreateGroup(
          trimmedName,
          trimmedNickname,
          groupMode === 'trip'
            ? { mode: 'trip', tripEndsAt: tripEndsAtIso }
            : { mode: 'weekly', tripEndsAt: null }
        )
        onClose?.()
      } catch (err) {
        setError(errorMessage(err, 'No se pudo crear el grupo.'))
      } finally {
        setLoading(false)
      }
    } else {
      const normalizedCode = inviteCode.trim().toUpperCase()
      if (normalizedCode.length !== 6) {
        setError('El código de invitación debe tener 6 caracteres.')
        return
      }
      setLoading(true)
      try {
        await onJoinGroup(normalizedCode, trimmedNickname)
        onClose?.()
      } catch (err) {
        setError(mapJoinError(err))
      } finally {
        setLoading(false)
      }
    }
  }

  const switchTab = (next: OnboardingTab) => {
    setTab(next)
    setError(null)
  }

  const tripQuickOptions: readonly {
    id: TripDurationPreset
    label: string
  }[] = [
    { id: 'sunday', label: 'Este domingo' },
    { id: '3d', label: '3 días' },
    { id: '5d', label: '5 días' },
    { id: 'custom', label: 'Otra fecha' },
  ]

  const card = (
    <div className="w-full max-w-md space-y-5 my-auto">
      {!isModal && (
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <img
              src="/favicon.svg"
              alt="Pirra"
              className="w-9 h-9 rounded-xl shrink-0"
            />
            <div>
              <div className="flex items-baseline gap-1.5">
                <span className="text-lg font-black tracking-wider text-zinc-50">
                  PIRRA
                </span>
                <span className="w-2 h-2 rounded-full bg-rose-500" />
              </div>
              <p className="text-[11px] font-semibold text-zinc-400 leading-tight">
                Empírrate o paga
              </p>
              {userEmail && (
                <p className="text-[10px] text-zinc-500 truncate max-w-[180px]">
                  {userEmail}
                </p>
              )}
            </div>
          </div>

          {onSignOut && (
            <button
              type="button"
              onClick={() => void onSignOut()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 px-3 py-1.5 text-xs font-semibold text-zinc-400 hover:text-zinc-200 transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Salir</span>
            </button>
          )}
        </div>
      )}

      <div className="bg-zinc-900/95 border border-zinc-800/90 rounded-2xl p-5 shadow-2xl shadow-black/50 space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <h2 className="text-lg font-black text-zinc-50">
              {isModal
                ? initialInviteCode
                  ? 'Invitación a grupo'
                  : 'Otro grupo'
                : '¡Bienvenido a Pirra!'}
            </h2>
            <p className="text-xs text-zinc-400 leading-relaxed">
              {isModal && initialInviteCode
                ? 'Te han invitado a un grupo. Pon tu apodo y entra en 1 clic.'
                : 'Crea un grupo nuevo con tus colegas o únete con un código de 6 letras.'}
            </p>
          </div>
          {isModal && onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar"
              className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {initialInviteCode && (
          <div className="rounded-xl bg-lime-400/10 border border-lime-400/30 px-3.5 py-2.5 flex items-center gap-2.5">
            <Sparkles className="w-4 h-4 text-lime-400 shrink-0" />
            <p className="text-xs text-lime-200">
              Código pre-rellenado:{' '}
              <span className="font-mono font-bold text-lime-300 tracking-widest">
                {initialInviteCode}
              </span>
            </p>
          </div>
        )}

        {/* Selector Crear / Unirse */}
        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-zinc-950 border border-zinc-800/80">
          <button
            type="button"
            onClick={() => switchTab('create')}
            className={`py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors ${
              tab === 'create'
                ? 'bg-lime-400 text-zinc-950 shadow-sm'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <PlusCircle className="w-3.5 h-3.5" />
            <span>Crear grupo</span>
          </button>
          <button
            type="button"
            onClick={() => switchTab('join')}
            className={`py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors ${
              tab === 'join'
                ? 'bg-lime-400 text-zinc-950 shadow-sm'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <KeyRound className="w-3.5 h-3.5" />
            <span>Unirme con código</span>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {tab === 'create' ? (
            <>
              {/* Selector de tipo de grupo: Semanal vs Viaje / Finde */}
              <div className="space-y-2">
                <span className="block text-xs font-semibold text-zinc-300">
                  Tipo de grupo
                </span>

                <div
                  role="radiogroup"
                  aria-label="Tipo de grupo"
                  className="grid grid-cols-2 gap-2.5"
                >
                  <button
                    type="button"
                    role="radio"
                    aria-checked={groupMode === 'weekly'}
                    disabled={loading}
                    onClick={() => {
                      setGroupMode('weekly')
                      setError(null)
                    }}
                    className={`relative rounded-2xl border p-3.5 text-left transition-all flex flex-col justify-between gap-2 ${
                      groupMode === 'weekly'
                        ? 'bg-lime-400/15 border-lime-400 shadow-[0_0_20px_rgba(163,230,53,0.16)]'
                        : 'bg-zinc-950/90 border-zinc-800 hover:border-zinc-700'
                    } disabled:opacity-60`}
                  >
                    <div className="flex items-center justify-between gap-1.5 w-full">
                      <span
                        className={`text-sm font-black tracking-tight ${
                          groupMode === 'weekly'
                            ? 'text-lime-200'
                            : 'text-zinc-100'
                        }`}
                      >
                        🔄 Semanal
                      </span>
                      {groupMode === 'weekly' && (
                        <span className="w-4 h-4 rounded-full bg-lime-400 text-zinc-950 flex items-center justify-center shrink-0">
                          <Check className="w-3 h-3 stroke-[3]" />
                        </span>
                      )}
                    </div>
                    <p
                      className={`text-[11px] leading-snug ${
                        groupMode === 'weekly'
                          ? 'text-lime-100/85 font-medium'
                          : 'text-zinc-400'
                      }`}
                    >
                      Para el día a día · Reset cada lunes
                    </p>
                  </button>

                  <button
                    type="button"
                    role="radio"
                    aria-checked={groupMode === 'trip'}
                    disabled={loading}
                    onClick={() => {
                      setGroupMode('trip')
                      setError(null)
                    }}
                    className={`relative rounded-2xl border p-3.5 text-left transition-all flex flex-col justify-between gap-2 ${
                      groupMode === 'trip'
                        ? 'bg-sky-400/15 border-sky-400 shadow-[0_0_20px_rgba(56,189,248,0.16)]'
                        : 'bg-zinc-950/90 border-zinc-800 hover:border-zinc-700'
                    } disabled:opacity-60`}
                  >
                    <div className="flex items-center justify-between gap-1.5 w-full">
                      <span
                        className={`text-sm font-black tracking-tight ${
                          groupMode === 'trip'
                            ? 'text-sky-200'
                            : 'text-zinc-100'
                        }`}
                      >
                        ✈️ Viaje / Finde
                      </span>
                      {groupMode === 'trip' && (
                        <span className="w-4 h-4 rounded-full bg-sky-400 text-zinc-950 flex items-center justify-center shrink-0">
                          <Check className="w-3 h-3 stroke-[3]" />
                        </span>
                      )}
                    </div>
                    <p
                      className={`text-[11px] leading-snug ${
                        groupMode === 'trip'
                          ? 'text-sky-100/85 font-medium'
                          : 'text-zinc-400'
                      }`}
                    >
                      Sin reset el lunes · Acaba cuando volváis
                    </p>
                  </button>
                </div>
              </div>

              {/* Desplegable 1-toque de duración del viaje */}
              {groupMode === 'trip' && (
                <div className="rounded-2xl bg-zinc-950/90 border border-sky-400/25 p-3.5 space-y-3">
                  <span className="block text-xs font-semibold text-zinc-200">
                    ¿Cuándo acaba el viaje?
                  </span>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {tripQuickOptions.map((opt) => {
                      const selected = tripPreset === opt.id
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          disabled={loading}
                          onClick={() => {
                            setTripPreset(opt.id)
                            if (opt.id === 'custom' && !customDateStr) {
                              setCustomDateStr(minCustomDateStr)
                            }
                            setError(null)
                          }}
                          className={`py-2 px-2.5 rounded-xl text-xs font-extrabold border transition-all active:scale-[0.98] ${
                            selected
                              ? 'bg-sky-400/20 border-sky-400 text-sky-200 shadow-[0_0_14px_rgba(56,189,248,0.16)]'
                              : 'bg-zinc-900 border-zinc-800 text-zinc-300 hover:border-zinc-700 hover:text-zinc-100'
                          } disabled:opacity-50`}
                        >
                          {opt.label}
                        </button>
                      )
                    })}
                  </div>

                  {tripPreset === 'custom' && (
                    <div className="space-y-1">
                      <label
                        htmlFor="trip-end-date"
                        className="block text-[11px] font-semibold text-zinc-400"
                      >
                        Día de vuelta (entre mañana y 30 días)
                      </label>
                      <input
                        id="trip-end-date"
                        type="date"
                        required
                        min={minCustomDateStr}
                        max={maxCustomDateStr}
                        value={customDateStr}
                        disabled={loading}
                        onChange={(e) => {
                          setCustomDateStr(e.target.value)
                          setError(null)
                        }}
                        style={{ colorScheme: 'dark' }}
                        className="w-full rounded-xl bg-zinc-900 border border-zinc-700 focus:border-sky-400 px-3 py-2 text-sm font-semibold text-zinc-100 focus:outline-none"
                      />
                    </div>
                  )}

                  {liveTripConfirmation && (
                    <div
                      role="status"
                      aria-live="polite"
                      className="rounded-xl bg-sky-400/10 border border-sky-400/25 px-3 py-2 text-xs font-bold text-sky-200"
                    >
                      {liveTripConfirmation}
                    </div>
                  )}
                </div>
              )}

              <div className="space-y-1.5">
                <label
                  htmlFor="group-name"
                  className="block text-xs font-semibold text-zinc-300"
                >
                  Nombre del grupo
                </label>
                <div className="relative">
                  <Users className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="group-name"
                    type="text"
                    required
                    maxLength={40}
                    value={groupName}
                    onChange={(e) => setGroupName(e.target.value)}
                    placeholder={
                      groupMode === 'trip'
                        ? 'Ej: Finde en Granada 🍻'
                        : 'Ej: Los de siempre'
                    }
                    className="w-full rounded-xl bg-zinc-950 border border-zinc-800 pl-10 pr-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-lime-400/60"
                  />
                </div>
                <p className="text-[11px] text-zinc-500 flex items-center gap-1 pt-0.5">
                  <Coins className="w-3 h-3 text-lime-400 shrink-0" />
                  <span>
                    Empiezas con 1.000 monedas y generamos tu código de
                    invitación.
                  </span>
                </p>
              </div>
            </>
          ) : (
            <div className="space-y-1.5">
              <label
                htmlFor="invite-code"
                className="block text-xs font-semibold text-zinc-300"
              >
                Código de invitación (6 caracteres)
              </label>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="invite-code"
                  type="text"
                  required
                  maxLength={6}
                  value={inviteCode}
                  onChange={(e) =>
                    setInviteCode(
                      e.target.value.replace(/[^a-zA-Z0-9]/g, '').toUpperCase()
                    )
                  }
                  placeholder="ABC123"
                  className="w-full rounded-xl bg-zinc-950 border border-zinc-800 pl-10 pr-3.5 py-2.5 text-sm font-mono font-bold tracking-[0.25em] uppercase text-lime-300 placeholder:text-zinc-600 placeholder:tracking-normal placeholder:font-sans placeholder:font-normal focus:outline-none focus:border-lime-400/60"
                />
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <label
              htmlFor="member-nickname"
              className="block text-xs font-semibold text-zinc-300"
            >
              Tu apodo en este grupo
            </label>
            <input
              id="member-nickname"
              type="text"
              required
              maxLength={24}
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
              placeholder="Ej: Marcos"
              className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-lime-400/60"
            />
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-xl bg-rose-500/15 border-2 border-rose-500/60 px-3.5 py-3 text-xs text-rose-100 shadow-lg shadow-rose-950/40 space-y-2"
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <p className="font-semibold leading-relaxed">{error}</p>
              </div>
              {tab === 'join' && (
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={loading}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-rose-500/25 hover:bg-rose-500/35 border border-rose-400/40 px-2.5 py-1 text-[11px] font-bold text-rose-100 transition-colors"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Reintentar</span>
                  </button>
                </div>
              )}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 rounded-xl bg-lime-400 hover:bg-lime-300 disabled:opacity-60 disabled:cursor-not-allowed text-zinc-950 font-black text-sm tracking-wide transition-colors shadow-[0_0_24px_rgba(163,230,53,0.25)] flex items-center justify-center gap-2"
          >
            {loading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>
                  {tab === 'create' ? 'Creando grupo...' : 'Uniéndote...'}
                </span>
              </>
            ) : (
              <span>
                {tab === 'create' ? 'Crear grupo y empezar' : 'Unirme al grupo'}
              </span>
            )}
          </button>
        </form>
      </div>
    </div>
  )

  if (isModal) {
    return (
      <div
        role="dialog"
        aria-modal="true"
        className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm overflow-y-auto flex justify-center px-4 py-6"
        onClick={(e) => {
          if (e.target === e.currentTarget && !loading) {
            onClose?.()
          }
        }}
      >
        {card}
      </div>
    )
  }

  return (
    <div
      className="min-h-dvh bg-[#09090b] text-zinc-100 flex items-center justify-center px-4"
      style={{
        paddingTop:
          'calc(env(safe-area-inset-top, 0px) + var(--safe-top-fallback, 0px) + 1.5rem)',
        paddingBottom:
          'calc(env(safe-area-inset-bottom, 0px) + var(--safe-bottom-fallback, 0px) + 2rem)',
      }}
    >
      {card}
    </div>
  )
}
