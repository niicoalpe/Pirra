import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertCircle,
  Check,
  Clock,
  Coins,
  Dices,
  Handshake,
  History,
  LifeBuoy,
  Loader2,
  MessageCircle,
  Pencil,
  RefreshCw,
  Trophy,
  X,
} from 'lucide-react'
import { useNow } from '../hooks/useGroupBets'
import {
  formatCountdown,
  formatTripRemainingCountdown,
  getCurrentWeekSundayLimit,
  isTripGroup,
  isTripGroupEnded,
} from '../lib/betUtils'
import { useRouletteSpunThisWeek } from '../lib/rouletteStorage'
import {
  buildWhatsAppShareMessage,
  shareOnWhatsApp,
} from '../lib/shareUtils'
import type { Group, GroupMember, WeeklyHistory } from '../types/database'
import { MemberAvatar } from './MemberAvatar'
import { ShareCardButton } from './ShareCardButton'
import { TripEndedBanner } from './TripEndedBanner'
import { errorMessage } from '../lib/errors'

const RESCUE_COOLDOWN_MS = 24 * 60 * 60 * 1000

interface RankingTabProps {
  group: Group
  currentMember: GroupMember
  members: GroupMember[]
  history: WeeklyHistory[]
  unresolvedBetsCount?: number
  loading: boolean
  refreshing: boolean
  error: string | null
  onRefetch: () => Promise<void>
  onUpdateStake: (stake: string) => Promise<Group>
  onClaimRescue: () => Promise<GroupMember>
  onMembershipChanged: () => Promise<void>
  stakeChooserUserId?: string | null
  stakeChooserNickname?: string | null
  stakeLocked?: boolean
  onOpenRoulette?: () => void
  onGoToActiveBets?: () => void
}

function formatCooldownRemaining(remainingMs: number): string {
  const totalSeconds = Math.max(0, Math.ceil(remainingMs / 1000))
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60
  const pad2 = (n: number) => String(n).padStart(2, '0')
  return `${pad2(hours)}h ${pad2(minutes)}m ${pad2(seconds)}s`
}

function formatWeekLabel(weekStartIso: string): string {
  const date = new Date(weekStartIso)
  if (!Number.isFinite(date.getTime())) return 'Semana anterior'
  return `Semana del ${date.toLocaleDateString('es-ES', {
    day: 'numeric',
    month: 'short',
  })}`
}

