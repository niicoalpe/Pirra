import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import type { Group, GroupMember, WeeklyHistory } from '../types/database'

const ROULETTE_CHOOSER_STORAGE_KEY = 'pirra_roulette_chooser_v1'

export interface StoredStakeChooser {
  userId: string
  nickname: string
  weekStart: string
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
  currentWeekStart?: string | null
) {
  const [members, setMembers] = useState<GroupMember[]>([])
  const [history, setHistory] = useState<WeeklyHistory[]>([])
  const [loadedGroupId, setLoadedGroupId] = useState<string | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [chooserMap, setChooserMap] = useState<StoredChooserMap>(() =>
    readStoredChooserMap()
  )

  const loading = Boolean(groupId && loadedGroupId !== groupId)

  const localChooser = useMemo(
    () => resolveChooserFromMap(chooserMap, groupId, currentWeekStart),
    [chooserMap, groupId, currentWeekStart]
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
          err instanceof Error ? err.message : 'No se pudo cargar el ranking'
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
        err instanceof Error ? err.message : 'No se pudo cargar el ranking'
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

      const { data, error: rpcError } = await supabase.rpc('update_group_stake', {
        p_group_id: groupId,
        p_stake: stake.trim(),
      })

      if (rpcError) {
        throw new Error(rpcError.message)
      }

      return data as Group
    },
    [groupId]
  )

  const setGroupStakeChooser = useCallback(
    async (chooserMember: GroupMember): Promise<void> => {
      if (!groupId) return

      const entry: StoredStakeChooser = {
        userId: chooserMember.user_id,
        nickname: chooserMember.nickname,
        weekStart: currentWeekStart ?? '',
      }
      setChooserMap((prev) => {
        const next = { ...prev, [groupId]: entry }
        writeStoredChooserMap(next)
        return next
      })

      const { error: rpcError } = await supabase.rpc(
        'set_group_stake_chooser',
        {
          p_group_id: groupId,
          p_chooser_user_id: chooserMember.user_id,
        }
      )

      if (rpcError) {
        // Si la migración 010 aún no se ha desplegado en Supabase remoto,
        // conservamos la persistencia local de la semana sin interrumpir el flujo.
        console.warn(
          'Aviso al sincronizar elegido de la ruleta en servidor:',
          rpcError.message
        )
      }
    },
    [groupId, currentWeekStart]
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
    refetch,
    updateGroupStake,
    setGroupStakeChooser,
    claimDailyRescue,
  }
}
