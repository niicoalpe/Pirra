import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { RealtimeChannel } from '@supabase/supabase-js'
import { notifyGroupPush } from '../lib/pushNotifications'
import { supabase } from '../lib/supabase'
import type {
  Group,
  GroupMember,
  GroupMode,
  WeeklyHistory,
} from '../types/database'
import { errorMessage } from '../lib/errors'

const ROULETTE_CHOOSER_STORAGE_KEY = 'pirra_roulette_chooser_v1'
const ROULETTE_CHOOSER_SYNC_EVENT = 'pirra:roulette-chooser-sync'

export interface StoredStakeChooser {
  userId: string
  nickname: string
  weekStart: string
  stakeLocked?: boolean
}

export interface SpinStakeChooserResult {
  chooser_user_id: string
  chooser_nickname: string
  already_chosen: boolean
}

type StoredChooserMap = Record<string, StoredStakeChooser>

function readStoredChooserMap(): StoredChooserMap {
  if (typeof window === 'undefined') return {}
  try {
    const raw = window.localStorage.getItem(ROULETTE_CHOOSER_STORAGE_KEY)
    if (!raw) return {}
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {}
    }
    return parsed as StoredChooserMap
  } catch {
    return {}
  }
}

function resolveChooserFromMap(
  map: StoredChooserMap,
  groupId: string | null,
  weekStart?: string | null
): StoredStakeChooser | null {
  if (!groupId) return null
  const entry = map[groupId]
  if (
    !entry ||
    typeof entry.userId !== 'string' ||
    typeof entry.nickname !== 'string'
  ) {
    return null
  }
  if (weekStart && entry.weekStart && entry.weekStart !== weekStart) {
    return null
  }
  return entry
}

function writeStoredChooserMap(map: StoredChooserMap): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(ROULETTE_CHOOSER_STORAGE_KEY, JSON.stringify(map))
  } catch {
    // Ignorar errores de almacenamiento (modo privado o cuota)
  }
}

export function clearStoredGroupRouletteChooser(groupId: string): void {
  if (!groupId || typeof window === 'undefined') return
  const current = readStoredChooserMap()
  if (!(groupId in current)) return
  const next: StoredChooserMap = { ...current }
  delete next[groupId]
  writeStoredChooserMap(next)
  window.dispatchEvent(new Event(ROULETTE_CHOOSER_SYNC_EVENT))
}

interface RankingData {
  members: GroupMember[]
  history: WeeklyHistory[]
}

async function queryGroupRanking(groupId: string): Promise<RankingData> {
  const [membersResult, historyResult] = await Promise.all([
    supabase
      .from('group_members')
      .select('*')
      .eq('group_id', groupId)
      .order('balance', { ascending: false })
      .order('nickname', { ascending: true }),
    supabase
      .from('weekly_history')
      .select('*')
      .eq('group_id', groupId)
      .order('week_start', { ascending: false })
      .order('created_at', { ascending: false }),
  ])

  if (membersResult.error) {
    throw new Error(membersResult.error.message)
  }
  if (historyResult.error) {
    throw new Error(historyResult.error.message)
  }

  return {
    members: (membersResult.data ?? []) as GroupMember[],
    history: (historyResult.data ?? []) as WeeklyHistory[],
  }
}

let rankingChannelSeq = 0
const RANKING_REALTIME_DEBOUNCE_MS = 200
const RANKING_FOREGROUND_COOLDOWN_MS = 3500
const RANKING_RETRY_BASE_MS = 1500
const RANKING_RETRY_MAX_MS = 15000

