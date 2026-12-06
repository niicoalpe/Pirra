import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import type { Group, GroupMember, WeeklyHistory } from '../types/database'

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

export function useGroupRanking(groupId: string | null) {
  const [members, setMembers] = useState<GroupMember[]>([])
  const [history, setHistory] = useState<WeeklyHistory[]>([])
  const [loadedGroupId, setLoadedGroupId] = useState<string | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const loading = Boolean(groupId && loadedGroupId !== groupId)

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
    refetch,
    updateGroupStake,
    claimDailyRescue,
  }
}
