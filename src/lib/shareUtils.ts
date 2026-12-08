import type { Bet, Group } from '../types/database'

export function getGroupInviteUrl(inviteCode: string): string {
  if (typeof window === 'undefined') {
    return `/?join=${inviteCode}`
  }
  return `${window.location.origin}/?join=${inviteCode}`
}

export function buildActiveBetWhatsAppMessage(
  bet: Pick<Bet, 'title' | 'option_a' | 'option_b'>,
  inviteCode: string
): string {
  const url = getGroupInviteUrl(inviteCode)
  return `🔥 Nueva apuesta en Pirra: "${bet.title}" (${bet.option_a} vs ${bet.option_b}) — Entra y empírrate antes de que cierre: ${url}`
}

export function buildWhatsAppShareMessage(
  group: Pick<Group, 'name' | 'invite_code' | 'weekly_stake'> &
    Partial<Pick<Group, 'mode'>>,
  leaderInfo?: { nickname: string; balance: number } | null
): string {
  const inviteUrl = getGroupInviteUrl(group.invite_code)
  const isTrip = group.mode === 'trip'
  const lines = [
    isTrip
      ? `✈️🔥 *¡Únete al viaje "${group.name}" en Pirra!*`
      : `🍺🔥 *¡Únete a "${group.name}" en Pirra!*`,
    leaderInfo
      ? `👑 Ahora mismo manda *${leaderInfo.nickname}* con ${leaderInfo.balance.toLocaleString('es-ES')} 🪙.`
      : `🎯 Demuestra quién manda en las apuestas del grupo.`,
    isTrip
      ? `🤝 *El Pacto del Viaje:* ${group.weekly_stake}`
      : `🤝 *El Pacto Semanal:* ${group.weekly_stake}`,
    isTrip
      ? `👇 Entra aquí antes de que acabe el viaje:\n${inviteUrl}`
      : `👇 Entra aquí antes de que cierre la semana:\n${inviteUrl}`,
  ]
  return lines.join('\n\n')
}

export async function copyTextToClipboard(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text)
  } catch {
    const textarea = document.createElement('textarea')
    textarea.value = text
    textarea.style.position = 'fixed'
    textarea.style.opacity = '0'
    document.body.appendChild(textarea)
    textarea.select()
    document.execCommand('copy')
    document.body.removeChild(textarea)
  }
}

export type WhatsAppShareResult = 'whatsapp' | 'copied'

export async function shareOnWhatsApp(
  message: string
): Promise<WhatsAppShareResult> {
  const waUrl = `https://wa.me/?text=${encodeURIComponent(message)}`

  try {
    const opened = window.open(waUrl, '_blank', 'noopener,noreferrer')
    if (opened) {
      return 'whatsapp'
    }
  } catch {
    // Fallback to clipboard below
  }

  await copyTextToClipboard(message)
  return 'copied'
}
