import { useState } from 'react'
import { Flame, Plus, Trophy, AlertTriangle, Users, Loader2 } from 'lucide-react'
import { usePirraSession } from './hooks/usePirraSession'
import { AuthScreen } from './components/AuthScreen'
import { GroupOnboarding } from './components/GroupOnboarding'
import { Header } from './components/Header'

type Tab = 'apuestas' | 'crear' | 'ranking'

interface SampleBet {
  id: string
  author: string
  handle: string
  timeAgo: string
  question: string
  pool: number
  participants: number
  yesOdds: string
  noOdds: string
  hot?: boolean
}

const SAMPLE_BETS: SampleBet[] = [
  {
    id: '1',
    author: 'Marcos',
    handle: '@marcos',
    timeAgo: 'hace 12m',
    question: '¿Llega Dani antes de las 23:30 al bar?',
    pool: 320,
    participants: 6,
    yesOdds: 'x2.40',
    noOdds: 'x1.55',
    hot: true,
  },
  {
    id: '2',
    author: 'Lucía',
    handle: '@lucia',
    timeAgo: 'hace 45m',
    question: 'Más de 2.5 goles en el partido de esta noche',
    pool: 540,
    participants: 9,
    yesOdds: 'x1.85',
    noOdds: 'x1.95',
  },
  {
    id: '3',
    author: 'Hugo',
    handle: '@hugo',
    timeAgo: 'hace 2h',
    question: '¿Se cae el servidor antes del viernes?',
    pool: 180,
    participants: 4,
    yesOdds: 'x1.70',
    noOdds: 'x2.20',
  },
]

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
  } = usePirraSession()

  const [activeTab, setActiveTab] = useState<Tab>('apuestas')
  const [question, setQuestion] = useState('')
  const [stake, setStake] = useState(50)
  const [showGroupModal, setShowGroupModal] = useState(false)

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
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold uppercase tracking-wider text-zinc-400">
                  Apuestas activas
                </h2>
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-400 bg-rose-500/10 border border-rose-500/20 px-2.5 py-0.5 rounded-full">
                  <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse" />
                  En vivo
                </span>
              </div>

              {SAMPLE_BETS.map((bet) => (
                <article
                  key={bet.id}
                  className="bg-zinc-900/90 border border-zinc-800/80 rounded-2xl p-4 space-y-3.5 shadow-lg shadow-black/30"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-full bg-zinc-800 border border-zinc-700 flex items-center justify-center text-xs font-bold text-zinc-200">
                        {bet.author[0]}
                      </div>
                      <div>
                        <p className="text-sm font-semibold text-zinc-100 leading-none">
                          {bet.author}
                        </p>
                        <p className="text-xs text-zinc-500 mt-0.5">
                          {bet.handle} · {bet.timeAgo}
                        </p>
                      </div>
                    </div>

                    {bet.hot && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-400 bg-rose-500/10 border border-rose-500/25 px-2 py-0.5 rounded-full">
                        <AlertTriangle className="w-3 h-3" />
                        Riesgo alto
                      </span>
                    )}
                  </div>

                  <p className="text-base font-semibold text-zinc-50 leading-snug">
                    {bet.question}
                  </p>

                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      className="flex items-center justify-between rounded-xl bg-lime-400/10 hover:bg-lime-400/15 border border-lime-400/30 px-3 py-2.5 text-left transition-colors"
                    >
                      <span className="text-xs font-semibold text-lime-300">
                        A favor
                      </span>
                      <span className="text-sm font-black text-lime-400">
                        {bet.yesOdds}
                      </span>
                    </button>

                    <button
                      type="button"
                      className="flex items-center justify-between rounded-xl bg-rose-500/10 hover:bg-rose-500/15 border border-rose-500/30 px-3 py-2.5 text-left transition-colors"
                    >
                      <span className="text-xs font-semibold text-rose-300">
                        En contra
                      </span>
                      <span className="text-sm font-black text-rose-400">
                        {bet.noOdds}
                      </span>
                    </button>
                  </div>

                  <div className="flex items-center justify-between pt-1 border-t border-zinc-800/70 text-xs text-zinc-400">
                    <span className="inline-flex items-center gap-1.5">
                      <Users className="w-3.5 h-3.5 text-zinc-500" />
                      {bet.participants} colegas dentro
                    </span>
                    <span className="font-semibold text-zinc-300">
                      Bote: <span className="text-lime-400">{bet.pool} pts</span>
                    </span>
                  </div>
                </article>
              ))}
            </section>
          )}

          {activeTab === 'crear' && (
            <section className="space-y-4">
              <div>
                <h2 className="text-sm font-semibold uppercase tracking-wider text-zinc-400">
                  Nueva apuesta
                </h2>
                <p className="text-xs text-zinc-500 mt-1">
                  Lanza un reto rápido al grupo y fija el riesgo inicial.
                </p>
              </div>

              <form
                onSubmit={(e) => e.preventDefault()}
                className="bg-zinc-900/90 border border-zinc-800/80 rounded-2xl p-4 space-y-4"
              >
                <div className="space-y-1.5">
                  <label
                    htmlFor="bet-question"
                    className="block text-xs font-semibold text-zinc-300"
                  >
                    ¿Qué apostamos?
                  </label>
                  <textarea
                    id="bet-question"
                    rows={3}
                    value={question}
                    onChange={(e) => setQuestion(e.target.value)}
                    placeholder="Ej: ¿Se pide otra ronda antes de medianoche?"
                    className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-lime-400/60"
                  />
                </div>

                <div className="space-y-2">
                  <span className="block text-xs font-semibold text-zinc-300">
                    Apuesta inicial (riesgo)
                  </span>
                  <div className="grid grid-cols-4 gap-2">
                    {[10, 25, 50, 100].map((amount) => {
                      const selected = stake === amount
                      return (
                        <button
                          key={amount}
                          type="button"
                          onClick={() => setStake(amount)}
                          className={`py-2 rounded-xl text-xs font-bold border transition-colors ${
                            selected
                              ? 'bg-rose-500/20 border-rose-500 text-rose-300'
                              : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:border-zinc-700'
                          }`}
                        >
                          {amount} pts
                        </button>
                      )
                    })}
                  </div>
                </div>

                <button
                  type="submit"
                  className="w-full py-3 rounded-xl bg-lime-400 hover:bg-lime-300 text-zinc-950 font-black text-sm tracking-wide transition-colors shadow-[0_0_24px_rgba(163,230,53,0.25)]"
                >
                  Publicar apuesta
                </button>
              </form>
            </section>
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
