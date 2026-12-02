import type { Bet, BetOption, Wager } from '../types/database'

export interface CountdownInfo {
  expired: boolean
  isUrgent: boolean
  label: string
}

function pad2(n: number): string {
  return String(Math.max(0, Math.floor(n))).padStart(2, '0')
}

export function formatCountdown(closesAt: string, nowMs: number): CountdownInfo {
  const targetMs = new Date(closesAt).getTime()
  const diffMs = targetMs - nowMs

  if (!Number.isFinite(targetMs) || diffMs <= 0) {
    return {
      expired: true,
      isUrgent: false,
      label: 'Cerrada',
    }
  }

  const totalSeconds = Math.floor(diffMs / 1000)
  const days = Math.floor(totalSeconds / 86400)
  const hours = Math.floor((totalSeconds % 86400) / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60

  const timePart = `${pad2(hours)}:${pad2(minutes)}:${pad2(seconds)}`
  const label = days > 0 ? `${days}d ${timePart}` : timePart

  return {
    expired: false,
    isUrgent: diffMs < 30 * 60 * 1000,
    label,
  }
}

export function formatMultiplier(multiplier: number | null): string {
  if (multiplier === null || !Number.isFinite(multiplier)) return '—'
  return `x${multiplier.toFixed(2)}`
}

export function formatRelativeDate(isoDate: string): string {
  const date = new Date(isoDate)
  if (!Number.isFinite(date.getTime())) return ''
  const diffSec = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000))
  if (diffSec < 60) return 'ahora'
  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) return `hace ${diffMin}m`
  const diffHours = Math.floor(diffMin / 60)
  if (diffHours < 24) return `hace ${diffHours}h`
  const diffDays = Math.floor(diffHours / 24)
  if (diffDays < 7) return `hace ${diffDays}d`
  return date.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })
}

export type ResolutionOutcome =
  | { status: 'did_not_participate' }
  | { status: 'refunded'; staked: number; payout: number; net: 0 }
  | { status: 'won'; staked: number; payout: number; net: number }
  | { status: 'lost'; staked: number; payout: 0; net: number }

export interface BetStats {
  poolA: number
  poolB: number
  countA: number
  countB: number
  totalWagered: number
  bonusPot: number
  totalPot: number
  percentA: number
  percentB: number
  multiplierA: number | null
  multiplierB: number | null
  myWager: Wager | null
  estimatedMyPayout: number | null
  resolution: ResolutionOutcome | null
}

export function computeBetStats(
  bet: Bet,
  wagers: Wager[],
  currentUserId: string
): BetStats {
  let poolA = 0
  let poolB = 0
  let countA = 0
  let countB = 0
  let myWager: Wager | null = null

  for (const w of wagers) {
    if (w.chosen_option === 'A') {
      poolA += w.amount
      countA += 1
    } else {
      poolB += w.amount
      countB += 1
    }
    if (w.user_id === currentUserId) {
      myWager = w
    }
  }

  const totalWagered = poolA + poolB
  const bonusPot = bet.bonus_pot ?? 0
  const totalPot = totalWagered + bonusPot

  const percentA = totalWagered > 0 ? Math.round((poolA / totalWagered) * 100) : 0
  const percentB = totalWagered > 0 ? 100 - percentA : 0

  const multiplierA = poolA > 0 ? totalPot / poolA : null
  const multiplierB = poolB > 0 ? totalPot / poolB : null

  let estimatedMyPayout: number | null = null
  if (myWager) {
    const myPool = myWager.chosen_option === 'A' ? poolA : poolB
    if (myPool > 0) {
      estimatedMyPayout = Math.floor((myWager.amount * totalPot) / myPool)
    }
  }

  let resolution: ResolutionOutcome | null = null
  if (bet.status === 'resolved' && bet.winner_option) {
    if (!myWager) {
      resolution = { status: 'did_not_participate' }
    } else {
      const winningPool = bet.winner_option === 'A' ? poolA : poolB
      if (winningPool === 0) {
        resolution = {
          status: 'refunded',
          staked: myWager.amount,
          payout: myWager.amount,
          net: 0,
        }
      } else if (myWager.chosen_option === bet.winner_option) {
        const payout = Math.floor((myWager.amount * totalPot) / winningPool)
        resolution = {
          status: 'won',
          staked: myWager.amount,
          payout,
          net: payout - myWager.amount,
        }
      } else {
        resolution = {
          status: 'lost',
          staked: myWager.amount,
          payout: 0,
          net: -myWager.amount,
        }
      }
    }
  }

  return {
    poolA,
    poolB,
    countA,
    countB,
    totalWagered,
    bonusPot,
    totalPot,
    percentA,
    percentB,
    multiplierA,
    multiplierB,
    myWager,
    estimatedMyPayout,
    resolution,
  }
}

export function getOptionLabel(bet: Bet, option: BetOption): string {
  return option === 'A' ? bet.option_a : bet.option_b
}

export interface WeeklyCloseCalculation {
  closesAt: Date
  sundayLimit: Date
  wasClamped: boolean
  isWeekClosed: boolean
}

/**
 * Devuelve el domingo actual de la semana (lunes-domingo) a las 23:59.
 */
export function getCurrentWeekSundayLimit(nowMs: number = Date.now()): Date {
  const limit = new Date(nowMs)
  const daysUntilSunday = (7 - limit.getDay()) % 7
  limit.setDate(limit.getDate() + daysUntilSunday)
  limit.setHours(23, 59, 59, 0)
  return limit
}

/**
 * Calcula la fecha de cierre para una duración en horas, ajustándola
 * automáticamente al domingo actual a las 23:59 si se supera el límite semanal.
 */
export function computeClosesAtForDuration(
  durationHours: number,
  nowMs: number = Date.now()
): WeeklyCloseCalculation {
  const sundayLimit = getCurrentWeekSundayLimit(nowMs)
  const rawClosesAt = new Date(nowMs + durationHours * 60 * 60 * 1000)
  const wasClamped = rawClosesAt.getTime() > sundayLimit.getTime()
  const closesAt = wasClamped ? sundayLimit : rawClosesAt
  const isWeekClosed = closesAt.getTime() <= nowMs

  return {
    closesAt,
    sundayLimit,
    wasClamped,
    isWeekClosed,
  }
}

export function formatClosesAtLabel(
  closesAt: Date,
  nowMs: number = Date.now()
): string {
  const now = new Date(nowMs)
  const timeStr = closesAt.toLocaleTimeString('es-ES', {
    hour: '2-digit',
    minute: '2-digit',
  })

  const startOfToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate()
  ).getTime()
  const startOfTarget = new Date(
    closesAt.getFullYear(),
    closesAt.getMonth(),
    closesAt.getDate()
  ).getTime()
  const diffDays = Math.round((startOfTarget - startOfToday) / 86400000)

  if (diffDays === 0) {
    return `hoy a las ${timeStr}`
  }
  if (diffDays === 1) {
    return `mañana a las ${timeStr}`
  }

  const weekday = closesAt.toLocaleDateString('es-ES', { weekday: 'long' })
  return `${weekday} a las ${timeStr}`
}
