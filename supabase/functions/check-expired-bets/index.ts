/**
 * Supabase Edge Function: check-expired-bets
 * Busca apuestas abiertas cuyo tiempo ha finalizado (`status = 'open'`,
 * `closes_at <= now()`, `expiry_notified_at is null`), envía un aviso Web Push
 * a todos los miembros del grupo y marca `expiry_notified_at = now()` para no repetirlo.
 *
 * Despliegue:
 *   supabase functions deploy check-expired-bets --no-verify-jwt
 */

import { createClient } from 'npm:@supabase/supabase-js@2'
import * as webpush from "npm:web-push";

const corsHeaders: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

interface ExpiredBetRow {
  id: string
  group_id: string
  title: string
}

interface GroupMemberRow {
  group_id: string
  user_id: string
}

interface PushSubscriptionRow {
  id: string
  user_id: string
  endpoint: string
  p256dh: string
  auth: string
}

const HTTPS_ENDPOINT_REGEX = /^https:\/\/[^\s]{8,2000}$/i

function cleanEnvValue(value: string | undefined): string {
  if (!value) return ''
  return value.trim().replace(/^["']|["']$/g, '')
}

function timingSafeEqualStrings(a: string, b: string): boolean {
  const encoder = new TextEncoder()
  const aBytes = encoder.encode(a)
  const bBytes = encoder.encode(b)

  if (aBytes.length !== bBytes.length) {
    return false
  }

  let diff = 0
  for (let i = 0; i < aBytes.length; i += 1) {
    diff |= aBytes[i] ^ bBytes[i]
  }
  return diff === 0
}

function jsonResponse(data: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...corsHeaders,
      'Content-Type': 'application/json',
    },
  })
}

function getErrorStatusCode(reason: unknown): number | null {
  if (typeof reason !== 'object' || reason === null) {
    return null
  }
  if ('statusCode' in reason && typeof reason.statusCode === 'number') {
    return reason.statusCode
  }
  if ('status' in reason && typeof reason.status === 'number') {
    return reason.status
  }
  return null
}

const vapidPublicKey = cleanEnvValue(Deno.env.get('VAPID_PUBLIC_KEY'))
const vapidPrivateKey = cleanEnvValue(Deno.env.get('VAPID_PRIVATE_KEY'))
const vapidSubject =
  cleanEnvValue(Deno.env.get('VAPID_SUBJECT')) || 'mailto:soporte@pirra.app'

