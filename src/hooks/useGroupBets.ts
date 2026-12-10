import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { RealtimeChannel } from '@supabase/supabase-js'
import { compressProofImage } from '../lib/imageCompression'
import { notifyGroupPush } from '../lib/pushNotifications'
import { supabase } from '../lib/supabase'
import type {
  Bet,
  BetOption,
  BetReaction,
  GroupMember,
  ReactionEmoji,
  Wager,
} from '../types/database'
import { errorMessage } from '../lib/errors'

export interface CreateBetInput {
  title: string
  optionA: string
  optionB: string
  closesAt: string
  isDaily: boolean
  vetoedMemberIds?: string[]
}

export interface WagerWithMember extends Wager {
  nickname: string
  avatarEmoji: string | null
  avatarUrl: string | null
}

export interface EnrichedBet {
  bet: Bet
  creatorNickname: string
  creatorAvatarEmoji: string | null
  creatorAvatarUrl: string | null
  resolverNickname: string | null
  vetoedUserId: string | null
  vetoedNickname: string | null
  groupMemberCount: number
  eligibleMemberCount: number
  allMembersVoted: boolean
  wagers: WagerWithMember[]
  myWager: WagerWithMember | null
  participantCount: number
  reactions: BetReaction[]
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
  const memberById = new Map<string, GroupMember>()
  for (const m of members) {
    memberByUserId.set(m.user_id, m)
    memberById.set(m.id, m)
  }

  const participantCountByBetId = new Map<string, number>()
  if (!countsResult.error && Array.isArray(countsResult.data)) {
    for (const row of countsResult.data) {
      participantCountByBetId.set(row.bet_id, row.participant_count)
    }
  }

  const betIds = rawBets.map((b) => b.id)
  const wagersByBetId = new Map<string, WagerWithMember[]>()
  const reactionsByBetId = new Map<string, BetReaction[]>()

  if (betIds.length > 0) {
    const [wagersResult, reactionsResult] = await Promise.all([
      supabase
        .from('wagers')
        .select('*')
        .in('bet_id', betIds)
        .order('amount', { ascending: false })
        .order('created_at', { ascending: true }),
      supabase
        .from('bet_reactions')
        .select('*')
        .in('bet_id', betIds)
        .order('created_at', { ascending: true }),
    ])

    if (wagersResult.error) {
      throw new Error(wagersResult.error.message)
    }

    for (const w of (wagersResult.data ?? []) as Wager[]) {
      const wagerMember = memberByUserId.get(w.user_id)
      const enrichedWager: WagerWithMember = {
        ...w,
        nickname: wagerMember?.nickname ?? 'Colega',
        avatarEmoji: wagerMember?.avatar_emoji ?? null,
        avatarUrl: wagerMember?.avatar_url ?? null,
      }
      const list = wagersByBetId.get(w.bet_id)
      if (list) {
        list.push(enrichedWager)
      } else {
        wagersByBetId.set(w.bet_id, [enrichedWager])
      }
    }

    if (!reactionsResult.error && Array.isArray(reactionsResult.data)) {
      for (const r of reactionsResult.data as BetReaction[]) {
        const list = reactionsByBetId.get(r.bet_id)
        if (list) {
          list.push(r)
        } else {
          reactionsByBetId.set(r.bet_id, [r])
        }
      }
    }
  }

  const groupMemberCount = members.length