export function RankingTab({
  group,
  currentMember,
  members,
  history,
  unresolvedBetsCount = 0,
  loading,
  refreshing,
  error,
  onRefetch,
  onUpdateStake,
  onClaimRescue,
  onMembershipChanged,
  stakeChooserUserId,
  stakeChooserNickname,
  stakeLocked,
  onOpenRoulette,
  onGoToActiveBets,
}: RankingTabProps) {
  const nowMs = useNow(1000)
  const isTrip = isTripGroup(group)
  const tripEnded = isTripGroupEnded(group, nowMs)

  const [editingStake, setEditingStake] = useState(false)
  const [stakeDraft, setStakeDraft] = useState(group.weekly_stake)
  const [savingStake, setSavingStake] = useState(false)
  const [stakeError, setStakeError] = useState<string | null>(null)

  const [claimingRescue, setClaimingRescue] = useState(false)
  const [rescueError, setRescueError] = useState<string | null>(null)

  const [shareFeedback, setShareFeedback] = useState<string | null>(null)
  const shareTimeoutRef = useRef<number | null>(null)

  useEffect(() => {
    return () => {
      if (shareTimeoutRef.current !== null) {
        window.clearTimeout(shareTimeoutRef.current)
      }
    }
  }, [])

  const sundayCountdown = useMemo(() => {
    const sundayLimit = getCurrentWeekSundayLimit(nowMs)
    return formatCountdown(sundayLimit.toISOString(), nowMs)
  }, [nowMs])

  const tripCountdown = useMemo(() => {
    if (!isTrip || !group.trip_ends_at) return null
    return formatTripRemainingCountdown(group.trip_ends_at, nowMs)
  }, [isTrip, group.trip_ends_at, nowMs])

  const effectiveCurrentMember = useMemo(
    () =>
      members.find((m) => m.user_id === currentMember.user_id) ?? currentMember,
    [members, currentMember]
  )

  const rescueCooldownMs = useMemo(() => {
    if (!effectiveCurrentMember.last_rescue_at) return 0
    const lastMs = new Date(effectiveCurrentMember.last_rescue_at).getTime()
    if (!Number.isFinite(lastMs)) return 0
    return Math.max(0, lastMs + RESCUE_COOLDOWN_MS - nowMs)
  }, [effectiveCurrentMember.last_rescue_at, nowMs])

  const isBankrupt = effectiveCurrentMember.balance === 0
  const leader = members[0] ?? null
  const ruined = members.length >= 2 ? members[members.length - 1] : null

  const chooserMember = useMemo(() => {
    if (stakeChooserUserId) {
      const found = members.find((m) => m.user_id === stakeChooserUserId)
      if (found) return found
    }
    if (stakeChooserNickname) {
      const byName = members.find(
        (m) => m.nickname.toLowerCase() === stakeChooserNickname.toLowerCase()
      )
      if (byName) return byName
    }
    return null
  }, [members, stakeChooserUserId, stakeChooserNickname])

  const chooserDisplayName =
    chooserMember?.nickname ?? stakeChooserNickname ?? null
  const hasOfficialChooser = Boolean(stakeChooserUserId || chooserDisplayName)
  const { hasSpunThisWeek } = useRouletteSpunThisWeek(
    group.id,
    group.current_week_start,
    currentMember.user_id,
    group.mode
  )
  const isStakeLocked = stakeLocked ?? Boolean(group.stake_locked)
  const canCurrentUserEditStake = Boolean(
    hasSpunThisWeek &&
      !isStakeLocked &&
      stakeChooserUserId &&
      stakeChooserUserId === currentMember.user_id
  )

  const handleStartEditStake = () => {
    setStakeDraft(group.weekly_stake)
    setStakeError(null)
    setEditingStake(true)
  }

  const handleCancelEditStake = () => {
    setStakeDraft(group.weekly_stake)
    setStakeError(null)
    setEditingStake(false)
  }

  const handleSaveStake = async () => {
    const trimmed = stakeDraft.trim()
    if (!trimmed) {
      setStakeError(
        isTrip
          ? 'El pacto del viaje no puede estar vacío'
          : 'El pacto semanal no puede estar vacío'
      )
      return
    }
    if (trimmed.length > 100) {
      setStakeError('Máximo 100 caracteres')
      return
    }

    setSavingStake(true)
    setStakeError(null)
    try {
      await onUpdateStake(trimmed)
      await onMembershipChanged()
      setEditingStake(false)
    } catch (err) {
      setStakeError(
        errorMessage(
          err,
          isTrip
            ? 'No se pudo actualizar el pacto del viaje'
            : 'No se pudo actualizar el pacto semanal'
        )
      )
    } finally {
      setSavingStake(false)
    }
  }

  const handleClaimRescue = async () => {
    setClaimingRescue(true)
    setRescueError(null)
    try {
      await onClaimRescue()
      await onMembershipChanged()
    } catch (err) {
      setRescueError(
        errorMessage(err, 'No se pudo reclamar el rescate diario')
      )
    } finally {
      setClaimingRescue(false)
    }
  }

  const handleShareWhatsApp = async () => {
    const message = buildWhatsAppShareMessage(
      group,
      leader ? { nickname: leader.nickname, balance: leader.balance } : null
    )
    const result = await shareOnWhatsApp(message)

    setShareFeedback(
      result === 'copied'
        ? 'Mensaje copiado al portapapeles'
        : 'Abriendo WhatsApp...'
    )
    if (shareTimeoutRef.current !== null) {
      window.clearTimeout(shareTimeoutRef.current)
    }
    shareTimeoutRef.current = window.setTimeout(() => {
      setShareFeedback(null)
    }, 2500)
  }

  const activeCountdown = tripCountdown ?? sundayCountdown
  const countdownText = tripCountdown
    ? tripCountdown.label
    : sundayCountdown.expired
      ? 'Cierre semanal'
      : `Cierra en ${sundayCountdown.label}`

  return (
    <section className="space-y-4">
      {/* Banner destacado cuando el viaje ha terminado */}
      {tripEnded && (
        <TripEndedBanner
          group={group}
          members={members}
          loadingMembers={loading}
          unresolvedBetsCount={unresolvedBetsCount}
          onGoToUnresolved={onGoToActiveBets}
        />
      )}

      {/* Cabecera: título + cuenta atrás semanal o de viaje */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-1.5 min-w-0">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-zinc-400">
            ¿Quién manda aquí?
          </h2>
          {isTrip && (
            <span className="inline-flex items-center rounded-full bg-sky-400/15 border border-sky-400/35 px-2 py-0.5 text-[10px] font-extrabold text-sky-300 leading-none shrink-0">
              ✈️ Viaje
            </span>
          )}
          <button
            type="button"
            onClick={() => void onRefetch()}
            disabled={refreshing || loading}
            aria-label="Actualizar ranking"
            className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-200 hover:bg-zinc-900 transition-colors disabled:opacity-40"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin text-lime-400' : ''}`}
            />
          </button>
        </div>

        <div
          title={
            isTrip
              ? 'Tiempo restante del viaje'
              : 'Cierre de la temporada semanal (domingo 23:59)'
          }
          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold tabular-nums ${
            activeCountdown.expired
              ? 'bg-zinc-900 border-zinc-800 text-zinc-400'
              : activeCountdown.isUrgent
                ? 'bg-rose-500/10 border-rose-500/30 text-rose-300'
                : isTrip
                  ? 'bg-sky-500/10 border-sky-400/30 text-sky-200'
                  : 'bg-zinc-900 border-zinc-800 text-zinc-300'
          }`}
        >
          <Clock
            className={`w-3 h-3 shrink-0 ${
              isTrip ? 'text-sky-400' : 'text-lime-400'
            }`}
          />
          <span>{countdownText}</span>
        </div>
      </div>

      {/* Tarjeta destacada: El Pacto Semanal / del Viaje */}
      <div className="rounded-2xl bg-zinc-900 border border-lime-400/25 p-4 shadow-lg shadow-black/30">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-lime-400/15 border border-lime-400/30 flex items-center justify-center shrink-0">
              <Handshake className="w-4 h-4 text-lime-400" />
            </div>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-lime-400">
                {isTrip ? 'La Sentencia del viaje' : 'La Sentencia de esta semana'}
              </p>
              <p className="text-[11px] text-zinc-500">
                {isTrip
                  ? 'Lo que se juega el último al acabar el viaje'
                  : 'Lo que se juega el último al cerrar el domingo'}
              </p>
            </div>
          </div>

          {isStakeLocked ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-zinc-950 border border-zinc-800 px-2.5 py-1 text-[11px] font-bold text-zinc-300 shrink-0 whitespace-nowrap">
              🔒 Sentencia fijada
            </span>
          ) : (
            !editingStake &&
            canCurrentUserEditStake && (
              <button
                type="button"
                onClick={handleStartEditStake}
                aria-label="Editar pacto semanal"
                title="Editar pacto semanal"
                className="p-1.5 rounded-lg text-zinc-400 hover:text-lime-300 hover:bg-zinc-800/80 transition-colors shrink-0"
              >
                <Pencil className="w-3.5 h-3.5" />
              </button>
            )
          )}
        </div>

        {editingStake && canCurrentUserEditStake ? (
          <div className="mt-3 space-y-2">
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={stakeDraft}
                onChange={(e) => setStakeDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    void handleSaveStake()
                  } else if (e.key === 'Escape') {
                    handleCancelEditStake()
                  }
                }}
                maxLength={100}
                autoFocus
                placeholder="Ej: El último paga la ronda 🍻"
                className="flex-1 min-w-0 rounded-xl bg-zinc-950/90 border border-zinc-700 focus:border-lime-400 focus:outline-none px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-600"
              />
              <button
                type="button"
                onClick={() => void handleSaveStake()}
                disabled={savingStake}
                aria-label="Guardar pacto semanal"
                className="p-2 rounded-xl bg-lime-400 text-zinc-950 hover:bg-lime-300 transition-colors disabled:opacity-50 shrink-0"
              >
                {savingStake ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Check className="w-4 h-4 stroke-[2.5]" />
                )}
              </button>
              <button
                type="button"
                onClick={handleCancelEditStake}
                disabled={savingStake}
                aria-label="Cancelar edición"
                className="p-2 rounded-xl bg-zinc-800 text-zinc-300 hover:bg-zinc-700 transition-colors disabled:opacity-50 shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {stakeError && (
              <p className="text-xs text-rose-400 font-medium">{stakeError}</p>
            )}
          </div>
        ) : (
          <>
            <p className="mt-3 text-base font-bold text-zinc-100 leading-snug break-words">
              {group.weekly_stake}
            </p>

            {hasOfficialChooser &&
              (hasSpunThisWeek && chooserDisplayName ? (
                <div className="mt-2.5 inline-flex items-center gap-1.5 rounded-full bg-zinc-950/85 border border-lime-400/30 px-2.5 py-1 text-[11px] font-bold text-lime-300">
                  {chooserMember && (
                    <MemberAvatar
                      nickname={chooserMember.nickname}
                      avatarUrl={chooserMember.avatar_url}
                      avatarEmoji={chooserMember.avatar_emoji}
                      size="xs"
                    />
                  )}
                  <span className="truncate max-w-[220px]">
                    Dicta La Sentencia: @{chooserDisplayName}
                  </span>
                </div>
              ) : !hasSpunThisWeek ? (
                <div className="mt-2.5 inline-flex items-center gap-1.5 rounded-full bg-amber-400/10 border border-amber-400/35 px-2.5 py-1 text-[11px] font-bold text-amber-300">
                  <span>🎁 ¡Ya hay ganador! Tira la ruleta para descubrirlo</span>
                </div>
              ) : null)}

            {onOpenRoulette && (
              <div className="mt-3.5 pt-3 border-t border-zinc-800/80 flex items-center justify-between gap-2">
                <p className="text-[11px] text-zinc-400">
                  ¿Sortear quién dicta La Sentencia?
                </p>
                <button
                  type="button"
                  onClick={onOpenRoulette}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-lime-400 hover:bg-lime-300 active:scale-[0.99] text-zinc-950 font-black text-xs px-3 py-2 transition-all shrink-0"
                >
                  <Dices className="w-3.5 h-3.5 stroke-[2.5]" />
                  <span>
                    {isTrip ? 'Ruleta del viaje' : 'Ruleta de La Sentencia'}
                  </span>
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {/* Banner de Rescate por Bancarrota (oculto si el viaje ya terminó) */}
      {isBankrupt && !tripEnded && (
        <div className="rounded-2xl bg-gradient-to-r from-amber-500/15 via-rose-500/10 to-amber-500/15 border border-amber-400/40 p-4 space-y-3">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-amber-400/20 border border-amber-400/40 flex items-center justify-center shrink-0">
              <LifeBuoy className="w-5 h-5 text-amber-300" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-extrabold text-amber-200">
                ¡Estás en bancarrota (0 🪙)!
              </p>
              <p className="text-xs text-zinc-300 mt-0.5">
                {rescueCooldownMs > 0
                  ? `Ya pediste limosna hoy. Podrás volver a pedir +150 🪙 en ${formatCooldownRemaining(rescueCooldownMs)}.`
                  : 'Pide limosna diaria (+150 🪙 gratis) para seguir apostando.'}
              </p>
            </div>
          </div>

          {rescueError && (
            <p className="text-xs text-rose-400 font-medium">{rescueError}</p>
          )}

          {rescueCooldownMs > 0 ? (
            <div className="w-full rounded-xl bg-zinc-950/70 border border-zinc-800 px-3 py-2 text-center text-xs font-bold text-zinc-400 tabular-nums">
              Disponible en {formatCooldownRemaining(rescueCooldownMs)}
            </div>
          ) : (
            <button
              type="button"
              onClick={() => void handleClaimRescue()}
              disabled={claimingRescue}
              className="w-full rounded-xl bg-amber-400 hover:bg-amber-300 text-zinc-950 font-black text-sm py-2.5 px-4 flex items-center justify-center gap-2 transition-colors disabled:opacity-60 shadow-[0_0_20px_rgba(251,191,36,0.25)]"
            >
              {claimingRescue ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Reclamando...</span>
                </>
              ) : (
                <span>Pedir limosna</span>
              )}
            </button>
          )}
        </div>
      )}

      {/* Lista de jugadores */}
      {loading ? (
        <div className="rounded-2xl bg-zinc-900/80 border border-zinc-800/80 p-8 flex flex-col items-center justify-center gap-2.5">
          <Loader2 className="w-5 h-5 text-lime-400 animate-spin" />
          <p className="text-xs text-zinc-500">Montando la timba...</p>
        </div>
      ) : error ? (
        <div className="rounded-2xl bg-rose-500/10 border border-rose-500/30 p-4 flex items-start gap-3">
          <AlertCircle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
          <div className="flex-1 min-w-0 space-y-2">
            <p className="text-xs text-rose-300 font-medium">{error}</p>
            <button
              type="button"
              onClick={() => void onRefetch()}
              className="text-xs font-bold text-rose-200 underline underline-offset-2 hover:text-white"
            >
              Reintentar
            </button>
          </div>
        </div>
      ) : members.length === 0 ? (
        <div className="rounded-2xl bg-zinc-900/80 border border-zinc-800/80 p-8 text-center space-y-2">
          <Trophy className="w-7 h-7 text-zinc-600 mx-auto" />
          <p className="text-sm font-semibold text-zinc-300">
            Aún no hay jugadores en el ranking
          </p>
          <p className="text-xs text-zinc-500">
            Invita a tus colegas por WhatsApp para empezar la semana.
          </p>
        </div>
      ) : (
        <div className="bg-zinc-900/90 border border-zinc-800/80 rounded-2xl divide-y divide-zinc-800/70 overflow-hidden">
          {members.map((member, index) => {
            const pos = index + 1
            const isLeader = pos === 1
            const isRuined = members.length >= 2 && pos === members.length
            const isMe = member.user_id === currentMember.user_id

            return (
              <div
                key={member.id}
                className={`flex items-center justify-between gap-3 px-4 py-3.5 transition-colors ${
                  isMe
                    ? 'bg-lime-400/10 border-l-2 border-l-lime-400'
                    : ''
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-black shrink-0 ${
                      isLeader
                        ? 'bg-lime-400 text-zinc-950'
                        : isRuined
                          ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                          : 'bg-zinc-800 text-zinc-300'
                    }`}
                  >
                    {pos}
                  </span>

                  <MemberAvatar
                    nickname={member.nickname}
                    avatarUrl={member.avatar_url}
                    avatarEmoji={member.avatar_emoji}
                    size="md"
                  />

                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <p className="text-sm font-bold text-zinc-100 truncate">
                        @{member.nickname}
                      </p>

                      {isMe && (
                        <span className="inline-flex items-center rounded-md bg-lime-400/20 border border-lime-400/40 px-1.5 py-0.5 text-[10px] font-extrabold text-lime-300">
                          Tú
                        </span>
                      )}

                      {isLeader && (
                        <span className="inline-flex items-center rounded-md bg-amber-400/15 border border-amber-400/35 px-1.5 py-0.5 text-[10px] font-bold text-amber-300 whitespace-nowrap shrink-0">
                          👑 Capo
                        </span>
                      )}

                      {isRuined && (
                        <span className="inline-flex items-center rounded-md bg-rose-500/15 border border-rose-500/35 px-1.5 py-0.5 text-[10px] font-bold text-rose-300 whitespace-nowrap shrink-0">
                          🍺 Paga-rondas
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <Coins
                    className={`w-3.5 h-3.5 ${
                      member.balance === 0 ? 'text-rose-400' : 'text-lime-400'
                    }`}
                  />
                  <span
                    className={`text-sm font-extrabold tabular-nums ${
                      member.balance === 0
                        ? 'text-rose-400'
                        : isLeader
                          ? 'text-lime-400'
                          : 'text-zinc-100'
                    }`}
                  >
                    {member.balance.toLocaleString('es-ES')}
                  </span>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Botones de compartir: Tarjeta Story PNG + WhatsApp */}
      <div className="space-y-2.5">
        <ShareCardButton
          variant="primary"
          label="Compartir podio (Story)"
          disabled={members.length === 0}
          payload={{
            kind: 'weekly-podium',
            groupName: group.name,
            weeklyStake: group.weekly_stake,
            leader: leader
              ? { nickname: leader.nickname, balance: leader.balance }
              : null,
            ruined: ruined
              ? { nickname: ruined.nickname, balance: ruined.balance }
              : null,
            totalMembers: members.length,
            isTrip,
            weekLabel: isTrip
              ? tripEnded
                ? 'Podio final del viaje'
                : 'Ranking del viaje'
              : undefined,
          }}
        />

        <button
          type="button"
          onClick={() => void handleShareWhatsApp()}
          className="w-full rounded-2xl bg-[#25D366] hover:bg-[#22c35e] text-zinc-950 font-black text-sm py-3 px-4 flex items-center justify-center gap-2 transition-colors shadow-[0_0_20px_rgba(37,211,102,0.2)]"
        >
          <MessageCircle className="w-4 h-4 fill-zinc-950/15" />
          <span>Compartir en WhatsApp</span>
        </button>
        {shareFeedback && (
          <p className="text-center text-xs font-medium text-lime-400">
            {shareFeedback}
          </p>
        )}
      </div>

      {/* Historial de semanas anteriores */}
      {history.length > 0 && (
        <div className="space-y-2.5 pt-2">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-zinc-400" />
            <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-400">
              Semanas anteriores
            </h3>
          </div>

          <div className="space-y-2">
            {history.map((item) => (
              <div
                key={item.id}
                className="rounded-2xl bg-zinc-900/70 border border-zinc-800/80 p-3.5 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                    {formatWeekLabel(item.week_start)}
                  </p>
                  <ShareCardButton
                    variant="compact"
                    label="Story"
                    payload={{
                      kind: 'weekly-podium',
                      groupName: group.name,
                      weeklyStake: group.weekly_stake,
                      leader: {
                        nickname: item.winner_nickname,
                        balance: item.winner_balance,
                      },
                      ruined: {
                        nickname: item.loser_nickname,
                        balance: item.loser_balance,
                      },
                      weekLabel: formatWeekLabel(item.week_start),
                    }}
                  />
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded-xl bg-lime-400/10 border border-lime-400/20 px-2.5 py-2">
                    <p className="text-[10px] font-bold text-lime-400 whitespace-nowrap">
                      👑 Capo
                    </p>
                    <p className="font-bold text-zinc-100 truncate mt-0.5">
                      @{item.winner_nickname}
                    </p>
                    <p className="text-[11px] text-lime-300 font-semibold tabular-nums">
                      {item.winner_balance.toLocaleString('es-ES')} 🪙
                    </p>
                  </div>

                  <div className="rounded-xl bg-rose-500/10 border border-rose-500/20 px-2.5 py-2">
                    <p className="text-[10px] font-bold text-rose-400 whitespace-nowrap">
                      🍺 Paga-rondas
                    </p>
                    <p className="font-bold text-zinc-100 truncate mt-0.5">
                      @{item.loser_nickname}
                    </p>
                    <p className="text-[11px] text-rose-300 font-semibold tabular-nums">
                      {item.loser_balance.toLocaleString('es-ES')} 🪙
                    </p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  )
}
