import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Flame, Plus, Trophy, Loader2 } from 'lucide-react'
import { usePirraSession } from './hooks/usePirraSession'
import { type CreateBetInput, useGroupBets } from './hooks/useGroupBets'
import { useGroupRanking } from './hooks/useGroupRanking'
import { usePwaInstall } from './hooks/usePwaInstall'
import { usePwaUpdate } from './hooks/usePwaUpdate'
import { useRouletteSpunThisWeek } from './lib/rouletteStorage'
import type { BetOption } from './types/database'
import { AuthScreen } from './components/AuthScreen'
import { GroupOnboarding } from './components/GroupOnboarding'
import { Header } from './components/Header'
import { BetsFeed } from './components/BetsFeed'
import { CreateBetForm } from './components/CreateBetForm'
import { RankingTab } from './components/RankingTab'
import { Toast } from './components/Toast'
import { EditProfileModal } from './components/EditProfileModal'
import { DeleteGroupModal, LeaveGroupModal } from './components/GroupActionModals'
import { HowItWorksModal } from './components/HowItWorksModal'
import { IosInstallModal } from './components/IosInstallModal'
import { PasswordRecoveryModal } from './components/PasswordRecoveryModal'
import { PunishmentRouletteModal } from './components/PunishmentRouletteModal'
import { PwaUpdateBanner } from './components/PwaUpdateBanner'

type Tab = 'apuestas' | 'crear' | 'ranking'

