/**
 * Supabase Edge Function: daily-nudge
 * Envía una notificación Web Push diaria con un mensaje aleatorio y desenfadado
 * a todos los usuarios suscritos en `public.push_subscriptions`.
 *
 * Comandos para configurar secretos y desplegar:
 *   supabase secrets set CRON_SECRET="<tu_cron_secret>" VAPID_PUBLIC_KEY="<tu_vapid_public_key>" VAPID_PRIVATE_KEY="<tu_vapid_private_key>" VAPID_SUBJECT="mailto:soporte@pirra.app"
 *   supabase functions deploy daily-nudge --no-verify-jwt
 *
 * Nota: Se despliega con `--no-verify-jwt` porque la autenticación se realiza
 * comparando la cabecera `Authorization: Bearer <CRON_SECRET>`.
 */

import { createClient } from 'npm:@supabase/supabase-js@2'
import * as webpush from "npm:web-push";

const corsHeaders: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

interface PushSubscriptionRow {
  id: string
  user_id: string
  endpoint: string
  p256dh: string
  auth: string
}

interface GroupMemberRow {
  user_id: string
  group_id: string
}

interface GroupRow {
  id: string
  mode: 'weekly' | 'trip' | null
  trip_ends_at: string | null
}

const DAILY_NUDGE_COPYS: readonly string[] = [
  '🔥 ¿Nadie se atreve hoy? Lanza una apuesta antes de que se enfríe el grupo',
  '🪙 Tus monedas están cogiendo polvo… Entra y pica a tus colegas',
  '👀 ¿Quién va a pagar el Pacto Semanal este domingo? Revisa el ranking',
  '🎲 Hay silencios que huelen a miedo… ¿Qué apuesta toca hoy en el grupo?',
  '⚡ Un minutito en Pirra y dejas el grupo calentito para toda la tarde',
  '🏆 El trono del grupo no se defiende solo. Entra a ver cómo van las apuestas',
  '🍻 Menos hablar por WhatsApp y más jugarse las monedas en Pirra',
  '🎯 ¿Hoy vienes de vidente o sigues en el fondo de la tabla? ¡Empírrate!',
]

const HTTPS_ENDPOINT_REGEX = /^https:\/\/[^\s"'<>]{8,2000}$/i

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

  // 3. Consultar todas las suscripciones activas en public.push_subscriptions
  const { data: subscriptionRows, error: subscriptionsError } =
    await supabaseAdmin
      .from('push_subscriptions')
      .select('id, user_id, endpoint, p256dh, auth')

  if (subscriptionsError) {
    console.error(
      'Error al obtener suscripciones push en daily-nudge:',
      subscriptionsError.message
    )
    return jsonResponse({ error: subscriptionsError.message }, 500)
  }

  const validSubscriptions = (
    (subscriptionRows ?? []) as PushSubscriptionRow[]
  ).filter((sub) => HTTPS_ENDPOINT_REGEX.test(sub.endpoint))
  if (validSubscriptions.length === 0) {
    return jsonResponse({ sent: 0, failed: 0, removed: 0 })
  }

  // 3.1 Excluir usuarios que solo pertenezcan a grupos en Modo Viaje ya terminados (trip_ends_at <= now())
  const subscribedUserIds = [
    ...new Set(validSubscriptions.map((sub) => sub.user_id).filter(Boolean)),
  ]
  if (subscribedUserIds.length === 0) {
    return jsonResponse({ sent: 0, failed: 0, removed: 0 })
  }

  const { data: memberRows, error: membersError } = await supabaseAdmin
    .from('group_members')
    .select('user_id, group_id')
    .in('user_id', subscribedUserIds)

  if (membersError) {
    console.error(
      'Error al obtener membresías en daily-nudge:',
      membersError.message
    )
    return jsonResponse({ error: membersError.message }, 500)
  }

  const memberships = (memberRows ?? []) as GroupMemberRow[]
  const groupIds = [
    ...new Set(memberships.map((m) => m.group_id).filter(Boolean)),
  ]
  if (groupIds.length === 0) {
    return jsonResponse({ sent: 0, failed: 0, removed: 0 })
  }

  const nowMs = Date.now()
  const nowIso = new Date(nowMs).toISOString()
  const { data: activeGroupRows, error: groupsError } = await supabaseAdmin
    .from('groups')
    .select('id, mode, trip_ends_at')
    .in('id', groupIds)
    .or(`mode.neq.trip,trip_ends_at.gt.${nowIso}`)

  if (groupsError) {
    console.error(
      'Error al filtrar grupos activos en daily-nudge:',
      groupsError.message
    )
    return jsonResponse({ error: groupsError.message }, 500)
  }

  const activeGroupIds = new Set(
    ((activeGroupRows ?? []) as GroupRow[])
      .filter((group) => {
        if (group.mode === 'trip') {
          if (!group.trip_ends_at) return false
          const endsMs = new Date(group.trip_ends_at).getTime()
          return Number.isFinite(endsMs) && endsMs > nowMs
        }
        return true
      })
      .map((group) => group.id)
  )

  const eligibleUserIds = new Set<string>()
  for (const membership of memberships) {
    if (activeGroupIds.has(membership.group_id)) {
      eligibleUserIds.add(membership.user_id)
    }
  }

  const subscriptions = validSubscriptions.filter((sub) =>
    eligibleUserIds.has(sub.user_id)
  )
  if (subscriptions.length === 0) {
    return jsonResponse({ sent: 0, failed: 0, removed: 0 })
  }

  // 4. Elegir un copy aleatorio del listado para la notificación del día
  const randomIndex = Math.floor(Math.random() * DAILY_NUDGE_COPYS.length)
  const chosenCopy = DAILY_NUDGE_COPYS[randomIndex]

  const notificationPayload = JSON.stringify({
    title: 'Pirra',
    body: chosenCopy,
    url: '/',
  })

  // 5. Enviar notificaciones Web Push en paralelo
  const results = await Promise.allSettled(
    subscriptions.map((sub) =>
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

  let sent = 0
  let failed = 0
  const expiredSubscriptionIds: string[] = []

  results.forEach((result, index) => {
    if (result.status === 'fulfilled') {
      sent += 1
      return
    }

    failed += 1
    const statusCode = getErrorStatusCode(result.reason)

    // 410 Gone o 404 Not Found indican que el endpoint ya no es válido
    if (statusCode === 410 || statusCode === 404) {
      expiredSubscriptionIds.push(subscriptions[index].id)
    } else {
      console.error(
        `Fallo al enviar daily-nudge a suscripción ${subscriptions[index].id}:`,
        result.reason
      )
    }
  })

  // 6. Limpiar automáticamente suscripciones expiradas (410 / 404)
  if (expiredSubscriptionIds.length > 0) {
    const { error: deleteError } = await supabaseAdmin
      .from('push_subscriptions')
      .delete()
      .in('id', expiredSubscriptionIds)

    if (deleteError) {
      console.error(
        'Error al eliminar suscripciones expiradas en daily-nudge:',
        deleteError.message
      )
    }
  }

  return jsonResponse({
    sent,
    failed,
    removed: expiredSubscriptionIds.length,
  })
})
