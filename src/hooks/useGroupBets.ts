import { useCallback, useEffect, useMemo, useState } from 'react'
import { compressProofImage } from '../lib/imageUtils'
import { supabase } from '../lib/supabase'
import type { Bet, BetOption, GroupMember, Wager } from '../types/database'

export interface CreateBetInput {
  title: string
  optionA: string
  optionB: string
  closesAt: string
  isDaily: boolean
}

export interface WagerWithMember extends Wager {
  nickname: string
}

export interface EnrichedBet {
  bet: Bet
  creatorNickname: string
  wagers: WagerWithMember[]
  myWager: WagerWithMember | null
  participantCount: number
}

export function useNow(intervalMs = 1000): number {
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    const id = window.setInterval(() => {
      setNow(Date.now())
    }, intervalMs)
    return () => window.clearInterval(id)
  }, [intervalMs])

  return now
}

async function queryGroupBets(
  groupId: string,
  userId: string
): Promise<EnrichedBet[]> {
  const [betsResult, membersResult, countsResult] = await Promise.all([
    supabase
      .from('bets')
      .select('*')
      .eq('group_id', groupId)
      .order('created_at', { ascending: false }),
    supabase.from('group_members').select('*').eq('group_id', groupId),
    supabase.rpc('get_group_bet_participant_counts', {
      p_group_id: groupId,
    }),
  ])

  if (betsResult.error) {
    throw new Error(betsResult.error.message)
  }
  if (membersResult.error) {
    throw new Error(membersResult.error.message)
  }

  const rawBets = (betsResult.data ?? []) as Bet[]
  const members = (membersResult.data ?? []) as GroupMember[]

  const memberByUserId = new Map<string, GroupMember>()
  for (const m of members) {
    memberByUserId.set(m.user_id, m)
  }

  const participantCountByBetId = new Map<string, number>()
  if (!countsResult.error && Array.isArray(countsResult.data)) {
    for (const row of countsResult.data) {
      participantCountByBetId.set(row.bet_id, row.participant_count)
    }
  }

  const betIds = rawBets.map((b) => b.id)
  const wagersByBetId = new Map<string, WagerWithMember[]>()

  if (betIds.length > 0) {
    const { data: rawWagers, error: wagersError } = await supabase
      .from('wagers')
      .select('*')
      .in('bet_id', betIds)
      .order('amount', { ascending: false })
      .order('created_at', { ascending: true })

    if (wagersError) {
      throw new Error(wagersError.message)
    }

    for (const w of (rawWagers ?? []) as Wager[]) {
      const enrichedWager: WagerWithMember = {
        ...w,
        nickname: memberByUserId.get(w.user_id)?.nickname ?? 'Colega',
      }
      const list = wagersByBetId.get(w.bet_id)
      if (list) {
        list.push(enrichedWager)
      } else {
        wagersByBetId.set(w.bet_id, [enrichedWager])
      }
    }
  }

  return rawBets.map((bet) => {
    const betWagers = wagersByBetId.get(bet.id) ?? []
    const myWager = betWagers.find((w) => w.user_id === userId) ?? null
    const rpcCount = participantCountByBetId.get(bet.id) ?? 0
    const participantCount = Math.max(rpcCount, betWagers.length)

    return {
      bet,
      creatorNickname: memberByUserId.get(bet.creator_id)?.nickname ?? 'Pirra',
      wagers: betWagers,
      myWager,
      participantCount,
    }
  })
}

