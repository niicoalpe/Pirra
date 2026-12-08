import { AlertTriangle, ArrowRight, CheckCircle2, Coins, Handshake, Loader2 } from 'lucide-react'
import type { Group, GroupMember } from '../types/database'
import { MemberAvatar } from './MemberAvatar'

interface TripEndedBannerProps {
  group: Group
  members: GroupMember[]
  loadingMembers?: boolean
  unresolvedBetsCount: number
  onGoToUnresolved?: () => void
}

export function TripEndedBanner({
  group,
  members,
  loadingMembers = false,
  unresolvedBetsCount,
  onGoToUnresolved,
}: TripEndedBannerProps) {
  const leader = members[0] ?? null
  const loser = members.length >= 2 ? members[members.length - 1] : null
  const hasPendingBets = unresolvedBetsCount > 0

  const pendingBetsText =
    unresolvedBetsCount === 1
      ? 'Queda 1 apuesta por resolver para cerrar el marcador definitivo'
      : `Quedan ${unresolvedBetsCount} apuestas por resolver para cerrar el marcador definitivo`

  return (
    <div
      role="region"
      aria-label="Resumen de fin de viaje"
      className="rounded-3xl bg-gradient-to-br from-sky-500/15 via-zinc-900/95 to-amber-500/10 border border-sky-400/40 p-4 space-y-3.5 shadow-[0_6px_24px_rgba(0,0,0,0.35)]"
    >
      {/* Cabecera */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2 min-w-0">
          <h3 className="text-base font-black tracking-tight text-zinc-50">
            🏁 ¡Viaje terminado!
          </h3>
        </div>

        <span
          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider shrink-0 ${
            hasPendingBets
              ? 'bg-amber-400/15 border-amber-400/40 text-amber-200'
              : 'bg-lime-400/15 border-lime-400/40 text-lime-300'
          }`}
        >
          {hasPendingBets ? (
            <span>Marcador provisional</span>
          ) : (
            <>
              <CheckCircle2 className="w-3 h-3 text-lime-400" />
              <span>Marcador definitivo</span>
            </>
          )}
        </span>
      </div>

      {/* Ganador (1º) y Castigo (último) */}
      {loadingMembers && members.length === 0 ? (
        <div className="rounded-2xl bg-zinc-950/75 border border-zinc-800/80 p-4 flex items-center justify-center gap-2 text-xs text-zinc-400">
          <Loader2 className="w-4 h-4 text-sky-400 animate-spin" />
          <span>Calculando podio del viaje...</span>
        </div>
      ) : leader ? (
        <div className="space-y-2.5">
          <div
            className={
              loser ? 'grid grid-cols-2 gap-2.5' : 'grid grid-cols-1 gap-2.5'
            }
          >
            {/* 1º Ganador */}
            <div className="rounded-2xl bg-lime-400/10 border border-lime-400/30 p-3 space-y-2 min-w-0">
              <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wider text-lime-300 whitespace-nowrap">
                👑 Capo (1º)
              </span>
              <div className="flex items-center gap-2 min-w-0">
                <MemberAvatar
                  nickname={leader.nickname}
                  avatarUrl={leader.avatar_url}
                  avatarEmoji={leader.avatar_emoji}
                  size="sm"
                />
                <div className="min-w-0">
                  <p className="text-xs font-black text-zinc-50 truncate">
                    @{leader.nickname}
                  </p>
                  <p className="text-[11px] font-extrabold text-lime-300 tabular-nums inline-flex items-center gap-1">
                    <Coins className="w-3 h-3 text-lime-400 shrink-0" />
                    <span>{leader.balance.toLocaleString('es-ES')}</span>
                  </p>
                </div>
              </div>
            </div>

            {/* Último · Castigo */}
            {loser && (
              <div className="rounded-2xl bg-rose-500/10 border border-rose-500/30 p-3 space-y-2 min-w-0">
                <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wider text-rose-300 whitespace-nowrap">
                  🍺 Paga-rondas (último)
                </span>
                <div className="flex items-center gap-2 min-w-0">
                  <MemberAvatar
                    nickname={loser.nickname}
                    avatarUrl={loser.avatar_url}
                    avatarEmoji={loser.avatar_emoji}
                    size="sm"
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-black text-zinc-50 truncate">
                      @{loser.nickname}
                    </p>
                    <p className="text-[11px] font-extrabold text-rose-300 tabular-nums inline-flex items-center gap-1">
                      <Coins className="w-3 h-3 text-rose-400 shrink-0" />
                      <span>{loser.balance.toLocaleString('es-ES')}</span>
                    </p>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Pacto / castigo a cumplir */}
          {loser && (
            <div className="rounded-xl bg-zinc-950/80 border border-zinc-800/90 px-3 py-2 flex items-start gap-2">
              <Handshake className="w-3.5 h-3.5 text-lime-400 shrink-0 mt-0.5" />
              <p className="text-xs text-zinc-300 leading-snug break-words">
                <span className="font-bold text-rose-300">
                  @{loser.nickname}
                </span>{' '}
                cumple La Sentencia:{' '}
                <span className="font-bold text-zinc-100">
                  {group.weekly_stake}
                </span>
              </p>
            </div>
          )}
        </div>
      ) : null}

      {/* Aviso de apuestas abiertas pendientes de resolver */}
      {hasPendingBets &&
        (onGoToUnresolved ? (
          <button
            type="button"
            onClick={onGoToUnresolved}
            className="w-full rounded-2xl bg-amber-400/15 hover:bg-amber-400/20 border border-amber-400/40 px-3.5 py-2.5 flex items-center justify-between gap-2.5 text-left transition-colors"
          >
            <div className="flex items-start gap-2 min-w-0">
              <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
              <span className="text-xs font-bold text-amber-100 leading-snug">
                {pendingBetsText}
              </span>
            </div>
            <ArrowRight className="w-4 h-4 text-amber-300 shrink-0" />
          </button>
        ) : (
          <div className="rounded-2xl bg-amber-400/15 border border-amber-400/40 px-3.5 py-2.5 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
            <p className="text-xs font-bold text-amber-100 leading-snug">
              {pendingBetsText}
            </p>
          </div>
        ))}
    </div>
  )
}
