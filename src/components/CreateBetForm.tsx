import { useMemo, useState } from 'react'
import {
  AlertCircle,
  ArrowRight,
  Check,
  ChevronDown,
  Clock,
  Info,
  Loader2,
  Rocket,
  ShieldAlert,
  Sparkles,
  Zap,
} from 'lucide-react'
import type { CreateBetInput } from '../hooks/useGroupBets'
import { useNow } from '../hooks/useGroupBets'
import {
  computeClosesAtForGroupBet,
  formatClosesAtLabel,
  formatTripEndDayTime,
  isTripGroup,
  isTripGroupEnded,
} from '../lib/betUtils'
import { errorMessage } from '../lib/errors'
import type { Group, GroupMember } from '../types/database'
import { MemberAvatar } from './MemberAvatar'
import { RouletteGateCard } from './RouletteGateCard'

interface BetTemplate {
  id: string
  title: string
  optionA: string
  optionB: string
}

const QUICK_BET_TEMPLATES: readonly BetTemplate[] = [
  {
    id: 'late',
    title: '¿Llega tarde hoy?',
    optionA: 'Sí',
    optionB: 'No',
  },
  {
    id: 'party',
    title: '¿Se lía esta noche?',
    optionA: 'Se lía',
    optionB: 'A casa',
  },
  {
    id: 'round',
    title: '¿Quién paga la ronda?',
    optionA: 'Él/Ella',
    optionB: 'Otro',
  },
  {
    id: 'promise',
    title: '¿Cumple lo que dijo?',
    optionA: 'Cumple',
    optionB: 'Humo',
  },
  {
    id: 'asleep',
    title: '¿Se queda dormido?',
    optionA: 'Sí',
    optionB: 'No',
  },
  {
    id: 'flake',
    title: '¿Cancela a última hora?',
    optionA: 'Bomba de humo',
    optionB: 'Aparece',
  },
  {
    id: 'last-drink',
    title: '¿Pide la penúltima?',
    optionA: 'Cae fijo',
    optionB: 'Se retira',
  },
] as const

const DURATION_OPTIONS = [
  { hours: 1, label: '1h' },
  { hours: 3, label: '3h' },
  { hours: 12, label: '12h' },
  { hours: 24, label: '24h' },
] as const

const MAX_FREE_ACTIVE_BETS = 2

interface CreateBetFormProps {
  group: Group
  members?: GroupMember[]
  membersLoading?: boolean
  currentUserId?: string
  activeFreeBetsCount: number
  unresolvedBetsCount?: number
  hasSpunThisWeek: boolean
  onOpenRoulette: () => void
  onCreateBet: (input: CreateBetInput) => Promise<unknown>
  onSuccessRedirect: () => void
  onGoToFeed?: () => void
}