  return rawBets.map((rawBet) => {
    const rawVetoedIds = Array.isArray(rawBet.vetoed_member_ids)
      ? rawBet.vetoed_member_ids.slice(0, 1)
      : []
    const bet: Bet = {
      ...rawBet,
      vetoed_member_ids: rawVetoedIds,
      veto_payout:
        typeof rawBet.veto_payout === 'number' ? rawBet.veto_payout : 0,
    }

    const betWagers = wagersByBetId.get(bet.id) ?? []
    const myWager = betWagers.find((w) => w.user_id === userId) ?? null
    const rpcCount = participantCountByBetId.get(bet.id) ?? 0
    const participantCount = Math.max(rpcCount, betWagers.length)

    const rawVetoedId = rawVetoedIds[0] ?? null
    const vetoedMember = rawVetoedId
      ? (memberByUserId.get(rawVetoedId) ??
        memberById.get(rawVetoedId) ??
        null)
      : null
    const vetoedUserId = vetoedMember?.user_id ?? rawVetoedId
    const vetoedNickname =
      vetoedMember?.nickname ?? (rawVetoedId ? 'Colega' : null)

    const vetoedSet = new Set<string>(rawVetoedIds)
    if (vetoedUserId) {
      vetoedSet.add(vetoedUserId)
    }

    const eligibleMembers = members.filter(
      (m) => !vetoedSet.has(m.user_id) && !vetoedSet.has(m.id)
    )
    const eligibleMemberCount = eligibleMembers.length

    const wagerUserIds = new Set(betWagers.map((w) => w.user_id))
    const eligibleVotedCount = eligibleMembers.filter((m) =>
      wagerUserIds.has(m.user_id)
    ).length
    const allMembersVoted =
      eligibleMemberCount > 0 &&
      (myWager !== null || bet.status === 'resolved'
        ? eligibleVotedCount >= eligibleMemberCount
        : participantCount >= eligibleMemberCount)

    const creatorMember = memberByUserId.get(bet.creator_id)
    const resolverNickname = bet.resolved_by
      ? (memberByUserId.get(bet.resolved_by)?.nickname ?? 'Colega')
      : null

    return {
      bet,
      creatorNickname: creatorMember?.nickname ?? 'Pirra',
      creatorAvatarEmoji: creatorMember?.avatar_emoji ?? null,
      creatorAvatarUrl: creatorMember?.avatar_url ?? null,
      resolverNickname,
      vetoedUserId,
      vetoedNickname,
      groupMemberCount,
      eligibleMemberCount,
      allMembersVoted,
      wagers: betWagers,
      myWager,
      participantCount,
      reactions: reactionsByBetId.get(bet.id) ?? [],
    }
  })
}

async function verifyAllEligibleVotedDirect(
  targetGroupId: string,
  betId: string,
  currentUserId: string | null
): Promise<{ everyoneVoted: boolean; betTitle: string } | null> {
  const [betRes, membersRes, wagersRes] = await Promise.all([
    supabase
      .from('bets')
      .select('id, title, vetoed_member_ids')
      .eq('id', betId)
      .maybeSingle(),
    supabase
      .from('group_members')
      .select('id, user_id')
      .eq('group_id', targetGroupId),
    supabase.from('wagers').select('user_id').eq('bet_id', betId),
  ])

  if (betRes.error || !betRes.data || membersRes.error || wagersRes.error) {
    return null
  }

  const rawBet = betRes.data as Pick<Bet, 'id' | 'title' | 'vetoed_member_ids'>
  const members = (membersRes.data ?? []) as Array<
    Pick<GroupMember, 'id' | 'user_id'>
  >
  const vetoedSet = new Set<string>(
    Array.isArray(rawBet.vetoed_member_ids)
      ? rawBet.vetoed_member_ids.slice(0, 1)
      : []
  )
  const eligibleMembers = members.filter(
    (m) => !vetoedSet.has(m.user_id) && !vetoedSet.has(m.id)
  )
  const eligibleMemberCount = eligibleMembers.length
  const wagerUserIds = new Set(
    ((wagersRes.data ?? []) as Array<Pick<Wager, 'user_id'>>).map(
      (w) => w.user_id
    )
  )
  if (currentUserId) {
    wagerUserIds.add(currentUserId)
  }

  const everyoneVoted =
    members.length >= 2 &&
    eligibleMemberCount >= 1 &&
    eligibleMembers.every((m) => wagerUserIds.has(m.user_id))

  return {
    everyoneVoted,
    betTitle: rawBet.title.trim(),
  }
}

let realtimeChannelSeq = 0
const REALTIME_REFRESH_DEBOUNCE_MS = 180
const FOREGROUND_REFRESH_COOLDOWN_MS = 3500
const CHANNEL_RETRY_BASE_MS = 1500
const CHANNEL_RETRY_MAX_MS = 15000

