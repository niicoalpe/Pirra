import { useEffect, useMemo, useState } from 'react'
import {
  AlertCircle,
  Check,
  Download,
  Flame,
  HelpCircle,
  Loader2,
  MessageCircle,
  Plus,
  RefreshCw,
  Sparkles,
  Trophy,
  X,
} from 'lucide-react'
import { type EnrichedBet, useNow } from '../hooks/useGroupBets'
import {
  getOptionLabel,
  isTripGroup,
  isTripGroupEnded,
} from '../lib/betUtils'
import { isIosDevice } from '../lib/pushNotifications'
import { buildWhatsAppShareMessage, shareOnWhatsApp } from '../lib/shareUtils'
import type {
  Bet,
  BetOption,
  Group,
  GroupMember,
  ReactionEmoji,
  Wager,
} from '../types/database'
import { BetCard } from './BetCard'
import { EmpirrarModal } from './EmpirrarModal'
import { ProofImageModal } from './ProofImageModal'
import { PushPromptBanner } from './PushPromptBanner'
import { ResolveBetModal } from './ResolveBetModal'
import { TripEndedBanner } from './TripEndedBanner'

type FeedSubTab = 'activas' | 'resueltas'

const INSTALL_BANNER_DISMISS_KEY = 'pirra_install_banner_dismissed'

interface BetsFeedProps {
  bets: EnrichedBet[]
  group: Group
  rankingMembers: GroupMember[]
  rankingLoading?: boolean
  memberCount: number | null
  loading: boolean
  refreshing: boolean
  error: string | null
  userId: string
  userBalance: number
  hasSpunThisWeek: boolean
  onOpenRoulette: () => void
  onRefetch: () => Promise<void>
  onPlaceWager: (
    betId: string,
    option: BetOption,
    amount: number
  ) => Promise<Wager>
  onResolveBet: (
    betId: string,
    winnerOption: BetOption,
    proofFile?: File | null
  ) => Promise<Bet>
  onToggleReaction: (betId: string, emoji: ReactionEmoji) => Promise<void>
  onBalanceChanged: () => Promise<void>
  onToast?: (message: string) => void
  onGoToCreate?: () => void
  onOpenHowItWorks?: () => void
  canInstallApp?: boolean
  onInstallApp?: () => void
}

