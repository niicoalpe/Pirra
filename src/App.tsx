import { useState } from 'react'
import { Flame, Plus, Trophy, Loader2 } from 'lucide-react'
import { usePirraSession } from './hooks/usePirraSession'
import { useGroupBets } from './hooks/useGroupBets'
import { AuthScreen } from './components/AuthScreen'
import { GroupOnboarding } from './components/GroupOnboarding'
import { Header } from './components/Header'
import { BetsFeed } from './components/BetsFeed'
import { CreateBetForm } from './components/CreateBetForm'

type Tab = 'apuestas' | 'crear' | 'ranking'

const SAMPLE_RANKING = [
  { pos: 1, name: 'Lucía', handle: '@lucia', delta: '+480 pts', winRate: '72%', positive: true },
  { pos: 2, name: 'Marcos', handle: '@marcos', delta: '+215 pts', winRate: '61%', positive: true },
  { pos: 3, name: 'Hugo', handle: '@hugo', delta: '+90 pts', winRate: '54%', positive: true },
  { pos: 4, name: 'Dani', handle: '@dani', delta: '-140 pts', winRate: '33%', positive: false },
]

export function App() {
  const {
    user,
    authLoading,
    groupsLoading,
    memberships,
    activeMembership,
    pendingJoinCode,
    selectGroup,
    createGroup,
    joinGroup,
    dismissPendingJoin,
    signOut,
    refreshMemberships,
  } = usePirraSession()

  const [activeTab, setActiveTab] = useState<Tab>('apuestas')
  const [showGroupModal, setShowGroupModal] = useState(false)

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
  } = useGroupBets(activeMembership?.group.id ?? null, user?.id ?? null)

  if (authLoading || (user && groupsLoading && memberships.length === 0)) {
    return (
      <div className="min-h-dvh bg-zinc-950 text-zinc-100 flex flex-col items-center justify-center gap-3">
        <div className="w-12 h-12 rounded-2xl bg-lime-400 text-zinc-950 font-black text-2xl flex items-center justify-center shadow-[0_0_24px_rgba(163,230,53,0.35)]">
          P
        </div>
        <Loader2 className="w-5 h-5 text-lime-400 animate-spin" />
      </div>
    )
  }

  if (!user) {
    return <AuthScreen pendingJoinCode={pendingJoinCode} />
  }

  if (!activeMembership) {
    return (
      <GroupOnboarding
        initialInviteCode={pendingJoinCode}
        userEmail={user.email}
        onCreateGroup={createGroup}
        onJoinGroup={joinGroup}
        onSignOut={signOut}
      />
    )
  }

  return (
    <div className="min-h-dvh bg-zinc-950 text-zinc-100">
      <div className="max-w-md mx-auto min-h-dvh flex flex-col relative border-x border-zinc-900/80 bg-zinc-950">
        {/* Cabecera */}
        <Header
          activeMembership={activeMembership}
          memberships={memberships}
          onSelectGroup={selectGroup}
          onOpenGroupModal={() => setShowGroupModal(true)}
          onSignOut={signOut}
        />

        {/* Contenido principal */}
        <main className="flex-1 px-4 pt-4 pb-28 space-y-4">
          {activeTab === 'apuestas' && (
            <BetsFeed
              bets={bets}
              loading={betsLoading}
              refreshing={betsRefreshing}
              error={betsError}
              userId={user.id}
              userBalance={activeMembership.member.balance}
              onRefetch={refetchBets}
              onPlaceWager={placeWager}
              onResolveBet={resolveBet}
              onBalanceChanged={refreshMemberships}
              onGoToCreate={() => setActiveTab('crear')}
            />
          )}

          {activeTab === 'crear' && (
            <CreateBetForm
              activeFreeBetsCount={activeFreeBetsCount}
              onCreateBet={createBet}
              onSuccessRedirect={() => setActiveTab('apuestas')}
            />
          )}

          {activeTab === 'ranking' && (
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold uppercase tracking-wider text-zinc-400">
                  Ranking del grupo
                </h2>
                <span className="text-xs text-zinc-500">Esta semana</span>
              </div>

              <div className="bg-zinc-900/90 border border-zinc-800/80 rounded-2xl divide-y divide-zinc-800/70 overflow-hidden">
                {SAMPLE_RANKING.map((player) => (
                  <div
                    key={player.handle}
                    className="flex items-center justify-between px-4 py-3.5"
                  >
                    <div className="flex items-center gap-3">
                      <span
                        className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-black ${
                          player.pos === 1
                            ? 'bg-lime-400 text-zinc-950'
                            : 'bg-zinc-800 text-zinc-300'
                        }`}
                      >
                        {player.pos}
                      </span>
                      <div>
                        <p className="text-sm font-semibold text-zinc-100">
                          {player.name}
                        </p>
                        <p className="text-xs text-zinc-500">
                          {player.handle} · {player.winRate} acierto
                        </p>
                      </div>
                    </div>

                    <span
                      className={`text-sm font-extrabold ${
                        player.positive ? 'text-lime-400' : 'text-rose-400'
                      }`}
                    >
                      {player.delta}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}
        </main>

        {/* Barra de navegación inferior fija */}
        <nav
          aria-label="Navegación principal"
          className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-md z-30 bg-zinc-950/90 backdrop-blur-xl border-t border-zinc-800/80 px-6 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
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
                    ? 'bg-lime-400 text-zinc-950 shadow-[0_0_20px_rgba(163,230,53,0.45)]'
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
              onClick={() => setActiveTab('ranking')}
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

      {(showGroupModal || pendingJoinCode) && (
        <GroupOnboarding
          isModal
          initialInviteCode={pendingJoinCode}
          onCreateGroup={createGroup}
          onJoinGroup={joinGroup}
          onClose={() => {
            setShowGroupModal(false)
            dismissPendingJoin()
          }}
        />
      )}
    </div>
  )
}

export default App
