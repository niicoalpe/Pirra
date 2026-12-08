import { useCallback, useEffect, useMemo, useState } from 'react'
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

    queryGroupRanking(groupId)
      .then((data) => {
        if (cancelled) return
        setMembers(data.members)
        setHistory(data.history)
        setError(null)
        setLoadedGroupId(groupId)
      })
      .catch((err: unknown) => {
        if (cancelled) return
        setError(
          errorMessage(err, 'No se pudo cargar el ranking')
        )
        setLoadedGroupId(groupId)
      })

    return () => {
      cancelled = true
    }
  }, [groupId])

  const refetch = useCallback(async () => {
    if (!groupId) return
    setRefreshing(true)
    setError(null)
    try {
      const data = await queryGroupRanking(groupId)
      setMembers(data.members)
      setHistory(data.history)
      setLoadedGroupId(groupId)
    } catch (err) {
      setError(
        errorMessage(err, 'No se pudo cargar el ranking')
      )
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