export function CreateBetForm({
  group,
  members = [],
  membersLoading = false,
  currentUserId,
  activeFreeBetsCount,
  unresolvedBetsCount = 0,
  hasSpunThisWeek,
  onOpenRoulette,
  onCreateBet,
  onSuccessRedirect,
  onGoToFeed,
}: CreateBetFormProps) {
  const [title, setTitle] = useState('')
  const [optionA, setOptionA] = useState('Sí')
  const [optionB, setOptionB] = useState('No')
  const [durationHours, setDurationHours] = useState<number>(3)
  const [isDaily, setIsDaily] = useState(false)
  const [vetoExpanded, setVetoExpanded] = useState(false)
  const [selectedVetoUserId, setSelectedVetoUserId] = useState<string | null>(
    null
  )
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const sortedMembers = useMemo(() => {
    return [...members].sort((a, b) => {
      const aIsSelf = Boolean(currentUserId && a.user_id === currentUserId)
      const bIsSelf = Boolean(currentUserId && b.user_id === currentUserId)
      if (aIsSelf !== bIsSelf) return aIsSelf ? 1 : -1
      return a.nickname.localeCompare(b.nickname, 'es', { sensitivity: 'base' })
    })
  }, [members, currentUserId])

  const selectedVetoMember = useMemo(() => {
    if (!selectedVetoUserId || sortedMembers.length < 2) return null
    return sortedMembers.find((m) => m.user_id === selectedVetoUserId) ?? null
  }, [selectedVetoUserId, sortedMembers])

  const handleToggleVetoMember = (memberUserId: string) => {
    setSelectedVetoUserId((prev) =>
      prev === memberUserId ? null : memberUserId
    )
  }

  const nowMs = useNow(1000)
  const isTrip = isTripGroup(group)
  const tripEnded = isTripGroupEnded(group, nowMs)

  const closePreview = useMemo(
    () => computeClosesAtForGroupBet(durationHours, nowMs, group),
    [durationHours, nowMs, group]
  )

  const isFreeLimitReached = activeFreeBetsCount >= MAX_FREE_ACTIVE_BETS
  const isBlockedByLimit = isFreeLimitReached && !isDaily

  const hasValidFields =
    title.trim().length > 0 &&
    optionA.trim().length > 0 &&
    optionB.trim().length > 0

  const canSubmit =
    hasSpunThisWeek &&
    !submitting &&
    !isBlockedByLimit &&
    !closePreview.isWeekClosed &&
    !closePreview.isTripClosed &&
    hasValidFields

  const applyTemplate = (template: BetTemplate) => {
    setTitle(template.title)
    setOptionA(template.optionA)
    setOptionB(template.optionB)
    setError(null)
  }

  const handleRandomTemplate = () => {
    const candidates = QUICK_BET_TEMPLATES.filter(
      (tpl) =>
        tpl.title !== title ||
        tpl.optionA !== optionA ||
        tpl.optionB !== optionB
    )
    const pool = candidates.length > 0 ? candidates : QUICK_BET_TEMPLATES
    const randomIndex = Math.floor(Math.random() * pool.length)
    applyTemplate(pool[randomIndex])
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!hasSpunThisWeek) {
      setError(
        isTrip
          ? 'Tira la ruleta del viaje antes de crear una apuesta.'
          : 'Tira la ruleta semanal antes de crear una apuesta.'
      )
      return
    }
    if (!canSubmit) return

    const freshClose = computeClosesAtForGroupBet(
      durationHours,
      Date.now(),
      group
    )
    if (freshClose.isTripClosed) {
      setError('Este viaje ya ha terminado y no admite nuevas apuestas.')
      return
    }
    if (freshClose.isWeekClosed) {
      setError(
        'La semana actual ya está cerrando (domingo 23:59). Inténtalo en la nueva semana.'
      )
      return
    }

    setSubmitting(true)
    setError(null)
    try {
      await onCreateBet({
        title: title.trim(),
        optionA: optionA.trim(),
        optionB: optionB.trim(),
        closesAt: freshClose.closesAt.toISOString(),
        isDaily,
        vetoedMemberIds: selectedVetoMember
          ? [selectedVetoMember.user_id]
          : [],
      })

      setTitle('')
      setOptionA('Sí')
      setOptionB('No')
      setDurationHours(3)
      setIsDaily(false)
      setSelectedVetoUserId(null)
      setVetoExpanded(false)
      onSuccessRedirect()
    } catch (err) {
      setError(errorMessage(err, 'No se pudo crear la apuesta'))
    } finally {
      setSubmitting(false)
    }
  }

  if (isTrip && tripEnded) {
    return (
      <section
        className="space-y-4"
        style={{
          paddingBottom:
            'calc(env(safe-area-inset-bottom, 0px) + var(--safe-bottom-fallback, 0px) + 1.5rem)',
        }}
      >
        <div>
          <h2 className="text-sm font-semibold uppercase tracking-wider text-zinc-400">
            Nueva apuesta
          </h2>
          <p className="text-xs text-zinc-500 mt-1">
            Grupo en Modo Viaje · {group.name}
          </p>
        </div>

        <div className="rounded-3xl bg-gradient-to-br from-sky-500/15 via-zinc-900/95 to-zinc-900 border border-sky-400/35 p-6 text-center space-y-4 shadow-lg shadow-black/30">
          <div className="w-12 h-12 rounded-2xl bg-sky-400/15 border border-sky-400/35 flex items-center justify-center mx-auto text-2xl">
            🏁
          </div>

          <div className="space-y-1.5">
            <h3 className="text-base font-black tracking-tight text-zinc-50">
              🏁 Este viaje ya ha terminado
            </h3>
            <p className="text-xs text-zinc-300 leading-relaxed max-w-xs mx-auto">
              Ya no se pueden crear nuevas apuestas en este viaje, pero aún
              podéis resolver las apuestas abiertas en el feed para cerrar el
              marcador definitivo.
            </p>
          </div>

          {unresolvedBetsCount > 0 && (
            <div className="rounded-2xl bg-amber-400/15 border border-amber-400/35 px-3.5 py-2.5 text-xs font-bold text-amber-100">
              {unresolvedBetsCount === 1
                ? 'Queda 1 apuesta abierta por resolver en el feed'
                : `Quedan ${unresolvedBetsCount} apuestas abiertas por resolver en el feed`}
            </div>
          )}

          {onGoToFeed && (
            <button
              type="button"
              onClick={onGoToFeed}
              className="w-full py-3.5 px-4 rounded-2xl bg-lime-400 hover:bg-lime-300 active:scale-[0.99] text-zinc-950 font-black text-sm tracking-wide flex items-center justify-center gap-2 transition-all shadow-[0_0_24px_rgba(163,230,53,0.28)]"
            >
              <span>Ir a las apuestas del feed</span>
              <ArrowRight className="w-4 h-4 stroke-[2.5]" />
            </button>
          )}
        </div>
      </section>
    )
  }

  if (!hasSpunThisWeek) {
    return (
      <section
        className="space-y-4"
        style={{
          paddingBottom:
            'calc(env(safe-area-inset-bottom, 0px) + var(--safe-bottom-fallback, 0px) + 1.5rem)',
        }}
      >
        <div>
          <h2 className="text-sm font-semibold uppercase tracking-wider text-zinc-400">
            Nueva apuesta
          </h2>
          <p className="text-xs text-zinc-500 mt-1">
            Lanza un reto rápido al grupo para que tus colegas se empirren.
          </p>
        </div>

        <RouletteGateCard
          isTrip={isTrip}
          description={
            isTrip
              ? 'Antes de crear tu primera apuesta del viaje, gira la ruleta del viaje para descubrir quién dicta La Sentencia.'
              : 'Antes de crear tu primera apuesta de la semana, gira la ruleta para descubrir quién dicta La Sentencia.'
          }
          onOpenRoulette={onOpenRoulette}
        />
      </section>
    )
  }

  return (
    <section
      className="space-y-4"
      style={{
        paddingBottom:
          'calc(env(safe-area-inset-bottom, 0px) + var(--safe-bottom-fallback, 0px) + 1.5rem)',
      }}
    >
      {/* Cabecera + indicador discreto anti-spam */}
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold uppercase tracking-wider text-zinc-400">
            Nueva apuesta
          </h2>
          <p className="text-xs text-zinc-500 mt-1">
            Lanza un reto rápido al grupo para que tus colegas se empirren.
          </p>
        </div>

        <span
          className={`shrink-0 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold border ${
            isFreeLimitReached
              ? 'bg-amber-400/10 border-amber-400/35 text-amber-300'
              : 'bg-zinc-900 border-zinc-800 text-zinc-400'
          }`}
        >
          Tus apuestas libres activas: {activeFreeBetsCount}/
          {MAX_FREE_ACTIVE_BETS}
        </span>
      </div>

      {/* Aviso claro si alcanzó el límite de 2 apuestas libres activas */}
      {isBlockedByLimit && (
        <div className="rounded-2xl bg-amber-400/10 border border-amber-400/30 px-3.5 py-3 flex items-start gap-2.5 text-amber-200">
          <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <div className="space-y-0.5 text-xs">
            <p className="font-bold text-amber-200">
              Límite de apuestas libres alcanzado ({activeFreeBetsCount}/
              {MAX_FREE_ACTIVE_BETS})
            </p>
            <p className="text-amber-200/80 leading-relaxed">
              Resuelve alguna de tus apuestas activas para lanzar otra apuesta
              libre, o activa el switch de{' '}
              <span className="font-semibold text-amber-100">
                Apuesta del Día
              </span>{' '}
              más abajo.
            </p>
          </div>
        </div>
      )}

      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="bg-zinc-900/90 border border-zinc-800/80 rounded-2xl p-4 space-y-4 shadow-lg shadow-black/30"
      >
        {/* Ideas rápidas */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-300">
              <Zap className="w-3.5 h-3.5 text-lime-400" />
              Ideas rápidas
            </span>
            <button
              type="button"
              disabled={submitting}
              onClick={handleRandomTemplate}
              className="shrink-0 inline-flex items-center gap-1 rounded-full bg-zinc-950 border border-lime-400/35 px-2.5 py-1 text-[11px] font-bold text-lime-300 hover:bg-lime-400/10 hover:border-lime-400/60 active:scale-95 transition-all disabled:opacity-50"
            >
              🎲 Aleatoria
            </button>
          </div>

          <div
            className="flex items-center gap-2 overflow-x-auto pb-1 -mx-1 px-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            role="group"
            aria-label="Plantillas rápidas de apuesta"
          >
            {QUICK_BET_TEMPLATES.map((tpl) => {
              const isSelected =
                title === tpl.title &&
                optionA === tpl.optionA &&
                optionB === tpl.optionB

              return (
                <button
                  key={tpl.id}
                  type="button"
                  disabled={submitting}
                  onClick={() => applyTemplate(tpl)}
                  className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold border transition-all active:scale-95 disabled:opacity-50 ${
                    isSelected
                      ? 'bg-lime-400/15 border-lime-400 text-lime-300 shadow-[0_0_12px_rgba(163,230,53,0.16)]'
                      : 'bg-zinc-950 border-zinc-800 text-zinc-300 hover:border-zinc-700 hover:text-zinc-100'
                  }`}
                >
                  {tpl.title}
                </button>
              )
            })}
          </div>
        </div>

        {/* Título */}
        <div className="space-y-1.5">
          <label
            htmlFor="bet-title"
            className="block text-xs font-semibold text-zinc-300"
          >
            Título de la apuesta
          </label>
          <textarea
            id="bet-title"
            rows={2}
            maxLength={160}
            required
            disabled={submitting}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="¿Llega Carlos tarde hoy?"
            className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-lime-400/60 resize-none disabled:opacity-50"
          />
        </div>

        {/* Opciones A y B */}
        <div className="grid grid-cols-2 gap-2.5">
          <div className="space-y-1.5">
            <label
              htmlFor="bet-option-a"
              className="block text-xs font-semibold text-lime-400"
            >
              Opción A
            </label>
            <input
              id="bet-option-a"
              type="text"
              maxLength={60}
              required
              disabled={submitting}
              value={optionA}
              onChange={(e) => setOptionA(e.target.value)}
              placeholder="Sí"
              className="w-full rounded-xl bg-zinc-950 border border-lime-400/30 px-3 py-2.5 text-sm font-semibold text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-lime-400 disabled:opacity-50"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="bet-option-b"
              className="block text-xs font-semibold text-rose-400"
            >
              Opción B
            </label>
            <input
              id="bet-option-b"
              type="text"
              maxLength={60}
              required
              disabled={submitting}
              value={optionB}
              onChange={(e) => setOptionB(e.target.value)}
              placeholder="No"
              className="w-full rounded-xl bg-zinc-950 border border-rose-500/30 px-3 py-2.5 text-sm font-semibold text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-rose-500 disabled:opacity-50"
            />
          </div>
        </div>

        {/* Duración hasta el cierre */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-zinc-300">
              Duración hasta el cierre
            </span>
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-400">
              <Clock className="w-3 h-3 text-lime-400" />
              Cierra {formatClosesAtLabel(closePreview.closesAt, nowMs)}
            </span>
          </div>

          <div className="grid grid-cols-4 gap-2">
            {DURATION_OPTIONS.map((opt) => {
              const selected = durationHours === opt.hours
              return (
                <button
                  key={opt.hours}
                  type="button"
                  disabled={submitting}
                  onClick={() => setDurationHours(opt.hours)}
                  className={`py-2.5 rounded-xl text-xs font-extrabold border transition-all ${
                    selected
                      ? 'bg-lime-400/15 border-lime-400 text-lime-300 shadow-[0_0_16px_rgba(163,230,53,0.15)]'
                      : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
                  } disabled:opacity-50`}
                >
                  {opt.label}
                </button>
              )
            })}
          </div>

          {/* Aviso suave informativo en Modo Viaje si la duración supera `trip_ends_at` */}
          {closePreview.wasClampedToTrip && closePreview.tripEndDate && (
            <div className="rounded-xl bg-sky-400/10 border border-sky-400/25 px-3 py-2 text-[11px] font-medium text-sky-200">
              ⏳ Se cerrará al acabar el viaje (
              {formatTripEndDayTime(closePreview.tripEndDate)})
            </div>
          )}

          {/* Aviso de ajuste automático por regla de cierre semanal (domingo 23:59) */}
          {closePreview.wasClampedToWeek && (
            <div className="rounded-xl bg-amber-400/10 border border-amber-400/25 px-3 py-2 flex items-start gap-2 text-[11px] text-amber-200">
              <Info className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
              <span>
                La duración seleccionada supera el fin de semana. Se ha ajustado
                automáticamente al cierre semanal:{' '}
                <strong className="text-amber-100">domingo a las 23:59</strong>.
              </span>
            </div>
          )}

          {closePreview.isWeekClosed && (
            <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-3 py-2 flex items-start gap-2 text-[11px] text-rose-300">
              <AlertCircle className="w-3.5 h-3.5 text-rose-400 shrink-0 mt-0.5" />
              <span>
                El cierre semanal (domingo 23:59) acaba de alcanzarse. Espera
                unos instantes al inicio de la nueva semana.
              </span>
            </div>
          )}
        </div>

        {/* Selector discreto/colapsable: Vetar al protagonista (máx. 1) */}
        <div
          className={`rounded-2xl border transition-all ${
            selectedVetoMember
              ? 'bg-amber-400/5 border-amber-400/35'
              : 'bg-zinc-950/70 border-zinc-800/90'
          }`}
        >
          <button
            type="button"
            disabled={submitting}
            aria-expanded={vetoExpanded}
            onClick={() => setVetoExpanded((prev) => !prev)}
            className="w-full px-3.5 py-3 flex items-center justify-between gap-2 text-left disabled:opacity-50"
          >
            <span className="text-xs font-bold text-zinc-200 truncate">
              🚫 Vetar al protagonista (opcional)
            </span>

            <span className="inline-flex items-center gap-1.5 shrink-0">
              {selectedVetoMember && (
                <span className="inline-flex items-center rounded-full bg-amber-400/15 border border-amber-400/35 px-2 py-0.5 text-[11px] font-bold text-amber-200 max-w-[120px] truncate">
                  @{selectedVetoMember.nickname.replace(/^@+/, '')}
                </span>
              )}
              <ChevronDown
                className={`w-4 h-4 text-zinc-400 transition-transform ${
                  vetoExpanded ? 'rotate-180' : ''
                }`}
              />
            </span>
          </button>

          {vetoExpanded && (
            <div className="px-3.5 pb-3 pt-0.5 border-t border-zinc-800/70">
              {membersLoading && sortedMembers.length === 0 ? (
                <div className="py-2 flex items-center gap-2 text-xs text-zinc-500">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Cargando colegas del grupo...</span>
                </div>
              ) : sortedMembers.length < 2 ? (
                <p className="pt-2 text-[11px] text-zinc-500 leading-relaxed">
                  Invita al menos a un colega más al grupo para poder vetar a un
                  protagonista.
                </p>
              ) : (
                <div
                  className="pt-2.5 flex flex-wrap gap-2"
                  role="group"
                  aria-label="Seleccionar protagonista vetado"
                >
                  {sortedMembers.map((member) => {
                    const isSelected =
                      selectedVetoMember?.user_id === member.user_id
                    const isSelf = Boolean(
                      currentUserId && member.user_id === currentUserId
                    )
                    const cleanNickname = member.nickname.replace(/^@+/, '')

                    return (
                      <button
                        key={member.user_id}
                        type="button"
                        disabled={submitting}
                        aria-pressed={isSelected}
                        onClick={() => handleToggleVetoMember(member.user_id)}
                        className={`inline-flex items-center gap-1.5 rounded-full pl-1.5 pr-2.5 py-1 text-xs font-semibold border transition-all active:scale-95 disabled:opacity-50 ${
                          isSelected
                            ? 'bg-amber-400/15 border-amber-400 text-amber-200 shadow-[0_0_12px_rgba(251,191,36,0.16)]'
                            : 'bg-zinc-900 border-zinc-800 text-zinc-300 hover:border-zinc-700 hover:text-zinc-100'
                        }`}
                      >
                        <MemberAvatar
                          nickname={member.nickname}
                          avatarUrl={member.avatar_url}
                          avatarEmoji={member.avatar_emoji}
                          size="xs"
                        />
                        <span className="truncate max-w-[130px]">
                          @{cleanNickname}
                          {isSelf ? ' (Tú)' : ''}
                        </span>
                        {isSelected && (
                          <Check className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                        )}
                      </button>
                    )
                  })}
                </div>
              )}
            </div>
          )}

          {selectedVetoMember && (
            <div className="px-3.5 pb-3 pt-1">
              <p className="rounded-xl bg-amber-400/10 border border-amber-400/25 px-3 py-2 text-[11px] font-medium text-amber-200/90 leading-relaxed">
                No podrá empirrarse, pero podrá sentenciar la apuesta y cobrará
                un 5% del bote en derechos de imagen.
              </p>
            </div>
          )}
        </div>

        {/* Switch Apuesta del Día */}
        <div
          className={`rounded-2xl border p-3.5 transition-all ${
            isDaily
              ? 'bg-amber-400/10 border-amber-400/40 shadow-[0_0_20px_rgba(251,191,36,0.1)]'
              : 'bg-zinc-950/80 border-zinc-800/90'
          }`}
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0">
              <span
                className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${
                  isDaily
                    ? 'bg-amber-400 text-zinc-950'
                    : 'bg-zinc-900 border border-zinc-800 text-amber-400'
                }`}
              >
                <Sparkles className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <p className="text-xs font-bold text-zinc-100 leading-snug">
                  Marcar como Apuesta del Día (+200 🪙 bote extra)
                </p>
                <p className="text-[11px] text-zinc-400 mt-0.5">
                  Aparecerá destacada arriba del Feed y no consume tu límite de
                  apuestas libres.
                </p>
              </div>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={isDaily}
              aria-label="Marcar como Apuesta del Día (+200 bote extra)"
              disabled={submitting}
              onClick={() => setIsDaily((prev) => !prev)}
              className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 focus:outline-none disabled:opacity-50 ${
                isDaily ? 'bg-amber-400' : 'bg-zinc-700'
              }`}
            >
              <span
                aria-hidden="true"
                className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-zinc-950 shadow transition duration-200 ${
                  isDaily ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>
        </div>

        {error && (
          <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-3.5 py-2.5 text-xs text-rose-300 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
            <span>{error}</span>
          </div>
        )}

        {/* Botón Lanzar apuesta */}
        <button
          type="submit"
          disabled={!canSubmit}
          className={`w-full py-3.5 rounded-2xl font-black text-sm tracking-wide transition-all flex items-center justify-center gap-2 disabled:opacity-45 disabled:shadow-none disabled:cursor-not-allowed ${
            isDaily
              ? 'bg-amber-400 hover:bg-amber-300 text-zinc-950 shadow-[0_0_24px_rgba(251,191,36,0.28)]'
              : 'bg-lime-400 hover:bg-lime-300 text-zinc-950 shadow-[0_0_24px_rgba(163,230,53,0.28)]'
          }`}
        >
          {submitting ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Lanzando apuesta...</span>
            </>
          ) : (
            <>
              <Rocket className="w-4 h-4" />
              <span>Lanzar apuesta</span>
            </>
          )}
        </button>
      </form>
    </section>
  )
}