export function BetsFeed({
  bets,
  group,
  rankingMembers,
  rankingLoading = false,
  memberCount,
  loading,
  refreshing,
  error,
  userId,
  userBalance,
  hasSpunThisWeek,
  onOpenRoulette,
  onRefetch,
  onPlaceWager,
  onResolveBet,
  onToggleReaction,
  onBalanceChanged,
  onToast,
  onGoToCreate,
  onOpenHowItWorks,
  canInstallApp = false,
  onInstallApp,
}: BetsFeedProps) {
  const nowMs = useNow(1000)
  const isTrip = isTripGroup(group)
  const tripEnded = isTripGroupEnded(group, nowMs)
  const unresolvedBetsCount = useMemo(
    () => bets.filter((item) => item.bet.status !== 'resolved').length,
    [bets]
  )

  const [installBannerDismissed, setInstallBannerDismissed] = useState<boolean>(
    () => {
      try {
        return sessionStorage.getItem(INSTALL_BANNER_DISMISS_KEY) === '1'
      } catch {
        return false
      }
    }
  )

  const handleDismissInstallBanner = () => {
    setInstallBannerDismissed(true)
    try {
      sessionStorage.setItem(INSTALL_BANNER_DISMISS_KEY, '1')
    } catch {
      // Ignorar si sessionStorage no está disponible
    }
  }

  const [subTab, setSubTab] = useState<FeedSubTab>(() => {
    if (typeof window === 'undefined') return 'activas'
    const params = new URLSearchParams(window.location.search)
    return params.get('tab') === 'resueltas' ? 'resueltas' : 'activas'
  })

  useEffect(() => {
    if (typeof window === 'undefined') return
    const url = new URL(window.location.href)
    if (url.searchParams.get('tab') === 'resueltas') {
      url.searchParams.delete('tab')
      const nextSearch = url.searchParams.toString()
      const nextUrl =
        url.pathname + (nextSearch ? `?${nextSearch}` : '') + url.hash
      window.history.replaceState(window.history.state, '', nextUrl)
    }
  }, [])
  const [inviteCopied, setInviteCopied] = useState(false)
  const [modalState, setModalState] = useState<{
    bet: Bet
    initialOption: BetOption
  } | null>(null)
  const [resolveTargetBet, setResolveTargetBet] = useState<Bet | null>(null)
  const [proofBet, setProofBet] = useState<Bet | null>(null)

  // 1. Apuesta diaria más reciente que esté abierta (status = 'open' y no expirada)
  const featuredDailyBet = useMemo(() => {
    return (
      bets.find(
        (item) =>
          item.bet.is_daily &&
          item.bet.status === 'open' &&
          new Date(item.bet.closes_at).getTime() > nowMs
      ) ?? null
    )
  }, [bets, nowMs])

  // 2. Resto de apuestas separadas en Activas y Resueltas
  const { activeBets, resolvedBets } = useMemo(() => {
    const active = []
    const resolved = []

    for (const item of bets) {
      if (featuredDailyBet && item.bet.id === featuredDailyBet.bet.id) {
        continue
      }
      if (item.bet.status === 'resolved') {
        resolved.push(item)
      } else {
        active.push(item)
      }
    }

    return { activeBets: active, resolvedBets: resolved }
  }, [bets, featuredDailyBet])

  const handleOpenEmpirrar = (bet: Bet, initialOption: BetOption = 'A') => {
    if ((bet.vetoed_member_ids ?? []).includes(userId)) {
      return
    }
    setModalState({ bet, initialOption })
  }

  const handleConfirmWager = async (
    betId: string,
    option: BetOption,
    amount: number
  ) => {
    if (!hasSpunThisWeek) {
      onToast?.(
        isTrip
          ? '🎡 Tira la ruleta del viaje primero'
          : '🎡 Tira la ruleta semanal primero'
      )
      return
    }
    await onPlaceWager(betId, option, amount)
    onToast?.('🔥 ¡Empirrado!')
    await onBalanceChanged()
  }

  const handleConfirmResolve = async (
    betId: string,
    winnerOption: BetOption,
    proofFile: File | null
  ) => {
    await onResolveBet(betId, winnerOption, proofFile)
    onToast?.('⚖️ ¡Bote repartido!')
    await onBalanceChanged()
  }

  const handleInviteWhatsApp = async () => {
    const message = buildWhatsAppShareMessage(group)
    const result = await shareOnWhatsApp(message)
    if (result === 'copied') {
      setInviteCopied(true)
      window.setTimeout(() => setInviteCopied(false), 2200)
    }
  }

  if (loading) {
    return (
      <section className="space-y-4">
        <div className="flex flex-col items-center justify-center py-16 gap-3 text-zinc-400">
          <Loader2 className="w-6 h-6 text-lime-400 animate-spin" />
          <p className="text-xs font-medium">Montando la timba...</p>
        </div>
      </section>
    )
  }

  if (error) {
    return (
      <section className="rounded-2xl bg-rose-500/10 border border-rose-500/25 p-4 space-y-3">
        <div className="flex items-start gap-2.5 text-rose-300">
          <AlertCircle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="text-sm font-bold">Error al cargar las apuestas</p>
            <p className="text-xs text-rose-300/80">{error}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void onRefetch()}
          className="inline-flex items-center gap-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 px-3.5 py-2 text-xs font-bold text-zinc-100 transition-colors"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Reintentar</span>
        </button>
      </section>
    )
  }

  const displayedBets = subTab === 'activas' ? activeBets : resolvedBets

  return (
    <section className="space-y-4">
      {/* Banner destacado cuando el viaje ha terminado */}
      {tripEnded && (
        <TripEndedBanner
          group={group}
          members={rankingMembers}
          loadingMembers={rankingLoading}
          unresolvedBetsCount={unresolvedBetsCount}
          onGoToUnresolved={
            subTab === 'resueltas' && unresolvedBetsCount > 0
              ? () => setSubTab('activas')
              : undefined
          }
        />
      )}

      {/* Banner discreto para activar avisos Web Push */}
      <PushPromptBanner userId={userId} />

      {/* Píldora discreta para instalar Pirra como app */}
      {canInstallApp &&
        onInstallApp &&
        !installBannerDismissed &&
        !isIosDevice() && (
        <div className="rounded-full bg-zinc-900/90 border border-lime-400/30 pl-3.5 pr-1.5 py-1.5 flex items-center justify-between gap-2 shadow-sm">
          <button
            type="button"
            onClick={onInstallApp}
            className="flex-1 min-w-0 flex items-center gap-2 text-left group"
          >
            <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-lime-400/15 text-lime-400 shrink-0 group-hover:bg-lime-400/25 transition-colors">
              <Download className="w-3.5 h-3.5" />
            </span>
            <span className="text-xs font-bold text-zinc-100 truncate">
              Instalar Pirra
            </span>
            <span className="ml-auto rounded-full bg-lime-400 group-hover:bg-lime-300 text-zinc-950 font-black text-[11px] px-2.5 py-1 transition-colors shrink-0">
              Instalar app
            </span>
          </button>

          <button
            type="button"
            onClick={handleDismissInstallBanner}
            aria-label="Ocultar aviso de instalación"
            className="text-zinc-500 hover:text-zinc-300 p-1 rounded-full transition-colors shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 1. Apuesta Diaria destacada arriba de todo */}
      {featuredDailyBet && (
        <BetCard
          item={featuredDailyBet}
          groupName={group.name}
          inviteCode={group.invite_code}
          currentUserId={userId}
          nowMs={nowMs}
          isFeaturedDaily
          onEmpirrar={handleOpenEmpirrar}
          onResolve={setResolveTargetBet}
          onViewProof={setProofBet}
          onToggleReaction={(betId, emoji) => {
            void onToggleReaction(betId, emoji)
          }}
        />
      )}

      {/* 2. Sub-pestañas Activas / Resueltas + botón recargar */}
      <div className="flex items-center justify-between gap-2">
        <div
          role="tablist"
          aria-label="Filtrar apuestas"
          className="inline-flex items-center rounded-xl bg-zinc-900 border border-zinc-800/90 p-1 gap-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'activas'}
            onClick={() => setSubTab('activas')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${
              subTab === 'activas'
                ? 'bg-lime-400 text-zinc-950 shadow-sm'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <span>Activas</span>
            <span
              className={`text-[10px] font-black px-1.5 py-0.2 rounded-full ${
                subTab === 'activas'
                  ? 'bg-zinc-950/15 text-zinc-950'
                  : 'bg-zinc-800 text-zinc-400'
              }`}
            >
              {activeBets.length}
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'resueltas'}
            onClick={() => setSubTab('resueltas')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${
              subTab === 'resueltas'
                ? 'bg-lime-400 text-zinc-950 shadow-sm'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <span>Resueltas</span>
            <span
              className={`text-[10px] font-black px-1.5 py-0.2 rounded-full ${
                subTab === 'resueltas'
                  ? 'bg-zinc-950/15 text-zinc-950'
                  : 'bg-zinc-800 text-zinc-400'
              }`}
            >
              {resolvedBets.length}
            </span>
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          {isTrip && (
            <span className="inline-flex items-center rounded-full bg-sky-400/15 border border-sky-400/35 px-2 py-1 text-[10px] font-extrabold text-sky-300 leading-none">
              ✈️ Viaje
            </span>
          )}
          <button
            type="button"
            onClick={() => void onRefetch()}
            disabled={refreshing}
            aria-label="Actualizar apuestas"
            title="Actualizar apuestas"
            className="w-8 h-8 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-400 hover:text-zinc-200 flex items-center justify-center transition-colors disabled:opacity-50"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin text-lime-400' : ''}`}
            />
          </button>
        </div>
      </div>

      {/* Lista de tarjetas o estado vacío */}
      {bets.length === 0 &&
      memberCount === 1 &&
      subTab === 'activas' &&
      !tripEnded ? (
        <div className="rounded-2xl bg-gradient-to-br from-lime-400/10 via-zinc-900/95 to-zinc-900 border border-lime-400/30 p-5 space-y-4 shadow-lg shadow-black/30">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-lime-400/15 border border-lime-400/35 flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5 text-lime-400" />
            </div>
            <div className="space-y-1">
              <h3 className="text-sm font-black text-zinc-50">
                ¡Tu grupo ya está listo!
              </h3>
              <p className="text-xs text-zinc-400 leading-relaxed">
                De momento estás solo en{' '}
                <span className="font-semibold text-zinc-200">{group.name}</span>.
                Arranca en 2 pasos rápidos:
              </p>
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="rounded-xl bg-zinc-950/80 border border-zinc-800/90 p-3.5 space-y-2.5">
              <p className="text-xs font-bold text-zinc-100">
                1. Pasa el enlace por WhatsApp
              </p>
              <button
                type="button"
                onClick={() => void handleInviteWhatsApp()}
                className="w-full py-2.5 px-3.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 active:scale-[0.99] text-zinc-950 font-black text-xs flex items-center justify-center gap-2 transition-all shadow-[0_2px_10px_rgba(16,185,129,0.16)]"
              >
                {inviteCopied ? (
                  <>
                    <Check className="w-4 h-4 stroke-[2.5]" />
                    <span>¡Invitación copiada!</span>
                  </>
                ) : (
                  <>
                    <MessageCircle className="w-4 h-4 stroke-[2.5]" />
                    <span>Invitar colegas por WhatsApp</span>
                  </>
                )}
              </button>
            </div>

            <div className="rounded-xl bg-zinc-950/80 border border-zinc-800/90 p-3.5 space-y-2.5">
              <p className="text-xs font-bold text-zinc-100">
                2. Lanza la primera apuesta
              </p>
              {onGoToCreate && (
                <button
                  type="button"
                  onClick={onGoToCreate}
                  className="w-full py-2.5 px-3.5 rounded-xl bg-lime-400 hover:bg-lime-300 active:scale-[0.99] text-zinc-950 font-black text-xs flex items-center justify-center gap-1.5 transition-all shadow-[0_2px_10px_rgba(163,230,53,0.16)]"
                >
                  <Plus className="w-4 h-4 stroke-[2.5]" />
                  <span>Crear primera apuesta</span>
                </button>
              )}
            </div>
          </div>

          {onOpenHowItWorks && (
            <div className="pt-0.5 flex justify-center">
              <button
                type="button"
                onClick={onOpenHowItWorks}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-400 hover:text-lime-400 transition-colors"
              >
                <HelpCircle className="w-3.5 h-3.5" />
                <span>¿Cómo funciona?</span>
              </button>
            </div>
          )}
        </div>
      ) : displayedBets.length === 0 ? (
        <div className="rounded-2xl bg-zinc-900/60 border border-zinc-800/70 px-5 py-10 text-center space-y-3">
          <div className="w-11 h-11 rounded-2xl bg-zinc-800/90 border border-zinc-700/80 flex items-center justify-center mx-auto text-zinc-400">
            {subTab === 'activas' ? (
              <Flame className="w-5 h-5 text-lime-400" />
            ) : (
              <Trophy className="w-5 h-5 text-amber-400" />
            )}
          </div>
          <div className="space-y-1">
            <p className="text-sm font-bold text-zinc-200">
              {subTab === 'activas'
                ? tripEnded
                  ? 'No quedan apuestas abiertas por resolver'
                  : featuredDailyBet
                    ? 'No hay más apuestas activas'
                    : 'No hay apuestas activas todavía'
                : 'Aún no hay apuestas resueltas'}
            </p>
            <p className="text-xs text-zinc-500 max-w-xs mx-auto">
              {subTab === 'activas'
                ? tripEnded
                  ? 'Todas las apuestas del viaje están cerradas. Revisa la pestaña de Resueltas o el Ranking final.'
                  : 'Esto está más muerto que un lunes. Suelta una apuesta.'
                : 'Cuando se resuelvan las apuestas del grupo aparecerán aquí con el ganador y la foto de prueba.'}
            </p>
          </div>

          {subTab === 'activas' && !tripEnded && onGoToCreate && (
            <button
              type="button"
              onClick={onGoToCreate}
              className="inline-flex items-center gap-1.5 rounded-xl bg-lime-400 hover:bg-lime-300 text-zinc-950 font-black text-xs px-4 py-2.5 transition-colors"
            >
              <Plus className="w-4 h-4 stroke-[2.5]" />
              <span>Crear apuesta</span>
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {displayedBets.map((item) => (
            <BetCard
              key={item.bet.id}
              item={item}
              groupName={group.name}
              inviteCode={group.invite_code}
              currentUserId={userId}
              nowMs={nowMs}
              onEmpirrar={handleOpenEmpirrar}
              onResolve={setResolveTargetBet}
              onViewProof={setProofBet}
              onToggleReaction={(betId, emoji) => {
                void onToggleReaction(betId, emoji)
              }}
            />
          ))}
        </div>
      )}

      {/* Modal / Bottom-sheet Empirrar */}
      {modalState && (
        <EmpirrarModal
          bet={modalState.bet}
          initialOption={modalState.initialOption}
          balance={userBalance}
          hasSpunThisWeek={hasSpunThisWeek}
          isTrip={isTrip}
          onOpenRoulette={onOpenRoulette}
          onClose={() => setModalState(null)}
          onConfirm={handleConfirmWager}
        />
      )}

      {/* Modal Resolver Apuesta */}
      {resolveTargetBet && (
        <ResolveBetModal
          bet={resolveTargetBet}
          onClose={() => setResolveTargetBet(null)}
          onConfirm={handleConfirmResolve}
        />
      )}

      {/* Lightbox Foto de Prueba */}
      {proofBet && proofBet.proof_image_url && (
        <ProofImageModal
          title={proofBet.title}
          winnerLabel={
            proofBet.winner_option
              ? getOptionLabel(proofBet, proofBet.winner_option)
              : 'Ganador'
          }
          imageUrl={proofBet.proof_image_url}
          onClose={() => setProofBet(null)}
        />
      )}
    </section>
  )
}