export function useGroupBets(groupId: string | null, userId: string | null) {
  const [bets, setBets] = useState<EnrichedBet[]>([])
  const [loadedKey, setLoadedKey] = useState<string | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const currentKey = groupId && userId ? `${groupId}:${userId}` : null
  const loading = Boolean(currentKey && loadedKey !== currentKey)

  useEffect(() => {
    if (!groupId || !userId || !currentKey) return

    let cancelled = false

    queryGroupBets(groupId, userId)
      .then((data) => {
        if (cancelled) return
        setBets(data)
        setError(null)
        setLoadedKey(currentKey)
      })
      .catch((err: unknown) => {
        if (cancelled) return
        setError(
          err instanceof Error ? err.message : 'No se pudieron cargar las apuestas'
        )
        setLoadedKey(currentKey)
      })

    return () => {
      cancelled = true
    }
  }, [groupId, userId, currentKey])

  const refetch = useCallback(async () => {
    if (!groupId || !userId || !currentKey) return
    setRefreshing(true)
    setError(null)
    try {
      const data = await queryGroupBets(groupId, userId)
      setBets(data)
      setLoadedKey(currentKey)
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'No se pudieron cargar las apuestas'
      )
    } finally {
      setRefreshing(false)
    }
  }, [groupId, userId, currentKey])

  const placeWager = useCallback(
    async (betId: string, option: BetOption, amount: number): Promise<Wager> => {
      const { data, error: rpcError } = await supabase.rpc('place_wager', {
        p_bet_id: betId,
        p_option: option,
        p_amount: amount,
      })

      if (rpcError) {
        throw new Error(rpcError.message)
      }

      await refetch()
      return data as Wager
    },
    [refetch]
  )

  const createBet = useCallback(
    async (input: CreateBetInput): Promise<Bet> => {
      if (!groupId) {
        throw new Error('No hay ningún grupo activo seleccionado')
      }

      const { data, error: rpcError } = await supabase.rpc('create_bet', {
        p_group_id: groupId,
        p_title: input.title.trim(),
        p_option_a: input.optionA.trim(),
        p_option_b: input.optionB.trim(),
        p_closes_at: input.closesAt,
        p_is_daily: input.isDaily,
      })

      if (rpcError) {
        throw new Error(rpcError.message)
      }

      await refetch()
      return data as Bet
    },
    [groupId, refetch]
  )

  const resolveBet = useCallback(
    async (
      betId: string,
      winnerOption: BetOption,
      proofFile?: File | null
    ): Promise<Bet> => {
      let uploadedPath: string | null = null
      let proofUrl: string | null = null

      if (proofFile) {
        const compressed = await compressProofImage(proofFile, 1080, 0.82)
        const folder = groupId ?? 'group'
        const suffix = Math.random().toString(36).slice(2, 8)
        uploadedPath = `${folder}/${betId}/${Date.now()}-${suffix}.${compressed.extension}`

        const { error: uploadError } = await supabase.storage
          .from('bet-proofs')
          .upload(uploadedPath, compressed.blob, {
            contentType: compressed.contentType,
            cacheControl: '3600',
            upsert: false,
          })

        if (uploadError) {
          throw new Error(
            `Error al subir la foto de prueba: ${uploadError.message}`
          )
        }

        const { data: publicUrlData } = supabase.storage
          .from('bet-proofs')
          .getPublicUrl(uploadedPath)

        proofUrl = publicUrlData.publicUrl
      }

      const { data, error: rpcError } = await supabase.rpc('resolve_bet', {
        p_bet_id: betId,
        p_winner_option: winnerOption,
        p_proof_url: proofUrl,
      })

      if (rpcError) {
        if (uploadedPath) {
          await supabase.storage
            .from('bet-proofs')
            .remove([uploadedPath])
            .catch(() => undefined)
        }
        throw new Error(rpcError.message)
      }

      await refetch()
      return data as Bet
    },
    [groupId, refetch]
  )

  const currentBets = useMemo(
    () => (currentKey ? bets : []),
    [currentKey, bets]
  )

  const activeFreeBetsCount = useMemo(() => {
    if (!userId) return 0
    return currentBets.filter(
      (item) =>
        item.bet.creator_id === userId &&
        item.bet.status === 'open' &&
        !item.bet.is_daily
    ).length
  }, [currentBets, userId])

  return {
    bets: currentBets,
    activeFreeBetsCount,
    loading,
    refreshing,
    error,
    refetch,
    placeWager,
    createBet,
    resolveBet,
  }
}
