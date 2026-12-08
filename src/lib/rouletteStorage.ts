import { useCallback, useMemo, useSyncExternalStore } from 'react'
import type { GroupMode } from '../types/database'

const ROULETTE_SPUN_EVENT = 'pirra:roulette-spun'
const TRIP_ROULETTE_CYCLE_KEY = 'trip'
const inMemorySpunKeys = new Set<string>()

export function getRouletteWeekKey(currentWeekStart?: string | null): string {
  if (currentWeekStart) {
    const parsed = new Date(currentWeekStart)
    if (Number.isFinite(parsed.getTime())) {
      return new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Europe/Madrid',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(parsed)
    }
    return currentWeekStart.trim()
  }
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Madrid',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
}

export function getRouletteCycleKey(
  currentWeekStart?: string | null,
  groupMode?: GroupMode | null
): string {
  if (groupMode === 'trip') {
    return TRIP_ROULETTE_CYCLE_KEY
  }
  return getRouletteWeekKey(currentWeekStart)
}

export function buildRouletteSpunStorageKey(
  groupId: string,
  weekKey: string,
  userId: string
): string {
  return `pirra_roulette_spun_${groupId}_${weekKey}_${userId}`
}

export function readHasSpunThisWeek(storageKey: string): boolean {
  if (inMemorySpunKeys.has(storageKey)) return true
  if (typeof window === 'undefined') return false
  try {
    return window.localStorage.getItem(storageKey) !== null
  } catch {
    return false
  }
}

export function writeHasSpunThisWeek(storageKey: string): void {
  inMemorySpunKeys.add(storageKey)
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(storageKey, '1')
  } catch {
    // Ignorar errores de almacenamiento (modo privado o cuota)
  }
  window.dispatchEvent(new Event(ROULETTE_SPUN_EVENT))
}

export function clearGroupRouletteSpunStorage(groupId: string): void {
  if (!groupId) return
  const prefix = `pirra_roulette_spun_${groupId}_`

  for (const key of Array.from(inMemorySpunKeys)) {
    if (key.startsWith(prefix)) {
      inMemorySpunKeys.delete(key)
    }
  }

  if (typeof window === 'undefined') return
  try {
    const keysToRemove: string[] = []
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i)
      if (key && key.startsWith(prefix)) {
        keysToRemove.push(key)
      }
    }
    for (const key of keysToRemove) {
      window.localStorage.removeItem(key)
    }
  } catch {
    // Ignorar errores de almacenamiento (modo privado o cuota)
  }
  window.dispatchEvent(new Event(ROULETTE_SPUN_EVENT))
}

function subscribeRouletteSpun(onStoreChange: () => void): () => void {
  if (typeof window === 'undefined') return () => undefined
  window.addEventListener('storage', onStoreChange)
  window.addEventListener(ROULETTE_SPUN_EVENT, onStoreChange)
  return () => {
    window.removeEventListener('storage', onStoreChange)
    window.removeEventListener(ROULETTE_SPUN_EVENT, onStoreChange)
  }
}

export function useRouletteSpunThisWeek(
  groupId: string,
  currentWeekStart: string | null | undefined,
  userId: string,
  groupMode?: GroupMode | null
) {
  const cycleKey = useMemo(
    () => getRouletteCycleKey(currentWeekStart, groupMode),
    [currentWeekStart, groupMode]
  )
  const rouletteSpunStorageKey = useMemo(
    () => buildRouletteSpunStorageKey(groupId, cycleKey, userId),
    [groupId, cycleKey, userId]
  )

  const getSnapshot = useCallback(
    () => readHasSpunThisWeek(rouletteSpunStorageKey),
    [rouletteSpunStorageKey]
  )

  const hasSpunThisWeek = useSyncExternalStore(
    subscribeRouletteSpun,
    getSnapshot,
    () => false
  )

  const markSpunThisWeek = useCallback(() => {
    writeHasSpunThisWeek(rouletteSpunStorageKey)
  }, [rouletteSpunStorageKey])

  return {
    rouletteSpunStorageKey,
    hasSpunThisWeek,
    markSpunThisWeek,
  }
}
