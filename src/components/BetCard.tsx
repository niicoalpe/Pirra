import { useEffect, useState } from 'react'
import {
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Coins,
  Flame,
  Gavel,
  Lock,
  MessageCircle,
  Sparkles,
  TrendingDown,
  TrendingUp,
  Trophy,
  Users,
} from 'lucide-react'
import type { EnrichedBet } from '../hooks/useGroupBets'
import {
  computeBetStats,
  formatCountdown,
  formatMultiplier,
  formatRelativeDate,
  getOptionLabel,
} from '../lib/betUtils'
import {
  REACTION_EMOJIS,
  type Bet,
  type BetOption,
  type ReactionEmoji,
} from '../types/database'
import {
  buildActiveBetWhatsAppMessage,
  shareOnWhatsApp,
} from '../lib/shareUtils'
import { celebrateWonBet } from '../lib/confetti'
import { MemberAvatar } from './MemberAvatar'
import { ShareCardButton } from './ShareCardButton'

interface BetCardProps {
  item: EnrichedBet
  groupName: string
  inviteCode: string
  currentUserId: string
  nowMs: number
  isFeaturedDaily?: boolean
  onEmpirrar: (bet: Bet, initialOption?: BetOption) => void
  onResolve: (bet: Bet) => void
  onViewProof: (bet: Bet) => void
  onToggleReaction: (betId: string, emoji: ReactionEmoji) => void
}

