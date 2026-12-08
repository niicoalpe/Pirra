import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Session, User } from '@supabase/supabase-js'
import { clearGroupRouletteSpunStorage } from '../lib/rouletteStorage'
import { supabase } from '../lib/supabase'
import type {
  Database,
  Group,
  GroupMember,
  GroupMode,
  LeaveGroupAction,
  LeaveGroupResult,
} from '../types/database'

export interface CreateGroupOptions {
  mode?: GroupMode
  tripEndsAt?: string | null
}
import { clearStoredGroupRouletteChooser } from './useGroupRanking'

const ACTIVE_GROUP_STORAGE_KEY = 'pirra_active_group_id'
export const PENDING_JOIN_CODE_STORAGE_KEY = 'pirra_pending_join_code'

export interface GroupMembership {
  member: GroupMember
  group: Group
}

interface RawMembershipRow extends GroupMember {
  groups: Group | null
}

function readJoinCodeFromUrl(): string | null {
  if (typeof window === 'undefined') return null
  const params = new URLSearchParams(window.location.search)
  const raw = params.get('join')
  if (!raw) return null
  const normalized = raw.trim().toUpperCase()
  return normalized.length > 0 ? normalized : null
}

function readJoinCodeFromStorage(): string | null {
  try {
    const raw = sessionStorage.getItem(PENDING_JOIN_CODE_STORAGE_KEY)
    if (!raw) return null
    const normalized = raw.trim().toUpperCase()
    return normalized.length > 0 ? normalized : null
  } catch {
    return null
  }
}

function writeJoinCodeToStorage(code: string | null): void {
  try {
    if (code) {
      sessionStorage.setItem(PENDING_JOIN_CODE_STORAGE_KEY, code)
    } else {
      sessionStorage.removeItem(PENDING_JOIN_CODE_STORAGE_KEY)
    }
  } catch {
    // Ignore storage errors (e.g. private browsing)
  }
}

function clearJoinCodeFromUrl(): void {
  if (typeof window === 'undefined') return
  const url = new URL(window.location.href)
  if (!url.searchParams.has('join')) return
  url.searchParams.delete('join')
  const next = `${url.pathname}${url.search}${url.hash}`
  window.history.replaceState({}, '', next)
}

function readAndCleanInitialJoinCode(): string | null {
  const fromUrl = readJoinCodeFromUrl()
  if (fromUrl) {
    writeJoinCodeToStorage(fromUrl)
    clearJoinCodeFromUrl()
    return fromUrl
  }
  return readJoinCodeFromStorage()
}

function clearPendingJoinCode(): void {
  clearJoinCodeFromUrl()
  writeJoinCodeToStorage(null)
}

function readStoredActiveGroupId(): string | null {
  try {
    return localStorage.getItem(ACTIVE_GROUP_STORAGE_KEY)
  } catch {
    return null
  }
}

function writeStoredActiveGroupId(groupId: string | null): void {
  try {
    if (groupId) {
      localStorage.setItem(ACTIVE_GROUP_STORAGE_KEY, groupId)
    } else {
      localStorage.removeItem(ACTIVE_GROUP_STORAGE_KEY)
    }
  } catch {
    // Ignore storage errors (e.g. private browsing)
  }
}