if (vapidPublicKey && vapidPrivateKey) {
  webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey)
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Método no permitido. Usa POST.' }, 405)
  }

  // 1. Verificar autorización mediante cabecera Authorization: Bearer <CRON_SECRET>
  const authHeader = req.headers.get('Authorization')
  const bearerMatch = authHeader?.match(/^Bearer\s+(.+)$/i)
  const token = bearerMatch?.[1]?.trim() ?? ''

  if (!token) {
    return jsonResponse(
      { error: 'No autorizado. Falta el token Bearer en Authorization.' },
      401
    )
  }

  const cronSecret = cleanEnvValue(Deno.env.get('CRON_SECRET'))
  if (!cronSecret) {
    return jsonResponse(
      { error: 'Falta configurar CRON_SECRET en el entorno de la función.' },
      500
    )
  }

  if (!timingSafeEqualStrings(token, cronSecret)) {
    return jsonResponse({ error: 'No autorizado. CRON_SECRET inválido.' }, 401)
  }

  // 2. Comprobar variables de entorno de Supabase y VAPID
  const supabaseUrl = cleanEnvValue(Deno.env.get('SUPABASE_URL'))
  const supabaseServiceRoleKey = cleanEnvValue(
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  )

  if (!supabaseUrl || !supabaseServiceRoleKey) {
    return jsonResponse(
      {
        error:
          'Faltan SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY en el entorno de la función.',
      },
      500
    )
  }

  if (!vapidPublicKey || !vapidPrivateKey) {
    return jsonResponse(
      {
        error:
          'Faltan VAPID_PUBLIC_KEY o VAPID_PRIVATE_KEY en las variables de entorno.',
      },
      500
    )
  }

  const supabaseAdmin = createClient(supabaseUrl, supabaseServiceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  })

  // 3. Buscar apuestas abiertas cuyo tiempo ya caducó y aún no han sido notificadas
  const nowIso = new Date().toISOString()
  const { data: candidateRows, error: betsError } = await supabaseAdmin
    .from('bets')
    .select('id, group_id, title')
    .eq('status', 'open')
    .lte('closes_at', nowIso)
    .is('expiry_notified_at', null)

  if (betsError) {
    console.error(
      'Error al consultar apuestas caducadas en check-expired-bets:',
      betsError.message
    )
    return jsonResponse({ error: betsError.message }, 500)
  }

  const candidates = (candidateRows ?? []) as ExpiredBetRow[]
  if (candidates.length === 0) {
    return jsonResponse({ processedBets: 0, sent: 0, failed: 0, removed: 0 })
  }

  // 4. Reclamar atómicamente cada apuesta marcando expiry_notified_at = now()
  const claimedBets: ExpiredBetRow[] = []
  const markIso = new Date().toISOString()

  for (const bet of candidates) {
    const { data: claimed, error: claimError } = await supabaseAdmin
      .from('bets')
      .update({ expiry_notified_at: markIso })
      .eq('id', bet.id)
      .eq('status', 'open')
      .is('expiry_notified_at', null)
      .select('id, group_id, title')
      .maybeSingle()

    if (claimError) {
      console.error(
        `Error al marcar expiry_notified_at en apuesta ${bet.id}:`,
        claimError.message
      )
      continue
    }

    if (claimed) {
      claimedBets.push(claimed as ExpiredBetRow)
    }
  }

  if (claimedBets.length === 0) {
    return jsonResponse({ processedBets: 0, sent: 0, failed: 0, removed: 0 })
  }

  // 5. Obtener miembros de los grupos afectados y sus suscripciones push
  const groupIds = [...new Set(claimedBets.map((b) => b.group_id))]

  const { data: memberRows, error: membersError } = await supabaseAdmin
    .from('group_members')
    .select('group_id, user_id')
    .in('group_id', groupIds)

  if (membersError) {
    console.error(
      'Error al obtener miembros de grupo en check-expired-bets:',
      membersError.message
    )
    return jsonResponse({ error: membersError.message }, 500)
  }

  const members = (memberRows ?? []) as GroupMemberRow[]
  const userIdsByGroupId = new Map<string, Set<string>>()
  const allUserIds = new Set<string>()

  for (const m of members) {
    if (!m.user_id) continue
    allUserIds.add(m.user_id)
    const set = userIdsByGroupId.get(m.group_id)
    if (set) {
      set.add(m.user_id)
    } else {
      userIdsByGroupId.set(m.group_id, new Set([m.user_id]))
    }
  }

  if (allUserIds.size === 0) {
    return jsonResponse({
      processedBets: claimedBets.length,
      sent: 0,
      failed: 0,
      removed: 0,
    })
  }

  const { data: subscriptionRows, error: subscriptionsError } =
    await supabaseAdmin
      .from('push_subscriptions')
      .select('id, user_id, endpoint, p256dh, auth')
      .in('user_id', [...allUserIds])

  if (subscriptionsError) {
    console.error(
      'Error al obtener suscripciones push en check-expired-bets:',
      subscriptionsError.message
    )
    return jsonResponse({ error: subscriptionsError.message }, 500)
  }

  const validSubscriptions = (
    (subscriptionRows ?? []) as PushSubscriptionRow[]
  ).filter((sub) => HTTPS_ENDPOINT_REGEX.test(sub.endpoint))

  const subscriptionsByUserId = new Map<string, PushSubscriptionRow[]>()
  for (const sub of validSubscriptions) {
    const list = subscriptionsByUserId.get(sub.user_id)
    if (list) {
      list.push(sub)
    } else {
      subscriptionsByUserId.set(sub.user_id, [sub])
    }
  }

  // 6. Enviar avisos Web Push a todo el grupo por cada apuesta caducada
  let sent = 0
  let failed = 0
  const expiredSubscriptionIds = new Set<string>()

  for (const bet of claimedBets) {
    const groupUserIds = userIdsByGroupId.get(bet.group_id)
    if (!groupUserIds || groupUserIds.size === 0) continue

    const targetSubscriptions: PushSubscriptionRow[] = []
    for (const uid of groupUserIds) {
      const subs = subscriptionsByUserId.get(uid)
      if (subs) {
        targetSubscriptions.push(...subs)
      }
    }

    if (targetSubscriptions.length === 0) continue

    const notificationPayload = JSON.stringify({
      title: 'Pirra',
      body: `⏰ ¿Qué pasó al final con "${bet.title.trim()}"? Entra y resuélvela`,
      url: '/',
    })

    const results = await Promise.allSettled(
      targetSubscriptions.map((sub) =>
        webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: {
              p256dh: sub.p256dh,
              auth: sub.auth,
            },
          },
          notificationPayload,
          { urgency: 'high', TTL: 86400 }
        )
      )
    )

    results.forEach((result, index) => {
      if (result.status === 'fulfilled') {
        sent += 1
        return
      }

      failed += 1
      const statusCode = getErrorStatusCode(result.reason)
      if (statusCode === 410 || statusCode === 404) {
        expiredSubscriptionIds.add(targetSubscriptions[index].id)
      } else {
        console.error(
          `Fallo al enviar check-expired-bets a suscripción ${targetSubscriptions[index].id}:`,
          result.reason
        )
      }
    })
  }

  // 7. Limpiar suscripciones obsoletas (410 / 404)
  if (expiredSubscriptionIds.size > 0) {
    const { error: deleteError } = await supabaseAdmin
      .from('push_subscriptions')
      .delete()
      .in('id', [...expiredSubscriptionIds])

    if (deleteError) {
      console.error(
        'Error al eliminar suscripciones expiradas en check-expired-bets:',
        deleteError.message
      )
    }
  }

  return jsonResponse({
    processedBets: claimedBets.length,
    sent,
    failed,
    removed: expiredSubscriptionIds.size,
  })
})