export function App() {
  const {
    user,
    authLoading,
    groupsLoading,
    groupsError,
    memberships,
    activeMembership,
    pendingJoinCode,
    passwordRecoveryPending,
    selectGroup,
    createGroup,
    joinGroup,
    dismissPendingJoin,
    clearPasswordRecovery,
    signOut,
    refreshMemberships,
    updateMemberProfile,
    leaveGroup,
    deleteGroup,
  } = usePirraSession()

  const { canInstall, showIosModal, closeIosModal, promptInstall } =
    usePwaInstall()
  const {
    updateAvailable: pwaUpdateAvailable,
    updating: pwaUpdating,
    applyUpdate: applyPwaUpdate,
  } = usePwaUpdate()

  const [activeTab, setActiveTab] = useState<Tab>(() => {
    if (typeof window === 'undefined') return 'apuestas'
    const params = new URLSearchParams(window.location.search)
    return params.get('tab') === 'ranking' ? 'ranking' : 'apuestas'
  })
  const [showGroupModal, setShowGroupModal] = useState(false)
  const [showEditProfileModal, setShowEditProfileModal] = useState(false)
  const [showHowItWorksModal, setShowHowItWorksModal] = useState(false)
  const [showRouletteModal, setShowRouletteModal] = useState(false)
  const [showLeaveGroupModal, setShowLeaveGroupModal] = useState(false)
  const [showDeleteGroupModal, setShowDeleteGroupModal] = useState(false)
  const [toast, setToast] = useState<{ id: number; message: string } | null>(
    null
  )
  const toastTimerRef = useRef<number | null>(null)

  useEffect(() => {
    if (typeof window === 'undefined') return
    const url = new URL(window.location.href)
    if (url.searchParams.get('tab') === 'ranking') {
      url.searchParams.delete('tab')
      const nextSearch = url.searchParams.toString()
      const nextUrl =
        url.pathname + (nextSearch ? `?${nextSearch}` : '') + url.hash
      window.history.replaceState(window.history.state, '', nextUrl)
    }
  }, [])

  const showToast = useCallback((message: string) => {
    navigator.vibrate?.(20)
    setToast({ id: Date.now(), message })
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current)
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null)
      toastTimerRef.current = null
    }, 2600)
  }, [])

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current)
      }
    }
  }, [])

  const rawFullName = user?.user_metadata?.full_name
  const suggestedNickname =
    typeof rawFullName === 'string'
      ? (rawFullName.trim().split(/\s+/)[0]?.slice(0, 24) ?? '')
      : ''

  const serverStakeLocked =
    activeMembership && 'stake_locked' in activeMembership.group
      ? Boolean(activeMembership.group.stake_locked)
      : null

  const {
    members: rankingMembers,
    history: weeklyHistory,
    loading: rankingLoading,
    refreshing: rankingRefreshing,
    error: rankingError,
    localChooser,
    stakeLocked,
    refetch: refetchRanking,
    updateGroupStake,
    spinGroupStakeChooser,
    claimDailyRescue,
  } = useGroupRanking(
    activeMembership?.group.id ?? null,
    activeMembership?.group.current_week_start ?? null,
    activeMembership?.member.nickname ?? null,
    serverStakeLocked,
    activeMembership?.group.mode ?? null,
    activeMembership?.member.id ?? null
  )

  const handleBalanceChanged = useCallback(async () => {
    await Promise.all([refreshMemberships(), refetchRanking()])
  }, [refreshMemberships, refetchRanking])

  const handleRealtimeBetResolved = useCallback(() => {
    void handleBalanceChanged()
  }, [handleBalanceChanged])

  const handleReactionError = useCallback(() => {
    showToast('No se pudo guardar tu reacci\u00f3n. Revisa tu conexi\u00f3n.')
  }, [showToast])

  const {
    bets,
    activeFreeBetsCount,
    loading: betsLoading,
    refreshing: betsRefreshing,
    error: betsError,
    refetch: refetchBets,
    placeWager,
    createBet,
    resolveBet,
    toggleReaction,
  } = useGroupBets(
    activeMembership?.group.id ?? null,
    user?.id ?? null,
    handleRealtimeBetResolved,
    handleReactionError,
    activeMembership?.member.nickname ?? null,
    activeMembership?.member.id ?? null
  )

  const isActiveGroupTrip = activeMembership?.group.mode === 'trip'

  const unresolvedBetsCount = useMemo(
    () => bets.filter((item) => item.bet.status !== 'resolved').length,
    [bets]
  )

  const { hasSpunThisWeek } = useRouletteSpunThisWeek(
    activeMembership?.group.id ?? '',
    activeMembership?.group.current_week_start ?? null,
    user?.id ?? '',
    activeMembership?.group.mode ?? null
  )

  const handlePlaceWager = useCallback(
    async (betId: string, option: BetOption, amount: number) => {
      if (!hasSpunThisWeek) {
        throw new Error(
          isActiveGroupTrip
            ? 'Tira la ruleta del viaje antes de empirrarte.'
            : 'Tira la ruleta semanal antes de empirrarte.'
        )
      }
      return placeWager(betId, option, amount)
    },
    [hasSpunThisWeek, isActiveGroupTrip, placeWager]
  )

  const handleCreateBet = useCallback(
    async (input: CreateBetInput) => {
      if (!hasSpunThisWeek) {
        throw new Error(
          isActiveGroupTrip
            ? 'Tira la ruleta del viaje antes de crear una apuesta.'
            : 'Tira la ruleta semanal antes de crear una apuesta.'
        )
      }
      return createBet(input)
    },
    [hasSpunThisWeek, isActiveGroupTrip, createBet]
  )

  if (authLoading || (user && groupsLoading && memberships.length === 0)) {
    return (
      <div className="min-h-dvh bg-[#09090b] text-zinc-100 flex flex-col items-center justify-center gap-3">
        <img
          src="/favicon.svg"
          alt="Pirra"
          className="w-12 h-12 rounded-2xl shrink-0"
        />
        <Loader2 className="w-5 h-5 text-lime-400 animate-spin" />
      </div>
    )
  }

  if (!user) {
    return (
      <div className="min-h-dvh bg-[#09090b] text-zinc-100 flex flex-col">
        <PwaUpdateBanner
          visible={pwaUpdateAvailable}
          updating={pwaUpdating}
          onUpdate={() => {
            void applyPwaUpdate()
          }}
          withSafeAreaTop
        />
        <AuthScreen pendingJoinCode={pendingJoinCode} />
      </div>
    )
  }

  if (!activeMembership && groupsError) {
    return (
      <div className="min-h-dvh bg-[#09090b] text-zinc-100 flex flex-col items-center justify-center gap-4 px-6 text-center">
        <img
          src="/favicon.svg"
          alt="Pirra"
          className="w-12 h-12 rounded-2xl shrink-0"
        />
        <p className="text-sm text-zinc-300 max-w-xs">{groupsError}</p>
        <button
          type="button"
          onClick={() => {
            void refreshMemberships()
          }}
          disabled={groupsLoading}
          className="inline-flex items-center gap-2 rounded-xl bg-lime-400 text-zinc-950 font-bold text-sm px-5 py-2.5 disabled:opacity-60"
        >
          {groupsLoading && <Loader2 className="w-4 h-4 animate-spin" />}
          Reintentar
        </button>
        <button
          type="button"
          onClick={() => {
            void signOut()
          }}
          className="text-xs text-zinc-500 underline"
        >
          Cerrar sesión
        </button>
      </div>
    )
  }

  if (!activeMembership) {
    return (
      <div className="min-h-dvh bg-[#09090b] text-zinc-100 flex flex-col">
        <Toast message={toast?.message ?? null} toastKey={toast?.id} />
        <PwaUpdateBanner
          visible={pwaUpdateAvailable}
          updating={pwaUpdating}
          onUpdate={() => {
            void applyPwaUpdate()
          }}
          withSafeAreaTop
        />
        <GroupOnboarding
          initialInviteCode={pendingJoinCode}
          defaultNickname={suggestedNickname}
          userEmail={user.email}
          onCreateGroup={createGroup}
          onJoinGroup={joinGroup}
          onSignOut={signOut}
        />
        {passwordRecoveryPending && (
          <PasswordRecoveryModal
            onSuccess={() => {
              clearPasswordRecovery()
              showToast('✅ Contraseña actualizada')
            }}
            onClose={clearPasswordRecovery}
          />
        )}
      </div>
    )
  }

  const alreadyInPendingGroup =
    Boolean(pendingJoinCode) &&
    memberships.some(
      (m) => m.group.invite_code.toUpperCase() === pendingJoinCode
    )

  const serverHasChooserField =
    'stake_chooser_user_id' in activeMembership.group
  const effectiveChooserUserId = serverHasChooserField
    ? (activeMembership.group.stake_chooser_user_id ?? null)
    : (localChooser?.userId ?? null)
  const effectiveChooserNickname = serverHasChooserField
    ? (activeMembership.group.stake_chooser_nickname ??
      (activeMembership.group.stake_chooser_user_id
        ? (localChooser?.nickname ?? null)
        : null))
    : (localChooser?.nickname ?? null)

  const handleOpenRoulette = () => {
    setShowRouletteModal(true)
    if (!rankingLoading) {
      void refetchRanking()
    }
    void refreshMemberships()
  }

  const isGroupLeader = activeMembership.group.created_by === user.id

  return (
    <div className="min-h-dvh bg-[#09090b] text-zinc-100">
      <Toast message={toast?.message ?? null} toastKey={toast?.id} />
      <div className="max-w-md mx-auto min-h-dvh flex flex-col relative border-x border-zinc-900/80 bg-[#09090b]">
        {/* Cabecera */}
        <Header
          activeMembership={activeMembership}
          memberships={memberships}
          onSelectGroup={selectGroup}
          onOpenGroupModal={() => setShowGroupModal(true)}
          onOpenEditProfile={() => setShowEditProfileModal(true)}
          onOpenRoulette={handleOpenRoulette}
          onOpenHowItWorks={() => setShowHowItWorksModal(true)}
          canInstallApp={canInstall}
          onInstallApp={() => {
            void promptInstall()
          }}
          onToast={showToast}
          isGroupLeader={isGroupLeader}
          onMenuOpen={() => {
            void refreshMemberships()
          }}
          onOpenLeaveGroup={() => setShowLeaveGroupModal(true)}
          onOpenDeleteGroup={() => setShowDeleteGroupModal(true)}
          onSignOut={signOut}
        />

        <PwaUpdateBanner
          visible={pwaUpdateAvailable}
          updating={pwaUpdating}
          onUpdate={() => {
            void applyPwaUpdate()
          }}
        />

        {/* Contenido principal */}
        <main
          className="flex-1 px-4 pt-4 space-y-4"
          style={{
            paddingBottom:
              'calc(env(safe-area-inset-bottom, 0px) + var(--safe-bottom-fallback, 0px) + 7rem)',
          }}
        >
          {activeTab === 'apuestas' && (
            <BetsFeed
              bets={bets}
              group={activeMembership.group}
              rankingMembers={rankingMembers}
              rankingLoading={rankingLoading}
              memberCount={rankingLoading ? null : rankingMembers.length}
              loading={betsLoading}
              refreshing={betsRefreshing}
              error={betsError}
              userId={user.id}
              userBalance={activeMembership.member.balance}
              hasSpunThisWeek={hasSpunThisWeek}
              onOpenRoulette={handleOpenRoulette}
              onRefetch={refetchBets}
              onPlaceWager={handlePlaceWager}
              onResolveBet={resolveBet}
              onToggleReaction={toggleReaction}
              onBalanceChanged={handleBalanceChanged}
              onToast={showToast}
              onGoToCreate={() => setActiveTab('crear')}
              onOpenHowItWorks={() => setShowHowItWorksModal(true)}
              canInstallApp={canInstall}
              onInstallApp={() => {
                void promptInstall()
              }}
            />
          )}

          {activeTab === 'crear' && (
            <CreateBetForm
              group={activeMembership.group}
              members={rankingMembers}
              membersLoading={rankingLoading}
              currentUserId={user.id}
              activeFreeBetsCount={activeFreeBetsCount}
              unresolvedBetsCount={unresolvedBetsCount}
              hasSpunThisWeek={hasSpunThisWeek}
              onOpenRoulette={handleOpenRoulette}
              onCreateBet={handleCreateBet}
              onGoToFeed={() => setActiveTab('apuestas')}
              onSuccessRedirect={() => {
                showToast('🚀 ¡Apuesta lanzada!')
                setActiveTab('apuestas')
              }}
            />
          )}

          {activeTab === 'ranking' && (
            <RankingTab
              group={activeMembership.group}
              currentMember={activeMembership.member}
              members={rankingMembers}
              history={weeklyHistory}
              unresolvedBetsCount={unresolvedBetsCount}
              loading={rankingLoading}
              refreshing={rankingRefreshing}
              error={rankingError}
              onRefetch={refetchRanking}
              onUpdateStake={updateGroupStake}
              onClaimRescue={claimDailyRescue}
              onMembershipChanged={refreshMemberships}
              stakeChooserUserId={effectiveChooserUserId}
              stakeChooserNickname={effectiveChooserNickname}
              stakeLocked={stakeLocked}
              onOpenRoulette={handleOpenRoulette}
              onGoToActiveBets={() => setActiveTab('apuestas')}
            />
          )}
        </main>

        {/* Barra de navegación inferior fija */}
        <nav
          aria-label="Navegación principal"
          className="fixed bottom-0 inset-x-0 mx-auto w-full max-w-md z-30 bg-zinc-950/90 backdrop-blur-xl border-t border-zinc-800/80 px-6 pt-2"
          style={{
            paddingBottom:
              'calc(env(safe-area-inset-bottom, 0px) + var(--safe-bottom-fallback, 0px) + 0.75rem)',
          }}
        >
          <div className="grid grid-cols-3 items-center">
            <button
              type="button"
              onClick={() => setActiveTab('apuestas')}
              className={`flex flex-col items-center gap-1 py-1 text-xs font-semibold transition-colors ${
                activeTab === 'apuestas'
                  ? 'text-lime-400'
                  : 'text-zinc-500 hover:text-zinc-300'
              }`}
            >
              <Flame className="w-5 h-5" />
              <span>Apuestas</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('crear')}
              className="flex flex-col items-center gap-1 py-0.5 text-xs font-semibold"
            >
              <span
                className={`w-11 h-11 rounded-2xl flex items-center justify-center transition-all ${
                  activeTab === 'crear'
                    ? 'bg-lime-400 text-zinc-950 shadow-[0_2px_12px_rgba(163,230,53,0.28)]'
                    : 'bg-zinc-900 text-zinc-100 border border-zinc-700 hover:border-lime-400/50'
                }`}
              >
                <Plus className="w-5 h-5 stroke-[2.5]" />
              </span>
              <span
                className={
                  activeTab === 'crear' ? 'text-lime-400' : 'text-zinc-500'
                }
              >
                Crear
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab('ranking')
                void refetchRanking()
              }}
              className={`flex flex-col items-center gap-1 py-1 text-xs font-semibold transition-colors ${
                activeTab === 'ranking'
                  ? 'text-lime-400'
                  : 'text-zinc-500 hover:text-zinc-300'
              }`}
            >
              <Trophy className="w-5 h-5" />
              <span>Ranking</span>
            </button>
          </div>
        </nav>
      </div>

      {(showGroupModal ||
        (pendingJoinCode && !groupsLoading && !alreadyInPendingGroup)) && (
        <GroupOnboarding
          isModal
          initialInviteCode={pendingJoinCode}
          defaultNickname={suggestedNickname}
          onCreateGroup={createGroup}
          onJoinGroup={joinGroup}
          onClose={() => {
            setShowGroupModal(false)
            dismissPendingJoin()
          }}
        />
      )}

      {passwordRecoveryPending && (
        <PasswordRecoveryModal
          onSuccess={() => {
            clearPasswordRecovery()
            showToast('✅ Contraseña actualizada')
          }}
          onClose={clearPasswordRecovery}
        />
      )}

      {showEditProfileModal && (
        <EditProfileModal
          groupName={activeMembership.group.name}
          member={activeMembership.member}
          onClose={() => setShowEditProfileModal(false)}
          onSave={async (nickname, avatarEmoji, avatarUrl) => {
            await updateMemberProfile(
              activeMembership.group.id,
              nickname,
              avatarEmoji,
              avatarUrl
            )
            await Promise.all([refetchRanking(), refetchBets()])
            showToast('✅ Perfil actualizado')
          }}
        />
      )}

      {showHowItWorksModal && (
        <HowItWorksModal onClose={() => setShowHowItWorksModal(false)} />
      )}

      {showLeaveGroupModal && (
        <LeaveGroupModal
          group={activeMembership.group}
          currentUserId={user.id}
          initialMemberCount={rankingLoading ? null : rankingMembers.length}
          onClose={() => setShowLeaveGroupModal(false)}
          onConfirm={async () => {
            const result = await leaveGroup(activeMembership.group.id)
            setShowLeaveGroupModal(false)
            setShowRouletteModal(false)
            setShowEditProfileModal(false)
            setActiveTab('apuestas')

            if (result.action === 'left_and_transferred') {
              showToast('Has salido y el liderazgo ha pasado a otro miembro')
            } else if (result.action === 'group_deleted') {
              showToast('Grupo eliminado')
            } else {
              showToast('Has salido del grupo')
            }
          }}
        />
      )}

      {showDeleteGroupModal && isGroupLeader && (
        <DeleteGroupModal
          group={activeMembership.group}
          onClose={() => setShowDeleteGroupModal(false)}
          onConfirm={async () => {
            await deleteGroup(activeMembership.group.id)
            setShowDeleteGroupModal(false)
            setShowRouletteModal(false)
            setShowEditProfileModal(false)
            setActiveTab('apuestas')
            showToast('Grupo eliminado')
          }}
        />
      )}

      {showRouletteModal && (
        <PunishmentRouletteModal
          group={activeMembership.group}
          currentMember={activeMembership.member}
          members={rankingMembers}
          membersLoading={rankingLoading}
          initialChooserUserId={effectiveChooserUserId}
          initialChooserNickname={effectiveChooserNickname}
          stakeLocked={stakeLocked}
          onSpinChooser={spinGroupStakeChooser}
          onSpinComplete={refreshMemberships}
          onSaveStake={async (nextStake) => {
            await updateGroupStake(nextStake)
            await refreshMemberships()
            showToast(
              isActiveGroupTrip
                ? '🎯 ¡Nuevo pacto del viaje activado!'
                : '🎯 ¡Nuevo pacto semanal activado!'
            )
          }}
          onClose={() => setShowRouletteModal(false)}
        />
      )}

      {showIosModal && <IosInstallModal onClose={closeIosModal} />}
    </div>
  )
}

export default App
