/**
 * Supabase Edge Function: send-push
 * Envía notificaciones Web Push a los miembros de un grupo excluyendo al autor de la acción.
 *
 * Comandos para configurar secretos y desplegar:
 *   supabase secrets set VAPID_PUBLIC_KEY="<tu_vapid_public_key>" VAPID_PRIVATE_KEY="<tu_vapid_private_key>" VAPID_SUBJECT="mailto:soporte@pirra.app"
 *   supabase functions deploy send-push
 *
 * Nota: SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY están disponibles automáticamente en el entorno de Supabase Edge Functions.
 */

import { createClient } from 'npm:@supabase/supabase-js@2'
import * as webpush from "npm:web-push";

const corsHeaders: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

interface SendPushRequestBody {
  group_id?: unknown
  title?: unknown
  body?: unknown
  url?: unknown
}

interface GroupMemberRow {
  user_id: string
}

interface PushSubscriptionRow {
  id: string
  user_id: string
  endpoint: string
  p256dh: string
  auth: string
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const HTTPS_ENDPOINT_REGEX = /^https:\/\/[^\s"'<>]{8,2000}$/i
const MAX_TITLE_LENGTH = 80
const MAX_BODY_LENGTH = 240
const MAX_URL_LENGTH = 200

function sanitizeInternalPath(rawUrl: unknown): string {
  if (typeof rawUrl !== 'string') return '/'
  const trimmed = rawUrl.trim()
  if (
    !trimmed ||
    trimmed.length > MAX_URL_LENGTH ||
    !trimmed.startsWith('/') ||
    trimmed.startsWith('//') ||
    /[\s"'<>\\]/.test(trimmed)
  ) {
    return '/'
  }
  return trimmed
}

function cleanEnvValue(value: string | undefined): string {
  if (!value) return ''
  return value.trim().replace(/^["']|["']$/g, '')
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

  const supabaseAdmin = createClient(supabaseUrl, supabaseServiceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  })

  // 1. Autenticar sesión mediante el token Bearer de Authorization
  const authHeader = req.headers.get('Authorization')
  const bearerMatch = authHeader?.match(/^Bearer\s+(.+)$/i)
  const token = bearerMatch?.[1]?.trim() ?? ''

  if (!token) {
    return jsonResponse(
      { error: 'No autorizado. Falta el token Bearer en Authorization.' },
      401
    )
  }

  const { data: authData, error: authError } =
    await supabaseAdmin.auth.getUser(token)
  const user = authData?.user

  if (authError || !user) {
    return jsonResponse(
      { error: 'No autorizado. Sesión inválida o expirada.' },
      401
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

  let rawBody: SendPushRequestBody
  try {
    rawBody = (await req.json()) as SendPushRequestBody
  } catch {
    return jsonResponse({ error: 'El cuerpo de la petición no es un JSON válido.' }, 400)
  }

  // Se ignora cualquier exclude_user_id enviado por el cliente; siempre se usa user.id verificado
  const groupId =
    typeof rawBody.group_id === 'string' ? rawBody.group_id.trim() : ''
  const title =
    typeof rawBody.title === 'string'
      ? rawBody.title.trim().slice(0, MAX_TITLE_LENGTH)
      : ''
  const body =
    typeof rawBody.body === 'string'
      ? rawBody.body.trim().slice(0, MAX_BODY_LENGTH)
      : ''
  const url = sanitizeInternalPath(rawBody.url)

  if (!groupId || !title || !body) {
    return jsonResponse(
      { error: 'Los campos group_id, title y body son obligatorios.' },
      400
    )
  }

  if (!UUID_REGEX.test(groupId)) {
    return jsonResponse({ error: 'El identificador de grupo no es válido.' }, 400)
  }

  // 2. Comprobar que el usuario autenticado pertenece realmente a group_id
  const { data: callerMembership, error: membershipError } =
    await supabaseAdmin
      .from('group_members')
      .select('user_id')
      .eq('group_id', groupId)
      .eq('user_id', user.id)
      .maybeSingle()

  if (membershipError) {
    if (membershipError.code === '22P02') {
      return jsonResponse(
        { error: 'No perteneces al grupo indicado.' },
        403
      )
    }
    console.error(
      'Error al comprobar membresía del grupo:',
      membershipError.message
    )
    return jsonResponse({ error: membershipError.message }, 500)
  }

  if (!callerMembership) {
    return jsonResponse(
      { error: 'Prohibido. No eres miembro de este grupo.' },
      403
    )
  }

  // 3. Obtener miembros del grupo excluyendo siempre a user.id del token verificado
  const { data: memberRows, error: membersError } = await supabaseAdmin
    .from('group_members')
    .select('user_id')
    .eq('group_id', groupId)
    .neq('user_id', user.id)

  if (membersError) {
    console.error('Error al obtener miembros del grupo:', membersError.message)
    return jsonResponse({ error: membersError.message }, 500)
  }

  const recipientUserIds = [
    ...new Set(
      ((memberRows ?? []) as GroupMemberRow[])
        .map((row) => row.user_id)
        .filter((id) => Boolean(id) && id !== user.id)
    ),
  ]

  if (recipientUserIds.length === 0) {
    return jsonResponse({ sent: 0, failed: 0, removed: 0 })
  }

  // 4. Obtener suscripciones push de los destinatarios
  const { data: subscriptionRows, error: subscriptionsError } =
    await supabaseAdmin
      .from('push_subscriptions')
      .select('id, user_id, endpoint, p256dh, auth')
      .in('user_id', recipientUserIds)

  if (subscriptionsError) {
    console.error(
      'Error al obtener suscripciones push:',
      subscriptionsError.message
    )
    return jsonResponse({ error: subscriptionsError.message }, 500)
  }

  const subscriptions = ((subscriptionRows ?? []) as PushSubscriptionRow[]).filter(
    (sub) => HTTPS_ENDPOINT_REGEX.test(sub.endpoint)
  )
  if (subscriptions.length === 0) {
    return jsonResponse({ sent: 0, failed: 0, removed: 0 })
  }

  // 5. Enviar notificaciones Web Push en paralelo
  const notificationPayload = JSON.stringify({ title, body, url })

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
        `Fallo al enviar push a suscripción ${subscriptions[index].id}:`,
        result.reason
      )
    }
  })

  // 6. Limpiar suscripciones obsoletas (410 / 404)
  if (expiredSubscriptionIds.length > 0) {
    const { error: deleteError } = await supabaseAdmin
      .from('push_subscriptions')
      .delete()
      .in('id', expiredSubscriptionIds)

    if (deleteError) {
      console.error(
        'Error al eliminar suscripciones expiradas:',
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