export function useGroupRanking(
  groupId: string | null,
  currentWeekStart?: string | null,
  currentMemberNickname?: string | null,
  serverStakeLocked?: boolean | null,
  groupMode?: GroupMode | null,
  currentMemberId?: string | null
) {
  const isTrip = groupMode === 'trip'
  const effectiveCycleKey = isTrip ? 'trip' : currentWeekStart
  const [members, setMembers] = useState<GroupMember[]>([])
  const [history, setHistory] = useState<WeeklyHistory[]>([])
  const [loadedGroupId, setLoadedGroupId] = useState<string | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [chooserMap, setChooserMap] = useState<StoredChooserMap>(() =>
    readStoredChooserMap()
  )
  const latestRequestIdRef = useRef(0)

  useEffect(() => {
    if (typeof window === 'undefined') return
    const syncChooserMap = () => {
      setChooserMap(readStoredChooserMap())
    }
    window.addEventListener(ROULETTE_CHOOSER_SYNC_EVENT, syncChooserMap)
    return () => {
      window.removeEventListener(ROULETTE_CHOOSER_SYNC_EVENT, syncChooserMap)
    }
  }, [])

  const loading = Boolean(groupId && loadedGroupId !== groupId)

  const localChooser = useMemo(
    () => resolveChooserFromMap(chooserMap, groupId, effectiveCycleKey),
    [chooserMap, groupId, effectiveCycleKey]
  )

  const stakeLocked = useMemo(
    () =>
      typeof serverStakeLocked === 'boolean'
        ? serverStakeLocked
        : Boolean(localChooser?.stakeLocked),
    [serverStakeLocked, localChooser?.stakeLocked]
  )

  useEffect(() => {
    if (!groupId) return

    let cancelled = false
    let refreshTimer: number | null = null
    let reconnectTimer: number | null = null
    let activeChannel: RealtimeChannel | null = null
    let isSettingUpChannel = false
    let subscribeAttemptId = 0
    let retryCount = 0
    let hasSubscribedOnce = false
    let lastSyncAt = Date.now()

    const fetchRanking = (silent: boolean) => {
      const requestId = ++latestRequestIdRef.current

      queryGroupRanking(groupId)
        .then((data) => {
          if (cancelled || requestId !== latestRequestIdRef.current) return
          lastSyncAt = Date.now()
          setMembers(data.members)
          setHistory(data.history)
          setError(null)
          setLoadedGroupId(groupId)
        })
        .catch((err: unknown) => {
          if (cancelled || requestId !== latestRequestIdRef.current) return
          lastSyncAt = 0
          if (!silent) {
            setError(errorMessage(err, 'No se pudo cargar el ranking'))
            setLoadedGroupId(groupId)
          }
        })
    }

    const scheduleRealtimeRefresh = () => {
      if (cancelled) return
      if (refreshTimer !== null) {
        window.clearTimeout(refreshTimer)
      }
      refreshTimer = window.setTimeout(() => {
        refreshTimer = null
        fetchRanking(true)
      }, RANKING_REALTIME_DEBOUNCE_MS)
    }

    const teardownActiveChannel = () => {
      if (activeChannel) {
        const previous = activeChannel
        activeChannel = null
        void supabase.removeChannel(previous)
      }
    }

    const isChannelHealthyOrConnecting = (): boolean => {
      if (isSettingUpChannel) return true
      if (!activeChannel) return false
      if (activeChannel.state === 'joined') {
        return supabase.realtime.isConnected()
      }
      if (activeChannel.state === 'joining') {
        return (
          supabase.realtime.isConnected() || supabase.realtime.isConnecting()
        )
      }
      return false
    }

    const scheduleChannelReconnect = () => {
      if (cancelled || reconnectTimer !== null) return
      if (
        typeof document !== 'undefined' &&
        document.visibilityState === 'hidden'
      ) {
        return
      }
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        return
      }

      const delay = Math.min(
        RANKING_RETRY_MAX_MS,
        RANKING_RETRY_BASE_MS * Math.pow(2, retryCount)
      )
      retryCount = Math.min(retryCount + 1, 5)
      reconnectTimer = window.setTimeout(() => {
        reconnectTimer = null
        if (!cancelled) {
          void setupRealtimeChannel()
        }
      }, delay)
    }

    const setupRealtimeChannel = async (): Promise<void> => {
      if (cancelled) return
      const attemptId = ++subscribeAttemptId
      isSettingUpChannel = true

      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer)
        reconnectTimer = null
      }

      teardownActiveChannel()

      try {
        const { data: sessionData } = await supabase.auth.getSession()
        if (cancelled || attemptId !== subscribeAttemptId) {
          return
        }
        const accessToken = sessionData.session?.access_token
        if (accessToken) {
          await supabase.realtime.setAuth(accessToken)
        }
      } catch {
        // Proceed with subscription even if getSession fails transiently
      } finally {
        if (attemptId === subscribeAttemptId) {
          isSettingUpChannel = false
        }
      }

      if (cancelled || attemptId !== subscribeAttemptId) return

      const channel = supabase
        .channel(`group-ranking:${groupId}:${++rankingChannelSeq}`)
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'group_members',
            filter: `group_id=eq.${groupId}`,
          },
          scheduleRealtimeRefresh
        )

      activeChannel = channel

      channel.subscribe((status) => {
        if (cancelled || activeChannel !== channel) return

        if (status === 'SUBSCRIBED') {
          retryCount = 0
          if (hasSubscribedOnce) {
            scheduleRealtimeRefresh()
          }
          hasSubscribedOnce = true
        } else if (
          status === 'CHANNEL_ERROR' ||
          status === 'TIMED_OUT' ||
          status === 'CLOSED'
        ) {
          scheduleChannelReconnect()
        }
      })
    }

    fetchRanking(false)
    void setupRealtimeChannel()

    const {
      data: { subscription: authSubscription },
    } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (cancelled) return
      if (
        (event === 'TOKEN_REFRESHED' || event === 'SIGNED_IN') &&
        nextSession?.access_token
      ) {
        void supabase.realtime.setAuth(nextSession.access_token)
        if (!isChannelHealthyOrConnecting()) {
          retryCount = 0
          void setupRealtimeChannel()
        }
      }
    })

    const handleForegroundResume = () => {
      if (cancelled) return
      if (
        typeof document !== 'undefined' &&
        document.visibilityState === 'hidden'
      ) {
        return
      }

      if (!isChannelHealthyOrConnecting()) {
        retryCount = 0
        void setupRealtimeChannel()
      }

      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        return
      }

      const now = Date.now()
      if (now - lastSyncAt < RANKING_FOREGROUND_COOLDOWN_MS) {
        return
      }
      lastSyncAt = now
      fetchRanking(true)
    }

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        handleForegroundResume()
      }
    }

    const handleOnline = () => {
      if (cancelled) return
      retryCount = 0
      if (!isChannelHealthyOrConnecting()) {
        void setupRealtimeChannel()
      }
      const now = Date.now()
      if (now - lastSyncAt >= 1000) {
        lastSyncAt = now
        fetchRanking(true)
      }
    }

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange)
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('focus', handleForegroundResume)
      window.addEventListener('online', handleOnline)
    }

    return () => {
      cancelled = true
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange)
      }
      if (typeof window !== 'undefined') {
        window.removeEventListener('focus', handleForegroundResume)
        window.removeEventListener('online', handleOnline)
      }
      authSubscription.unsubscribe()
      if (refreshTimer !== null) {
        window.clearTimeout(refreshTimer)
      }
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer)
      }
      teardownActiveChannel()
    }
  }, [groupId])

  const refetch = useCallback(async () => {
    if (!groupId) return
    const requestId = ++latestRequestIdRef.current
    setRefreshing(true)
    setError(null)
    try {
      const data = await queryGroupRanking(groupId)
      if (requestId === latestRequestIdRef.current) {
        setMembers(data.members)
        setHistory(data.history)
        setLoadedGroupId(groupId)
      }
    } catch (err) {
      if (requestId === latestRequestIdRef.current) {
        setError(
          errorMessage(err, 'No se pudo cargar el ranking')
        )
      }
    } finally {
      setRefreshing(false)
    }
  }, [groupId])

  const updateGroupStake = useCallback(
    async (stake: string): Promise<Group> => {
      if (!groupId) {
        throw new Error('No hay ningún grupo activo seleccionado')
      }

      if (stakeLocked) {
        throw new Error(
          isTrip
            ? 'El castigo de este viaje ya está fijado y no se puede cambiar'
            : 'El castigo de esta semana ya está fijado y no se puede cambiar'
        )
      }

      const cleanStake = stake.trim()
      const { data, error: rpcError } = await supabase.rpc('update_group_stake', {
        p_group_id: groupId,
        p_stake: cleanStake,
      })

      if (rpcError) {
        throw new Error(rpcError.message)
      }

      const updatedGroup = data as Group

      setChooserMap((prev) => {
        const existing = resolveChooserFromMap(prev, groupId, effectiveCycleKey)
        const nextEntry: StoredStakeChooser = {
          userId:
            updatedGroup.stake_chooser_user_id ?? existing?.userId ?? '',
          nickname:
            updatedGroup.stake_chooser_nickname ??
            existing?.nickname ??
            currentMemberNickname?.trim() ??
            '',
          weekStart: effectiveCycleKey ?? existing?.weekStart ?? '',
          stakeLocked: true,
        }
        const next = { ...prev, [groupId]: nextEntry }
        writeStoredChooserMap(next)
        return next
      })

      const actorNickname =
        currentMemberNickname?.trim() ||
        updatedGroup.stake_chooser_nickname?.trim() ||
        'Un miembro'

      notifyGroupPush({
        group_id: groupId,
        title: 'Pirra',
        body: isTrip
          ? `⚖️ ${actorNickname} ha fijado el castigo del viaje: "${updatedGroup.weekly_stake}"`
          : `⚖️ ${actorNickname} ha fijado el castigo semanal: "${updatedGroup.weekly_stake}"`,
        url: '/?tab=ranking',
        event_type: 'stake_updated',
        ...(currentMemberId ? { sender_member_id: currentMemberId } : {}),
      })

      return updatedGroup
    },
    [
      groupId,
      effectiveCycleKey,
      currentMemberNickname,
      currentMemberId,
      stakeLocked,
      isTrip,
    ]
  )

  const spinGroupStakeChooser = useCallback(
    async (candidateMember: GroupMember): Promise<SpinStakeChooserResult> => {
      if (!groupId) {
        throw new Error('No hay ningún grupo activo seleccionado')
      }

      const { data, error: rpcError } = await supabase.rpc(
        'spin_group_stake_chooser',
        {
          p_group_id: groupId,
          p_candidate_user_id: candidateMember.user_id,
          p_candidate_nickname: candidateMember.nickname,
        }
      )

      if (rpcError) {
        throw new Error(rpcError.message)
      }

      const raw = data as Partial<SpinStakeChooserResult> | null
      const chooserUserId =
        typeof raw?.chooser_user_id === 'string' && raw.chooser_user_id
          ? raw.chooser_user_id
          : candidateMember.user_id
      const chooserNickname =
        typeof raw?.chooser_nickname === 'string' && raw.chooser_nickname
          ? raw.chooser_nickname
          : candidateMember.nickname
      const alreadyChosen = Boolean(raw?.already_chosen)

      setChooserMap((prev) => {
        const existing = resolveChooserFromMap(prev, groupId, effectiveCycleKey)
        const entry: StoredStakeChooser = {
          userId: chooserUserId,
          nickname: chooserNickname,
          weekStart: effectiveCycleKey ?? '',
          stakeLocked: existing?.stakeLocked ?? false,
        }
        const next = { ...prev, [groupId]: entry }
        writeStoredChooserMap(next)
        return next
      })

      return {
        chooser_user_id: chooserUserId,
        chooser_nickname: chooserNickname,
        already_chosen: alreadyChosen,
      }
    },
    [groupId, effectiveCycleKey]
  )

  const claimDailyRescue = useCallback(async (): Promise<GroupMember> => {
    if (!groupId) {
      throw new Error('No hay ningún grupo activo seleccionado')
    }

    const { data, error: rpcError } = await supabase.rpc('claim_daily_rescue', {
      p_group_id: groupId,
    })

    if (rpcError) {
      throw new Error(rpcError.message)
    }

    await refetch()
    return data as GroupMember
  }, [groupId, refetch])

  return {
    members,
    history,
    loading,
    refreshing,
    error,
    localChooser,
    stakeLocked,
    refetch,
    updateGroupStake,
    spinGroupStakeChooser,
    claimDailyRescue,
  }
}