export function useGroupBets(
  groupId: string | null,
  userId: string | null,
  onRealtimeBetResolved?: () => void,
  onReactionError?: () => void,
  currentMemberNickname?: string | null,
  currentMemberId?: string | null
) {
  const [bets, setBets] = useState<EnrichedBet[]>([])
  const [loadedKey, setLoadedKey] = useState<string | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const betsRef = useRef<EnrichedBet[]>(bets)
  useEffect(() => {
    betsRef.current = bets
  }, [bets])
  const loadedKeyRef = useRef<string | null>(null)
  const onRealtimeBetResolvedRef = useRef(onRealtimeBetResolved)
  useEffect(() => {
    onRealtimeBetResolvedRef.current = onRealtimeBetResolved
  }, [onRealtimeBetResolved])
  const pendingReactionKeysRef = useRef<Set<string>>(new Set())
  const latestRequestIdRef = useRef(0)

  const currentKey = groupId && userId ? `${groupId}:${userId}` : null
  const loading = Boolean(currentKey && loadedKey !== currentKey)

  useEffect(() => {
    if (!groupId || !userId || !currentKey) return

    let cancelled = false
    let refreshTimer: number | null = null
    let resolvedNotifyTimer: number | null = null
    let reconnectTimer: number | null = null
    let activeChannel: RealtimeChannel | null = null
    let isSettingUpChannel = false
    let subscribeAttemptId = 0
    let retryCount = 0
    let hasSubscribedOnce = false
    let lastSyncAt = Date.now()

    const scheduleRealtimeBetResolved = () => {
      if (cancelled) return
      if (resolvedNotifyTimer !== null) {
        window.clearTimeout(resolvedNotifyTimer)
      }
      resolvedNotifyTimer = window.setTimeout(() => {
        resolvedNotifyTimer = null
        if (!cancelled) {
          onRealtimeBetResolvedRef.current?.()
        }
      }, 250)
    }

    const fetchBets = (silent: boolean) => {
      const requestId = ++latestRequestIdRef.current

      queryGroupBets(groupId, userId)
        .then((data) => {
          if (cancelled || requestId !== latestRequestIdRef.current) return

          if (loadedKeyRef.current === currentKey && betsRef.current.length > 0) {
            const prevStatusById = new Map(
              betsRef.current.map((item) => [item.bet.id, item.bet.status])
            )
            const newlyResolved = data.some((item) => {
              const prevStatus = prevStatusById.get(item.bet.id)
              return (
                prevStatus !== undefined &&
                prevStatus !== 'resolved' &&
                item.bet.status === 'resolved'
              )
            })
            if (newlyResolved) {
              scheduleRealtimeBetResolved()
            }
          }

          lastSyncAt = Date.now()
          loadedKeyRef.current = currentKey
          betsRef.current = data
          setBets(data)
          setError(null)
          setLoadedKey(currentKey)
        })
        .catch((err: unknown) => {
          if (cancelled || requestId !== latestRequestIdRef.current) return
          lastSyncAt = 0
          if (!silent) {
            setError(
              errorMessage(err, 'No se pudieron cargar las apuestas')
            )
            setLoadedKey(currentKey)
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
        fetchBets(true)
      }, REALTIME_REFRESH_DEBOUNCE_MS)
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
        CHANNEL_RETRY_MAX_MS,
        CHANNEL_RETRY_BASE_MS * Math.pow(2, retryCount)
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
        // Best-effort token hydration; continue subscribing if transient error occurs
      } finally {
        if (attemptId === subscribeAttemptId) {
          isSettingUpChannel = false
        }
      }

      if (cancelled || attemptId !== subscribeAttemptId) return

      const groupFilter = `group_id=eq.${groupId}`
      const channel = supabase
        .channel(`group-bets:${groupId}:${++realtimeChannelSeq}`)
        .on(
          'postgres_changes',
          {
            event: 'INSERT',
            schema: 'public',
            table: 'bets',
            filter: groupFilter,
          },
          () => {
            scheduleRealtimeRefresh()
          }
        )
        .on(
          'postgres_changes',
          {
            event: 'UPDATE',
            schema: 'public',
            table: 'bets',
            filter: groupFilter,
          },
          (payload) => {
            scheduleRealtimeRefresh()
            const nextBet = payload.new as Partial<Bet> | null
            if (nextBet?.status === 'resolved' || !nextBet?.status) {
              scheduleRealtimeBetResolved()
            }
          }
        )
        .on(
          'postgres_changes',
          {
            event: 'DELETE',
            schema: 'public',
            table: 'bets',
            filter: groupFilter,
          },
          () => {
            scheduleRealtimeRefresh()
          }
        )
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'wagers',
          },
          scheduleRealtimeRefresh
        )
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'bet_reactions',
          },
          scheduleRealtimeRefresh
        )
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'group_members',
            filter: groupFilter,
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

    fetchBets(false)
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
      if (now - lastSyncAt < FOREGROUND_REFRESH_COOLDOWN_MS) {
        return
      }
      lastSyncAt = now
      fetchBets(true)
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
        fetchBets(true)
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
      if (resolvedNotifyTimer !== null) {
        window.clearTimeout(resolvedNotifyTimer)
      }
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer)
      }
      teardownActiveChannel()
    }
  }, [groupId, userId, currentKey])

  const fetchAndStoreBets = useCallback(async (): Promise<
    EnrichedBet[] | null
  > => {
    if (!groupId || !userId || !currentKey) return null
    const requestId = ++latestRequestIdRef.current
    setRefreshing(true)
    setError(null)
    try {
      const data = await queryGroupBets(groupId, userId)
      if (requestId === latestRequestIdRef.current) {
        loadedKeyRef.current = currentKey
        betsRef.current = data
        setBets(data)
        setLoadedKey(currentKey)
      }
      return data
    } catch (err) {
      setError(
        errorMessage(err, 'No se pudieron cargar las apuestas')
      )
      return null
    } finally {
      setRefreshing(false)
    }
  }, [groupId, userId, currentKey])

  const refetch = useCallback(async (): Promise<void> => {
    await fetchAndStoreBets()
  }, [fetchAndStoreBets])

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

      const cachedBet = betsRef.current.find((item) => item.bet.id === betId)

      const freshBets = await fetchAndStoreBets()
      const refreshedBet = freshBets?.find((item) => item.bet.id === betId)

      const targetGroupId =
        refreshedBet?.bet.group_id ?? cachedBet?.bet.group_id ?? groupId

      let directCheck: { everyoneVoted: boolean; betTitle: string } | null =
        null
      if (!refreshedBet && targetGroupId) {
        directCheck = await verifyAllEligibleVotedDirect(
          targetGroupId,
          betId,
          userId
        ).catch(() => null)
      }

      const betTitle =
        refreshedBet?.bet.title?.trim() ||
        directCheck?.betTitle ||
        cachedBet?.bet.title?.trim() ||
        ''
      const actorNickname =
        currentMemberNickname?.trim() ||
        refreshedBet?.myWager?.nickname?.trim() ||
        cachedBet?.myWager?.nickname?.trim() ||
        (userId && cachedBet?.bet.creator_id === userId
          ? cachedBet.creatorNickname.trim()
          : '') ||
        'Un colega'

      if (targetGroupId && betTitle) {
        const everyoneVoted =
          refreshedBet !== undefined
            ? refreshedBet.groupMemberCount >= 2 &&
              refreshedBet.eligibleMemberCount >= 1 &&
              (refreshedBet.myWager !== null
                ? refreshedBet.allMembersVoted
                : refreshedBet.participantCount + 1 >=
                  refreshedBet.eligibleMemberCount)
            : directCheck !== null
              ? directCheck.everyoneVoted
              : Boolean(
                  cachedBet &&
                    cachedBet.groupMemberCount >= 2 &&
                    cachedBet.eligibleMemberCount >= 1 &&
                    cachedBet.participantCount + (cachedBet.myWager ? 0 : 1) >=
                      cachedBet.eligibleMemberCount
                )

        if (everyoneVoted) {
          notifyGroupPush({
            group_id: targetGroupId,
            bet_id: betId,
            event_type: 'all_voted',
            ...(currentMemberId ? { sender_member_id: currentMemberId } : {}),
            title: 'Pirra',
            body: `⏰ Ya habéis apostado todos en "${betTitle}". En cuanto pase, ¡entra y resuélvela!`,
            url: '/',
          })
        } else {
          notifyGroupPush({
            group_id: targetGroupId,
            bet_id: betId,
            event_type: 'wager_placed',
            ...(currentMemberId ? { sender_member_id: currentMemberId } : {}),
            title: 'Pirra',
            body: `🔥 ${actorNickname} se ha empirrado en "${betTitle}"`,
            url: '/',
          })
        }
      }

      return data as Wager
    },
    [currentMemberId, currentMemberNickname, fetchAndStoreBets, groupId, userId]
  )

  const createBet = useCallback(
    async (input: CreateBetInput): Promise<Bet> => {
      if (!groupId) {
        throw new Error('No hay ningún grupo activo seleccionado')
      }

      const vetoedMemberIds = (input.vetoedMemberIds ?? [])
        .map((id) => id.trim())
        .filter(Boolean)
        .slice(0, 1)

      const { data, error: rpcError } = await supabase.rpc('create_bet', {
        p_group_id: groupId,
        p_title: input.title.trim(),
        p_option_a: input.optionA.trim(),
        p_option_b: input.optionB.trim(),
        p_closes_at: input.closesAt,
        p_is_daily: input.isDaily,
        ...(vetoedMemberIds.length > 0
          ? { p_vetoed_member_ids: vetoedMemberIds }
          : {}),
      })

      if (rpcError) {
        throw new Error(rpcError.message)
      }

      const createdBet = data as Bet

      notifyGroupPush({
        group_id: createdBet.group_id,
        bet_id: createdBet.id,
        event_type: 'bet_created',
        ...(currentMemberId ? { sender_member_id: currentMemberId } : {}),
        title: createdBet.is_daily
          ? '🔥 ¡Nueva Apuesta del Día!'
          : '🎲 ¡Nueva apuesta en tu grupo!',
        body: `${createdBet.title} (${createdBet.option_a} vs ${createdBet.option_b})`,
        url: '/',
      })

      await fetchAndStoreBets()
      return createdBet
    },
    [currentMemberId, fetchAndStoreBets, groupId]
  )

  const resolveBet = useCallback(
    async (
      betId: string,
      winnerOption: BetOption,
      proofFile?: File | null
    ): Promise<Bet> => {
      const cachedBet = betsRef.current.find((item) => item.bet.id === betId)
      const effectiveGroupId = cachedBet?.bet.group_id ?? groupId
      let uploadedPath: string | null = null
      let proofUrl: string | null = null

      if (proofFile) {
        if (!effectiveGroupId) {
          throw new Error('No hay ningún grupo activo seleccionado')
        }
        const compressed = await compressProofImage(proofFile)
        const suffix = Math.random().toString(36).slice(2, 8)
        uploadedPath = `${effectiveGroupId}/${betId}/${Date.now()}-${suffix}.${compressed.extension}`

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

      const resolvedBet = data as Bet

      const freshBets = await fetchAndStoreBets()

      const refreshedBet =
        freshBets?.find((item) => item.bet.id === betId) ??
        betsRef.current.find((item) => item.bet.id === betId)
      const rawResolverNickname =
        currentMemberNickname?.trim() ||
        refreshedBet?.resolverNickname?.trim() ||
        cachedBet?.myWager?.nickname?.trim() ||
        (userId && cachedBet?.bet.creator_id === userId
          ? cachedBet.creatorNickname.trim()
          : '') ||
        'Colega'
      const cleanResolverNickname =
        rawResolverNickname.replace(/^@+/, '').trim() || 'Colega'

      notifyGroupPush({
        group_id: resolvedBet.group_id,
        bet_id: resolvedBet.id,
        event_type: 'bet_resolved',
        ...(currentMemberId ? { sender_member_id: currentMemberId } : {}),
        title: '⚖️ ¡Apuesta resuelta!',
        body: `🏁 @${cleanResolverNickname} ha resuelto "${resolvedBet.title.trim()}". ¡Entra a ver qué votó cada uno y quién ganó!`,
        url: '/?tab=resueltas',
      })

      return resolvedBet
    },
    [currentMemberId, currentMemberNickname, fetchAndStoreBets, groupId, userId]
  )

  const toggleReaction = useCallback(
    async (betId: string, emoji: ReactionEmoji): Promise<void> => {
      if (!userId) return

      const pendingKey = `${betId}:${emoji}`
      if (pendingReactionKeysRef.current.has(pendingKey)) return

      const targetBet = betsRef.current.find((item) => item.bet.id === betId)
      if (!targetBet) return

      const existing =
        targetBet.reactions.find(
          (r) => r.user_id === userId && r.emoji === emoji
        ) ?? null

      pendingReactionKeysRef.current.add(pendingKey)

      if (existing) {
        // Optimistic delete
        setBets((prev) =>
          prev.map((item) =>
            item.bet.id !== betId
              ? item
              : {
                  ...item,
                  reactions: item.reactions.filter(
                    (r) => !(r.user_id === userId && r.emoji === emoji)
                  ),
                }
          )
        )

        try {
          const { error: deleteError } = await supabase
            .from('bet_reactions')
            .delete()
            .eq('bet_id', betId)
            .eq('user_id', userId)
            .eq('emoji', emoji)

          if (deleteError) {
            throw deleteError
          }
        } catch {
          // Revert optimistic delete
          onReactionError?.()
          setBets((prev) =>
            prev.map((item) => {
              if (item.bet.id !== betId) return item
              const alreadyPresent = item.reactions.some(
                (r) => r.user_id === userId && r.emoji === emoji
              )
              if (alreadyPresent) return item
              return {
                ...item,
                reactions: [...item.reactions, existing],
              }
            })
          )
        } finally {
          pendingReactionKeysRef.current.delete(pendingKey)
        }
      } else {
        // Optimistic insert
        const optimisticId = `optimistic-${betId}-${emoji}-${Date.now()}`
        const optimisticReaction: BetReaction = {
          id: optimisticId,
          bet_id: betId,
          user_id: userId,
          emoji,
          created_at: new Date().toISOString(),
        }

        setBets((prev) =>
          prev.map((item) => {
            if (item.bet.id !== betId) return item
            const alreadyPresent = item.reactions.some(
              (r) => r.user_id === userId && r.emoji === emoji
            )
            if (alreadyPresent) return item
            return {
              ...item,
              reactions: [...item.reactions, optimisticReaction],
            }
          })
        )

        try {
          const { data, error: insertError } = await supabase
            .from('bet_reactions')
            .insert({
              bet_id: betId,
              user_id: userId,
              emoji,
            })
            .select()
            .single()

          if (insertError) {
            if (insertError.code !== '23505') {
              throw insertError
            }
            return
          }

          if (data) {
            const inserted = data as BetReaction
            setBets((prev) =>
              prev.map((item) =>
                item.bet.id !== betId
                  ? item
                  : {
                      ...item,
                      reactions: item.reactions.map((r) =>
                        r.id === optimisticId ? inserted : r
                      ),
                    }
              )
            )
          }
        } catch {
          // Revert optimistic insert
          onReactionError?.()
          setBets((prev) =>
            prev.map((item) =>
              item.bet.id !== betId
                ? item
                : {
                    ...item,
                    reactions: item.reactions.filter(
                      (r) => r.id !== optimisticId
                    ),
                  }
            )
          )
        } finally {
          pendingReactionKeysRef.current.delete(pendingKey)
        }
      }
    },
    [userId, onReactionError]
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
    toggleReaction,
  }
}