export function BetCard({
  item,
  groupName,
  inviteCode,
  currentUserId,
  nowMs,
  isFeaturedDaily = false,
  onEmpirrar,
  onResolve,
  onViewProof,
  onToggleReaction,
}: BetCardProps) {
  const {
    bet,
    creatorNickname,
    creatorAvatarEmoji,
    creatorAvatarUrl,
    resolverNickname,
    vetoedUserId,
    vetoedNickname,
    allMembersVoted,
    wagers,
    myWager,
    participantCount,
    reactions,
  } = item
  const [showResolvedWagers, setShowResolvedWagers] = useState(true)
  const [waCopied, setWaCopied] = useState(false)

  const handleShareActiveBet = async () => {
    const message = buildActiveBetWhatsAppMessage(bet, inviteCode)
    const result = await shareOnWhatsApp(message)
    if (result === 'copied') {
      setWaCopied(true)
      window.setTimeout(() => setWaCopied(false), 2200)
    }
  }

  const stats = computeBetStats(bet, wagers, currentUserId)
  const countdown = formatCountdown(bet.closes_at, nowMs)
  const isResolved = bet.status === 'resolved'
  const resolutionStatus = stats.resolution?.status ?? null
  const isOpenForWagering = bet.status === 'open' && !countdown.expired
  const isUnlocked = Boolean(myWager) || isResolved
  const cleanVetoedNickname = vetoedNickname
    ? vetoedNickname.replace(/^@+/, '').trim() || 'Colega'
    : null
  const isCurrentUserVetoed = Boolean(
    (vetoedUserId && vetoedUserId === currentUserId) ||
      (bet.vetoed_member_ids ?? []).includes(currentUserId)
  )
  const vetoPayout = typeof bet.veto_payout === 'number' ? bet.veto_payout : 0
  const canResolve =
    !isResolved &&
    (bet.creator_id === currentUserId ||
      bet.status === 'closed' ||
      countdown.expired ||
      allMembersVoted)

  useEffect(() => {
    if (
      isResolved &&
      (resolutionStatus === 'won' || (isCurrentUserVetoed && vetoPayout > 0))
    ) {
      celebrateWonBet(bet.id)
    }
  }, [isResolved, resolutionStatus, isCurrentUserVetoed, vetoPayout, bet.id])

  const topWagerId =
    wagers.length >= 2
      ? wagers.reduce(
          (best, current) => (current.amount > best.amount ? current : best),
          wagers[0]
        ).id
      : null

  const reactionsRow = (
    <div
      className="grid grid-cols-4 gap-2"
      role="group"
      aria-label="Reacciones a la apuesta"
    >
      {REACTION_EMOJIS.map((emoji) => {
        let count = 0
        let hasReacted = false
        for (const reaction of reactions) {
          if (reaction.emoji === emoji) {
            count += 1
            if (reaction.user_id === currentUserId) {
              hasReacted = true
            }
          }
        }

        return (
          <button
            key={emoji}
            type="button"
            aria-pressed={hasReacted}
            aria-label={`Reaccionar con ${emoji} (${count})`}
            onClick={() => onToggleReaction(bet.id, emoji)}
            className={`flex items-center justify-center gap-1.5 rounded-xl py-2 px-2 border text-xs font-bold tabular-nums active:scale-95 transition-all ${
              hasReacted
                ? 'bg-lime-400/15 border-lime-400/50 text-lime-200 shadow-[0_0_12px_rgba(163,230,53,0.16)]'
                : 'bg-zinc-950/75 border-zinc-800/90 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
            }`}
          >
            <span className="text-sm leading-none">{emoji}</span>
            <span
              className={
                hasReacted
                  ? 'text-lime-300 font-extrabold'
                  : count > 0
                    ? 'text-zinc-200'
                    : 'text-zinc-500'
              }
            >
              {count}
            </span>
          </button>
        )
      })}
    </div>
  )

  if (isResolved) {
    const winnerOption = bet.winner_option
    const winnerLabel = winnerOption
      ? getOptionLabel(bet, winnerOption)
      : 'Sin definir'

    return (
      <article className="bg-zinc-900/90 border border-zinc-800/80 rounded-2xl p-4 space-y-3.5 shadow-lg shadow-black/30">
        {/* Cabecera resuelta */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <MemberAvatar
              nickname={creatorNickname}
              avatarUrl={creatorAvatarUrl}
              avatarEmoji={creatorAvatarEmoji}
              size="md"
            />
            <div className="min-w-0">
              <p className="text-xs font-semibold text-zinc-300 truncate">
                @{creatorNickname}
                <span className="text-zinc-500 font-normal">
                  {' '}
                  · {formatRelativeDate(bet.created_at)}
                </span>
              </p>
              {resolverNickname && (
                <p className="text-[11px] font-semibold text-lime-400/90 truncate mt-0.5">
                  Sentenciada por @{resolverNickname.replace(/^@+/, '')}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {bet.is_daily && (
              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-300 bg-amber-400/10 border border-amber-400/25 px-2 py-0.5 rounded-full">
                <Sparkles className="w-2.5 h-2.5" />
                Diaria
              </span>
            )}
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-zinc-400 bg-zinc-800/90 border border-zinc-700/80 px-2 py-0.5 rounded-full">
              <CheckCircle2 className="w-3 h-3 text-lime-400" />
              Resuelta
            </span>
          </div>
        </div>

        {/* Título */}
        <h3 className="text-base font-bold text-zinc-50 leading-snug">
          {bet.title}
        </h3>

        {/* Opción ganadora */}
        <div className="rounded-xl bg-lime-400/10 border border-lime-400/35 px-3.5 py-2.5 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wider text-lime-400">
              <Trophy className="w-3 h-3" />
              Opción ganadora {winnerOption ? `(${winnerOption})` : ''}
            </span>
            <p className="text-sm font-black text-lime-200 mt-0.5 break-words">
              {winnerLabel}
            </p>
          </div>

          {winnerOption && (
            <span className="text-xs font-bold text-lime-300/80 bg-lime-400/15 px-2 py-1 rounded-lg shrink-0">
              {winnerOption === 'A' ? stats.percentA : stats.percentB}%
            </span>
          )}
        </div>

        {/* Balance del usuario en esta apuesta / Derechos de imagen */}
        {isCurrentUserVetoed ? (
          vetoPayout > 0 ? (
            <div className="rounded-xl bg-amber-400/10 border border-amber-400/35 px-3.5 py-2.5 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-black text-amber-200">
                  📸 Derechos de imagen (+{vetoPayout.toLocaleString('es-ES')} 🪙)
                </p>
                <p className="text-[11px] text-amber-200/75">
                  Bonus del 5% del bote por protagonizar la apuesta
                </p>
              </div>
            </div>
          ) : (
            <div className="rounded-xl bg-zinc-950/70 border border-zinc-800/80 px-3.5 py-2 text-xs text-zinc-500">
              Fuiste el protagonista vetado en esta apuesta
            </div>
          )
        ) : (
          stats.resolution && (
            <div>
              {stats.resolution.status === 'won' && (
                <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-3.5 py-2.5 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <TrendingUp className="w-4 h-4 text-emerald-400 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-xs font-black text-emerald-300">
                        💰 A la saca (+{stats.resolution.net.toLocaleString('es-ES')} 🪙)
                      </p>
                      <p className="text-[11px] text-emerald-300/75">
                        Apostaste {stats.resolution.staked.toLocaleString('es-ES')}{' '}
                        🪙 → Cobraste{' '}
                        {stats.resolution.payout.toLocaleString('es-ES')} 🪙
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {stats.resolution.status === 'lost' && (
                <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-3.5 py-2.5 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <TrendingDown className="w-4 h-4 text-rose-400 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-xs font-black text-rose-300">
                        💸 Palmaste ({stats.resolution.net.toLocaleString('es-ES')} 🪙)
                      </p>
                      {myWager && (
                        <p className="text-[11px] text-rose-300/75 truncate">
                          Elegiste: {getOptionLabel(bet, myWager.chosen_option)}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {stats.resolution.status === 'refunded' && (
                <div className="rounded-xl bg-zinc-800/70 border border-zinc-700/80 px-3.5 py-2.5">
                  <p className="text-xs font-bold text-zinc-200">
                    Devuelto (+0 🪙)
                  </p>
                  <p className="text-[11px] text-zinc-400">
                    Nadie acertó · Recuperaste tus{' '}
                    {stats.resolution.staked.toLocaleString('es-ES')} 🪙
                  </p>
                </div>
              )}

              {stats.resolution.status === 'did_not_participate' && (
                <div className="rounded-xl bg-zinc-950/70 border border-zinc-800/80 px-3.5 py-2 text-xs text-zinc-500">
                  No participaste en esta apuesta
                </div>
              )}
            </div>
          )
        )}

        {!isCurrentUserVetoed && vetoPayout > 0 && (
          <div className="rounded-xl bg-amber-400/5 border border-amber-400/20 px-3 py-1.5 text-[11px] font-semibold text-amber-200/90 truncate">
            📸 Derechos de imagen: +{vetoPayout.toLocaleString('es-ES')} 🪙 para @
            {cleanVetoedNickname ?? 'Colega'}
          </div>
        )}

        {/* Reacciones rápidas */}
        {reactionsRow}

        {/* Acciones resuelta: foto de prueba + compartir Story */}
        <div
          className={
            bet.proof_image_url ? 'grid grid-cols-2 gap-2' : 'block'
          }
        >
          {bet.proof_image_url && (
            <button
              type="button"
              onClick={() => onViewProof(bet)}
              className="w-full py-2.5 px-3 rounded-xl bg-zinc-800/90 hover:bg-zinc-800 border border-zinc-700/80 text-xs font-bold text-zinc-100 flex items-center justify-center gap-1.5 transition-colors"
            >
              <Camera className="w-3.5 h-3.5 text-lime-400 shrink-0" />
              <span className="truncate">Ver prueba</span>
            </button>
          )}

          <ShareCardButton
            variant="secondary"
            label="Compartir Story"
            payload={{
              kind: 'resolved-bet',
              groupName,
              title: bet.title,
              winnerLabel,
              winnerOption,
              totalPot: stats.totalPot,
              participantCount: wagers.length,
              winnerPercent: winnerOption
                ? winnerOption === 'A'
                  ? stats.percentA
                  : stats.percentB
                : undefined,
              isDaily: bet.is_daily,
              creatorNickname,
              proofImageUrl: bet.proof_image_url,
            }}
          />
        </div>

        {/* Footer resuelta + desplegable de participantes */}
        <div className="pt-2 border-t border-zinc-800/70 space-y-2">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span className="inline-flex items-center gap-1.5">
              <Coins className="w-3.5 h-3.5 text-lime-400" />
              Bote:{' '}
              <span className="font-bold text-zinc-200">
                {stats.totalPot.toLocaleString('es-ES')} 🪙
              </span>
            </span>

            {wagers.length > 0 ? (
              <button
                type="button"
                onClick={() => setShowResolvedWagers((prev) => !prev)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-zinc-400 hover:text-zinc-200 transition-colors"
              >
                <Users className="w-3.5 h-3.5" />
                <span>
                  {wagers.length}{' '}
                  {wagers.length === 1 ? 'colega' : 'colegas'}
                </span>
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform ${
                    showResolvedWagers ? 'rotate-180' : ''
                  }`}
                />
              </button>
            ) : (
              <span className="text-zinc-500">Sin participantes</span>
            )}
          </div>

          {showResolvedWagers && wagers.length > 0 && (
            <div className="space-y-1.5 pt-1">
              <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                Así se han empirrado ({wagers.length})
              </p>
              {wagers.map((w) => {
                const isWinner = w.chosen_option === bet.winner_option
                const isMe = w.user_id === currentUserId
                const isTopBettor = topWagerId === w.id
                return (
                  <div
                    key={w.id}
                    className={`flex items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-xs border ${
                      isWinner
                        ? 'bg-lime-400/5 border-lime-400/20'
                        : 'bg-zinc-950/60 border-zinc-800/70'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <MemberAvatar
                        nickname={w.nickname}
                        avatarUrl={w.avatarUrl}
                        avatarEmoji={w.avatarEmoji}
                        size="xs"
                      />
                      <span className="font-semibold text-zinc-200 truncate">
                        {w.nickname}
                        {isMe && (
                          <span className="ml-1 text-[10px] font-bold text-lime-400">
                            (Tú)
                          </span>
                        )}
                      </span>
                      {isTopBettor && (
                        <span className="inline-flex items-center gap-0.5 text-[10px] font-black text-amber-300 bg-amber-400/15 border border-amber-400/35 px-1.5 py-0.5 rounded-md shrink-0 whitespace-nowrap">
                          🦍 Va muy duro
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md truncate max-w-[115px] ${
                          w.chosen_option === 'A'
                            ? 'bg-lime-400/15 text-lime-300'
                            : 'bg-rose-500/15 text-rose-300'
                        }`}
                        title={getOptionLabel(bet, w.chosen_option)}
                      >
                        {w.chosen_option} · {getOptionLabel(bet, w.chosen_option)}
                      </span>
                      <span className="font-bold tabular-nums text-zinc-300 shrink-0">
                        {w.amount.toLocaleString('es-ES')} 🪙
                      </span>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </article>
    )
  }

  // Tarjeta de apuesta ACTIVA (incluyendo la Diaria destacada)
  const bonusLabel = `+${bet.bonus_pot > 0 ? bet.bonus_pot : 200} 🪙 Bote Extra`

  return (
    <article
      className={
        isFeaturedDaily
          ? 'relative overflow-hidden rounded-3xl p-4 space-y-3.5 bg-gradient-to-br from-amber-500/15 via-zinc-900/95 to-lime-500/10 border border-amber-400/40 shadow-[0_4px_16px_rgba(251,191,36,0.08)]'
          : 'bg-zinc-900/90 border border-zinc-800/80 rounded-2xl p-4 space-y-3.5 shadow-lg shadow-black/30'
      }
    >
      {/* Cabecera destacada para Apuesta Diaria */}
      {isFeaturedDaily && (
        <div className="flex items-center justify-between gap-2 pb-1 border-b border-amber-400/20">
          <div className="flex items-center gap-1.5">
            <span className="inline-flex items-center justify-center w-6 h-6 rounded-lg bg-amber-400 text-zinc-950">
              <Sparkles className="w-3.5 h-3.5" />
            </span>
            <span className="text-xs font-black uppercase tracking-wider text-amber-300">
              Apuesta del Día
            </span>
          </div>

          <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/20 border border-amber-300/40 px-2.5 py-1 text-[11px] font-black text-amber-200 shadow-[0_2px_8px_rgba(251,191,36,0.14)]">
            {bonusLabel}
          </span>
        </div>
      )}

      {/* Meta superior: creador + cuenta atrás */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <MemberAvatar
            nickname={creatorNickname}
            avatarUrl={creatorAvatarUrl}
            avatarEmoji={creatorAvatarEmoji}
            size="md"
          />
          <div className="min-w-0">
            <p className="text-xs font-semibold text-zinc-300 truncate">
              @{creatorNickname}
              <span className="text-zinc-500 font-normal">
                {' '}
                · {formatRelativeDate(bet.created_at)}
              </span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {bet.is_daily && !isFeaturedDaily && (
            <span className="inline-flex items-center gap-1 text-[10px] font-black text-amber-300 bg-amber-400/15 border border-amber-400/30 px-2 py-0.5 rounded-full">
              +{bet.bonus_pot || 200} 🪙
            </span>
          )}
          <span
            className={`inline-flex items-center gap-1 text-[11px] font-bold tabular-nums px-2.5 py-0.5 rounded-full border ${
              countdown.expired || bet.status !== 'open'
                ? 'bg-zinc-800/90 border-zinc-700 text-zinc-400'
                : countdown.isUrgent
                  ? 'bg-rose-500/15 border-rose-500/35 text-rose-300'
                  : isFeaturedDaily
                    ? 'bg-amber-400/15 border-amber-400/35 text-amber-200'
                    : 'bg-zinc-950/90 border-zinc-800 text-zinc-300'
            }`}
          >
            <Clock className="w-3 h-3" />
            <span>{countdown.label}</span>
          </span>
        </div>
      </div>

      {/* Título de la apuesta */}
      <h3
        className={`font-bold text-zinc-50 leading-snug ${
          isFeaturedDaily ? 'text-lg font-black tracking-tight' : 'text-base'
        }`}
      >
        {bet.title}
      </h3>

      {/* Badge discreto de protagonista vetado */}
      {cleanVetoedNickname && (
        <div className="flex">
          <span className="inline-flex items-center max-w-full rounded-full bg-amber-400/10 border border-amber-400/25 px-2.5 py-0.5 text-[11px] font-bold text-amber-200 whitespace-nowrap overflow-hidden text-ellipsis">
            🚫 Protagonista vetado: @{cleanVetoedNickname}
          </span>
        </div>
      )}

      {/* ESTADO BLOQUEADO (EFECTO BEREAL) */}
      {!isUnlocked ? (
        <div className="space-y-3">
          {/* Opciones A y B sin revelar elecciones */}
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={!isOpenForWagering || isCurrentUserVetoed}
              onClick={() => {
                if (!isCurrentUserVetoed) {
                  onEmpirrar(bet, 'A')
                }
              }}
              className="rounded-xl bg-lime-400/10 hover:bg-lime-400/15 border border-lime-400/30 px-3 py-2.5 text-left transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
            >
              <span className="block text-[10px] font-black uppercase tracking-wider text-lime-400">
                Opción A
              </span>
              <span className="block text-sm font-bold text-lime-200 mt-0.5 leading-snug break-words">
                {bet.option_a}
              </span>
            </button>

            <button
              type="button"
              disabled={!isOpenForWagering || isCurrentUserVetoed}
              onClick={() => {
                if (!isCurrentUserVetoed) {
                  onEmpirrar(bet, 'B')
                }
              }}
              className="rounded-xl bg-rose-500/10 hover:bg-rose-500/15 border border-rose-500/30 px-3 py-2.5 text-left transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
            >
              <span className="block text-[10px] font-black uppercase tracking-wider text-rose-400">
                Opción B
              </span>
              <span className="block text-sm font-bold text-rose-200 mt-0.5 leading-snug break-words">
                {bet.option_b}
              </span>
            </button>
          </div>

          {/* Bloque difuminado estilo BeReal */}
          <div className="relative rounded-2xl border border-zinc-800/80 bg-zinc-950/75 overflow-hidden px-3.5 py-3">
            {/* Contenido señuelo difuminado */}
            <div
              aria-hidden="true"
              className="blur-md select-none pointer-events-none space-y-2.5 opacity-60"
            >
              <div className="flex items-center justify-between text-xs font-bold">
                <span className="text-lime-400">62% · x1.61</span>
                <span className="text-zinc-300">Bote: 840 🪙</span>
                <span className="text-rose-400">38% · x2.63</span>
              </div>
              <div className="h-2 rounded-full bg-zinc-800 overflow-hidden flex">
                <div className="w-3/5 bg-lime-400" />
                <div className="w-2/5 bg-rose-500" />
              </div>
              <div className="space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-zinc-300">@marcos · Opción A</span>
                  <span className="text-lime-300">250 🪙</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-300">@lucia · Opción B</span>
                  <span className="text-rose-300">150 🪙</span>
                </div>
              </div>
            </div>

            {/* Mensaje visible sobre el blur */}
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-4 bg-zinc-950/35">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-zinc-900/95 border border-zinc-700/90 px-3 py-1.5 shadow-lg">
                <Lock className="w-3.5 h-3.5 text-lime-400 shrink-0" />
                <span className="text-xs font-bold text-zinc-100">
                  {isCurrentUserVetoed
                    ? 'Votos ocultos hasta que se sentencie'
                    : 'Empírrate para ver qué han elegido tus amigos'}
                </span>
              </div>
            </div>
          </div>

          {/* Pie + botón Empirrar (o aviso de veto para el protagonista) */}
          {isCurrentUserVetoed ? (
            <div className="rounded-xl bg-amber-400/10 border border-amber-400/30 px-3.5 py-2.5 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-extrabold text-amber-200">
                  🤫 Estás vetado (sabes demasiado)
                </p>
                <span className="inline-flex items-center gap-1 text-[11px] text-zinc-400 shrink-0 whitespace-nowrap">
                  <Users className="w-3.5 h-3.5 text-zinc-500" />
                  <span>
                    {participantCount}{' '}
                    {participantCount === 1 ? 'participante' : 'participantes'}
                  </span>
                </span>
              </div>
              <p className="text-[11px] text-amber-200/80 leading-snug">
                📸 Cobrarás un 5% del bote en derechos de imagen al sentenciarse
              </p>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-3 pt-1">
              <span className="inline-flex items-center gap-1.5 text-xs text-zinc-400">
                <Users className="w-3.5 h-3.5 text-zinc-500" />
                <span>
                  {participantCount}{' '}
                  {participantCount === 1 ? 'participante' : 'participantes'}
                </span>
              </span>

              {isOpenForWagering ? (
                <button
                  type="button"
                  onClick={() => onEmpirrar(bet)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-lime-400 hover:bg-lime-300 active:scale-[0.98] text-zinc-950 font-black text-xs px-4 py-2.5 transition-all shadow-[0_2px_10px_rgba(163,230,53,0.18)]"
                >
                  <Flame className="w-3.5 h-3.5" />
                  <span>Empírrate</span>
                </button>
              ) : (
                <span className="text-xs font-semibold text-zinc-500">
                  Esperando resultado
                </span>
              )}
            </div>
          )}
        </div>
      ) : (
        /* ESTADO DESBLOQUEADO (el usuario ya empirró) */
        <div className="space-y-3">
          {/* Bote total + participantes */}
          <div className="flex items-center justify-between gap-2 rounded-xl bg-zinc-950/80 border border-zinc-800/80 px-3 py-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <Coins className="w-4 h-4 text-lime-400 shrink-0" />
              <span className="text-xs text-zinc-400">Bote total:</span>
              <span className="text-sm font-black tabular-nums text-lime-400">
                {stats.totalPot.toLocaleString('es-ES')} 🪙
              </span>
              {stats.bonusPot > 0 && (
                <span className="text-[10px] font-bold text-amber-300 bg-amber-400/15 px-1.5 py-0.5 rounded-md shrink-0">
                  +{stats.bonusPot} extra
                </span>
              )}
            </div>

            <span className="inline-flex items-center gap-1 text-xs text-zinc-400 shrink-0">
              <Users className="w-3.5 h-3.5 text-zinc-500" />
              {participantCount}
            </span>
          </div>

          {/* Opciones con % y multiplicador estimado */}
          <div className="grid grid-cols-2 gap-2.5">
            <div
              className={`rounded-xl border p-3 space-y-1.5 ${
                myWager?.chosen_option === 'A'
                  ? 'bg-lime-400/15 border-lime-400 shadow-[0_2px_8px_rgba(163,230,53,0.1)]'
                  : 'bg-lime-400/5 border-lime-400/25'
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-[10px] font-black uppercase tracking-wider text-lime-400">
                  Opción A
                </span>
                {myWager?.chosen_option === 'A' && (
                  <span className="text-[10px] font-black bg-lime-400 text-zinc-950 px-1.5 py-0.5 rounded-md">
                    Tú
                  </span>
                )}
              </div>
              <p className="text-sm font-bold text-lime-100 leading-snug break-words">
                {bet.option_a}
              </p>
              <div className="flex items-baseline justify-between pt-1 border-t border-lime-400/15">
                <span className="text-xs font-extrabold tabular-nums text-lime-300">
                  {stats.percentA}%
                </span>
                <span
                  title="Multiplicador estimado actual"
                  className="text-sm font-black tabular-nums text-lime-400"
                >
                  {formatMultiplier(stats.multiplierA)}
                </span>
              </div>
            </div>

            <div
              className={`rounded-xl border p-3 space-y-1.5 ${
                myWager?.chosen_option === 'B'
                  ? 'bg-rose-500/15 border-rose-500 shadow-[0_2px_8px_rgba(244,63,94,0.1)]'
                  : 'bg-rose-500/5 border-rose-500/25'
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-[10px] font-black uppercase tracking-wider text-rose-400">
                  Opción B
                </span>
                {myWager?.chosen_option === 'B' && (
                  <span className="text-[10px] font-black bg-rose-500 text-zinc-50 px-1.5 py-0.5 rounded-md">
                    Tú
                  </span>
                )}
              </div>
              <p className="text-sm font-bold text-rose-100 leading-snug break-words">
                {bet.option_b}
              </p>
              <div className="flex items-baseline justify-between pt-1 border-t border-rose-500/15">
                <span className="text-xs font-extrabold tabular-nums text-rose-300">
                  {stats.percentB}%
                </span>
                <span
                  title="Multiplicador estimado actual"
                  className="text-sm font-black tabular-nums text-rose-400"
                >
                  {formatMultiplier(stats.multiplierB)}
                </span>
              </div>
            </div>
          </div>

          {/* Barra de proporción A vs B */}
          <div className="h-2 rounded-full bg-zinc-800 overflow-hidden flex">
            <div
              className="bg-lime-400 transition-all duration-300"
              style={{ width: `${stats.percentA}%` }}
            />
            <div
              className="bg-rose-500 transition-all duration-300"
              style={{ width: `${stats.percentB}%` }}
            />
          </div>

          {/* Resumen rápido de tu apuesta */}
          {myWager && (
            <div className="flex items-center justify-between text-xs text-zinc-400 px-0.5">
              <span>
                Tu apuesta:{' '}
                <strong className="text-zinc-100">
                  {myWager.amount.toLocaleString('es-ES')} 🪙
                </strong>
              </span>
              {stats.estimatedMyPayout !== null && (
                <span>
                  Premio est.:{' '}
                  <strong className="text-lime-400">
                    ~{stats.estimatedMyPayout.toLocaleString('es-ES')} 🪙
                  </strong>
                </span>
              )}
            </div>
          )}

          {/* Lista de participantes con voto oculto hasta que se resuelva */}
          <div className="space-y-1.5 pt-2 border-t border-zinc-800/70">
            <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">
              QUIÉN SE HA EMPIRRADO ({wagers.length})
            </p>
            <div className="space-y-1.5 max-h-48 overflow-y-auto pr-0.5">
              {wagers.map((w) => {
                const isMe = w.user_id === currentUserId
                const isTopBettor = topWagerId === w.id
                return (
                  <div
                    key={w.id}
                    className={`flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-xs border ${
                      isMe
                        ? 'bg-zinc-800/80 border-zinc-700'
                        : 'bg-zinc-950/60 border-zinc-800/70'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <MemberAvatar
                        nickname={w.nickname}
                        avatarUrl={w.avatarUrl}
                        avatarEmoji={w.avatarEmoji}
                        size="sm"
                      />
                      <span className="font-semibold text-zinc-100 truncate">
                        {w.nickname}
                        {isMe && (
                          <span className="ml-1 text-[10px] font-bold text-lime-400">
                            (Tú)
                          </span>
                        )}
                      </span>
                      {isTopBettor && (
                        <span className="inline-flex items-center gap-0.5 text-[10px] font-black text-amber-300 bg-amber-400/15 border border-amber-400/35 px-1.5 py-0.5 rounded-md shrink-0 whitespace-nowrap">
                          🦍 Va muy duro
                        </span>
                      )}
                    </div>

                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-zinc-400 bg-zinc-900/90 border border-zinc-800 px-2 py-0.5 rounded-md shrink-0">
                      🔒 Voto oculto
                    </span>
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      )}

      {/* Reacciones rápidas en apuestas activas */}
      {reactionsRow}

      {/* Acciones secundarias de apuesta activa: Picar por WhatsApp + Resolver */}
      {(isOpenForWagering || canResolve) && (
        <div
          className={`pt-2 border-t border-zinc-800/70 ${
            isOpenForWagering && canResolve ? 'grid grid-cols-2 gap-2' : 'block'
          }`}
        >
          {isOpenForWagering && (
            <button
              type="button"
              onClick={() => void handleShareActiveBet()}
              className="w-full py-2 px-3 rounded-xl bg-emerald-500/10 hover:bg-emerald-500/15 active:scale-[0.99] border border-emerald-500/25 text-xs font-bold text-emerald-300 flex items-center justify-center gap-1.5 transition-all"
            >
              {waCopied ? (
                <>
                  <Check className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">Copiado</span>
                </>
              ) : (
                <>
                  <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">Picar al grupo</span>
                </>
              )}
            </button>
          )}

          {canResolve && (
            <button
              type="button"
              onClick={() => onResolve(bet)}
              className="w-full py-2 px-3 rounded-xl bg-amber-400/15 hover:bg-amber-400/20 active:scale-[0.99] border border-amber-400/35 text-xs font-extrabold text-amber-200 flex items-center justify-center gap-1.5 transition-all"
            >
              <Gavel className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span className="truncate">Resolver apuesta</span>
            </button>
          )}
        </div>
      )}
    </article>
  )
}