export function usePirraSession() {
  const [session, setSession] = useState<Session | null>(null)
  const [authLoading, setAuthLoading] = useState(true)
  const [groupsLoading, setGroupsLoading] = useState(false)
  const [groupsError, setGroupsError] = useState<string | null>(null)
  const [memberships, setMemberships] = useState<GroupMembership[]>([])
  const [activeGroupId, setActiveGroupId] = useState<string | null>(() =>
    readStoredActiveGroupId()
  )
  const [pendingJoinCode, setPendingJoinCode] = useState<string | null>(() =>
    readAndCleanInitialJoinCode()
  )
  const [passwordRecoveryPending, setPasswordRecoveryPending] = useState(false)

  const pendingJoinCodeRef = useRef<string | null>(pendingJoinCode)
  const checkedWeekForGroupRef = useRef<string | null>(null)

  useEffect(() => {
    pendingJoinCodeRef.current = pendingJoinCode
  }, [pendingJoinCode])

  const user: User | null = session?.user ?? null

  const fetchMemberships = useCallback(async (userId: string) => {
    setGroupsLoading(true)
    setGroupsError(null)
    try {
      const { data, error } = await supabase
        .from('group_members')
        .select('*, groups(*)')
        .eq('user_id', userId)

      if (error) {
        console.error('Error cargando grupos:', error.message)
        setGroupsError('No se pudieron cargar tus grupos. Revisa tu conexión.')
        return []
      }

      const rows = (data ?? []) as RawMembershipRow[]
      const valid: GroupMembership[] = rows
        .filter((row): row is RawMembershipRow & { groups: Group } => Boolean(row.groups))
        .map((row) => ({
          member: {
            id: row.id,
            group_id: row.group_id,
            user_id: row.user_id,
            nickname: row.nickname,
            avatar_emoji: row.avatar_emoji ?? null,
            avatar_url: row.avatar_url ?? null,
            balance: row.balance,
            last_rescue_at: row.last_rescue_at,
            joined_at: row.joined_at,
          },
          group: row.groups,
        }))

      setMemberships(valid)

      const currentJoinCode =
        pendingJoinCodeRef.current ?? readJoinCodeFromStorage()
      // Una vez hay sesión activa, no mantenemos el código en sessionStorage
      writeJoinCodeToStorage(null)

      const invitedMatch = currentJoinCode
        ? valid.find((m) => m.group.invite_code.toUpperCase() === currentJoinCode)
        : undefined

      if (invitedMatch) {
        writeStoredActiveGroupId(invitedMatch.group.id)
        setActiveGroupId(invitedMatch.group.id)
        pendingJoinCodeRef.current = null
        setPendingJoinCode(null)
        clearPendingJoinCode()
      } else {
        setActiveGroupId((prevId) => {
          const storedId = prevId ?? readStoredActiveGroupId()
          const stillMember = storedId && valid.some((m) => m.group.id === storedId)
          const nextId = stillMember ? storedId : (valid[0]?.group.id ?? null)
          writeStoredActiveGroupId(nextId)
          return nextId
        })
      }

      return valid
    } catch (err) {
      console.error('Error cargando grupos:', err)
      setGroupsError('No se pudieron cargar tus grupos. Revisa tu conexión.')
      return []
    } finally {
      setGroupsLoading(false)
    }
  }, [])

  // Bootstrap auth session and subscribe to auth changes
  useEffect(() => {
    let mounted = true

    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!mounted) return
        setSession(data.session)
        setAuthLoading(false)
        if (data.session?.user) {
          void fetchMemberships(data.session.user.id)
        }
      })
      .catch((err: unknown) => {
        console.error('Error recuperando la sesión:', err)
        if (mounted) setAuthLoading(false)
      })

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!mounted) return
      setSession(nextSession)
      setAuthLoading(false)

      if (event === 'PASSWORD_RECOVERY') {
        setPasswordRecoveryPending(true)
      }

      if (nextSession?.user) {
        void fetchMemberships(nextSession.user.id)
      } else {
        setMemberships([])
        setActiveGroupId(null)
        setPasswordRecoveryPending(false)
        checkedWeekForGroupRef.current = null
      }
    })

    return () => {
      mounted = false
      subscription.unsubscribe()
    }
  }, [fetchMemberships])

  // Silently check and reset weekly season when active group loads
  useEffect(() => {
    if (!activeGroupId || !user) return
    if (checkedWeekForGroupRef.current === activeGroupId) return

    const targetGroup = memberships.find(
      (m) => m.group.id === activeGroupId
    )?.group
    if (targetGroup?.mode === 'trip') {
      checkedWeekForGroupRef.current = activeGroupId
      return
    }

    checkedWeekForGroupRef.current = activeGroupId

    let cancelled = false
    void (async () => {
      try {
        const { data: didReset, error } = await supabase.rpc(
          'check_and_reset_week',
          { p_group_id: activeGroupId }
        )
        if (cancelled) return
        if (error) {
          console.warn('No se pudo comprobar el reinicio semanal:', error.message)
          return
        }
        if (didReset) {
          void fetchMemberships(user.id)
        }
      } catch (err) {
        console.warn('No se pudo comprobar el reinicio semanal:', err)
      }
    })()

    return () => {
      cancelled = true
    }
  }, [activeGroupId, user, memberships, fetchMemberships])

  const selectGroup = useCallback((groupId: string) => {
    checkedWeekForGroupRef.current = null
    setActiveGroupId(groupId)
    writeStoredActiveGroupId(groupId)
  }, [])

  const createGroup = useCallback(
    async (
      name: string,
      nickname: string,
      options?: CreateGroupOptions
    ): Promise<Group> => {
      if (!user) throw new Error('Debes iniciar sesión primero')

      const mode: GroupMode = options?.mode === 'trip' ? 'trip' : 'weekly'
      const rpcArgs: Database['public']['Functions']['create_group_with_member']['Args'] =
        mode === 'trip'
          ? {
              p_name: name.trim(),
              p_nickname: nickname.trim(),
              p_mode: 'trip',
              p_trip_ends_at: options?.tripEndsAt ?? null,
            }
          : {
              p_name: name.trim(),
              p_nickname: nickname.trim(),
            }

      const { data, error } = await supabase.rpc(
        'create_group_with_member',
        rpcArgs
      )

      if (error) throw new Error(error.message)

      const createdGroup = data as Group
      writeStoredActiveGroupId(createdGroup.id)
      setActiveGroupId(createdGroup.id)
      checkedWeekForGroupRef.current = null
      await fetchMemberships(user.id)
      return createdGroup
    },
    [user, fetchMemberships]
  )

  const joinGroup = useCallback(
    async (inviteCode: string, nickname: string): Promise<Group> => {
      if (!user) throw new Error('Debes iniciar sesión primero')

      const { data, error } = await supabase.rpc('join_group_by_code', {
        p_invite_code: inviteCode.trim().toUpperCase(),
        p_nickname: nickname.trim(),
      })

      if (error) throw new Error(error.message)

      const joinedGroup = data as Group
      writeStoredActiveGroupId(joinedGroup.id)
      setActiveGroupId(joinedGroup.id)
      checkedWeekForGroupRef.current = null
      pendingJoinCodeRef.current = null
      setPendingJoinCode(null)
      clearPendingJoinCode()
      await fetchMemberships(user.id)
      return joinedGroup
    },
    [user, fetchMemberships]
  )

  const dismissPendingJoin = useCallback(() => {
    pendingJoinCodeRef.current = null
    setPendingJoinCode(null)
    clearPendingJoinCode()
  }, [])

  const clearPasswordRecovery = useCallback(() => {
    setPasswordRecoveryPending(false)
  }, [])

  const signOut = useCallback(async () => {
    try {
      await supabase.auth.signOut()
    } catch (err) {
      // Sin red: cerramos la sesión local igualmente
      console.warn('signOut remoto fallido, cerrando sesión local:', err)
      await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined)
    }
    writeStoredActiveGroupId(null)
    setActiveGroupId(null)
    setMemberships([])
    setPasswordRecoveryPending(false)
    checkedWeekForGroupRef.current = null
  }, [])

  const updateMemberProfile = useCallback(
    async (
      groupId: string,
      nickname: string,
      avatarEmoji: string | null,
      avatarUrl: string | null = null
    ): Promise<GroupMember> => {
      if (!user) throw new Error('Debes iniciar sesión primero')

      const { data, error } = await supabase.rpc('update_member_profile', {
        p_group_id: groupId,
        p_nickname: nickname.trim(),
        p_avatar_emoji: avatarEmoji ? avatarEmoji.trim() : null,
        p_avatar_url: avatarUrl ? avatarUrl.trim() : null,
      })

      if (error) throw new Error(error.message)

      await fetchMemberships(user.id)
      return data as GroupMember
    },
    [user, fetchMemberships]
  )

  const refreshMemberships = useCallback(async () => {
    if (!user) return
    await fetchMemberships(user.id)
  }, [user, fetchMemberships])

  const cleanupLocalGroupState = useCallback((groupId: string) => {
    clearGroupRouletteSpunStorage(groupId)
    clearStoredGroupRouletteChooser(groupId)
    if (readStoredActiveGroupId() === groupId) {
      writeStoredActiveGroupId(null)
    }
    if (checkedWeekForGroupRef.current === groupId) {
      checkedWeekForGroupRef.current = null
    }
  }, [])

  const leaveGroup = useCallback(
    async (groupId: string): Promise<LeaveGroupResult> => {
      if (!user) throw new Error('Debes iniciar sesión primero')

      const { data, error } = await supabase.rpc('leave_group', {
        p_group_id: groupId,
      })

      if (error) throw new Error(error.message)

      cleanupLocalGroupState(groupId)
      await fetchMemberships(user.id)

      setMemberships((prev) =>
        prev.some((m) => m.group.id === groupId)
          ? prev.filter((m) => m.group.id !== groupId)
          : prev
      )
      setActiveGroupId((prev) => (prev === groupId ? null : prev))

      const raw = data as Partial<LeaveGroupResult> | null
      const validActions: readonly LeaveGroupAction[] = [
        'left',
        'left_and_transferred',
        'group_deleted',
      ]
      const action: LeaveGroupAction =
        raw?.action && validActions.includes(raw.action) ? raw.action : 'left'

      return {
        action,
        new_leader_id:
          typeof raw?.new_leader_id === 'string' ? raw.new_leader_id : null,
      }
    },
    [user, cleanupLocalGroupState, fetchMemberships]
  )

  const deleteGroup = useCallback(
    async (groupId: string): Promise<void> => {
      if (!user) throw new Error('Debes iniciar sesión primero')

      const { error } = await supabase.rpc('delete_group', {
        p_group_id: groupId,
      })

      if (error) throw new Error(error.message)

      cleanupLocalGroupState(groupId)
      await fetchMemberships(user.id)

      setMemberships((prev) =>
        prev.some((m) => m.group.id === groupId)
          ? prev.filter((m) => m.group.id !== groupId)
          : prev
      )
      setActiveGroupId((prev) => (prev === groupId ? null : prev))
    },
    [user, cleanupLocalGroupState, fetchMemberships]
  )

  const activeMembership = useMemo(
    () => memberships.find((m) => m.group.id === activeGroupId) ?? memberships[0] ?? null,
    [memberships, activeGroupId]
  )

  return {
    session,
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
  }
}
