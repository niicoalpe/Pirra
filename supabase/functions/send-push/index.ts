/**
 * Supabase Edge Function: send-push
 * Envía notificaciones Web Push a los miembros de un grupo excluyendo al autor de la acción.
 *
 * Comandos para configurar secretos y desplegar:
 *   supabase secrets set VAPID_PUBLIC_KEY="<tu_vapid_public_key>" VAPID_PRIVATE_KEY="<tu_vapid_private_key>" VAPID_SUBJECT="mailto:soporte@pirra.app"
 *   supabase functions deploy send-push --no-verify-jwt
 *
 * Nota: SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY están disponibles automáticamente en el entorno
 * de Supabase Edge Functions. Compatible también con llamadas internas autenticadas con CRON_SECRET
 * o SUPABASE_SERVICE_ROLE_KEY.
 */

import { createClient } from 'npm:@supabase/supabase-js@2'
import * as webpush from 'npm:web-push'

const DEFAULT_ALLOWED_ORIGINS = [
  'https://pirra.pages.dev',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
]

function getAllowedOrigins(): string[] {
  const raw = cleanEnvValue(Deno.env.get('ALLOWED_ORIGINS'))
  if (!raw) return DEFAULT_ALLOWED_ORIGINS
  const parsed = raw
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean)
  return parsed.length > 0 ? parsed : DEFAULT_ALLOWED_ORIGINS
}

function getCorsHeaders(req: Request): Record<string, string> {
  const allowedOrigins = getAllowedOrigins()
  const origin = req.headers.get('Origin')?.trim().replace(/\/+$/, '') ?? ''
  const headers: Record<string, string> = {
    'Access-Control-Allow-Headers':
      'authorization, x-client-info, apikey, content-type, x-cron-secret',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  }
  if (origin && allowedOrigins.includes(origin)) {
    headers['Access-Control-Allow-Origin'] = origin
  }
  return headers
}

type PushEventType =
  | 'bet_created'
  | 'wager_placed'
  | 'all_voted'
  | 'bet_resolved'
  | 'stake_updated'

const ALLOWED_EVENT_TYPES = new Set<PushEventType>([
  'bet_created',
  'wager_placed',
  'all_voted',
  'bet_resolved',
  'stake_updated',
])

const ONCE_PER_BET_EVENTS = new Set<PushEventType>([
  'bet_created',
  'all_voted',
  'bet_resolved',
])

interface SendPushRequestBody {
  group_id?: unknown
  title?: unknown
  body?: unknown
  url?: unknown
  bet_id?: unknown
  sender_member_id?: unknown
  member_id?: unknown
  event_type?: unknown
  exclude_user_id?: unknown
}

interface GroupRow {
  id: string
}

interface GroupMemberRow {
  id: string
  user_id: string
  nickname: string
}

interface BetRow {
  id: string
  group_id: string
  title: string
  status: string
  vetoed_member_ids: string[] | null
}

interface WagerUserRow {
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
const HTTPS_ENDPOINT_REGEX = /^https:\/\/[^\s]{8,2000}$/i

const MAX_REQUEST_BYTES = 8_192
const MAX_RAW_TITLE_LENGTH = 300
const MAX_RAW_BODY_LENGTH = 1_000
const MAX_TITLE_LENGTH = 80
const MAX_BODY_LENGTH = 240
const MAX_URL_LENGTH = 200

const DEDUPE_WINDOW_MS = 8_000
const RATE_LIMIT_WINDOW_MS = 15_000
const RATE_LIMIT_MAX_REQUESTS = 10
const MAX_TRACKED_KEYS = 2_000

const recentPushDedupeMap = new Map<string, number>()
const actorBurstMap = new Map<string, number[]>()

function pruneAntiSpamMaps(now: number): void {
  if (recentPushDedupeMap.size > 0) {
    for (const [key, ts] of recentPushDedupeMap) {
      if (now - ts >= DEDUPE_WINDOW_MS) {
        recentPushDedupeMap.delete(key)
      }
    }
    if (recentPushDedupeMap.size > MAX_TRACKED_KEYS) {
      recentPushDedupeMap.clear()
    }
  }

  if (actorBurstMap.size > 0) {
    for (const [actor, timestamps] of actorBurstMap) {
      const recent = timestamps.filter((ts) => now - ts < RATE_LIMIT_WINDOW_MS)
      if (recent.length === 0) {
        actorBurstMap.delete(actor)
      } else {
        actorBurstMap.set(actor, recent)
      }
    }
    if (actorBurstMap.size > MAX_TRACKED_KEYS) {
      actorBurstMap.clear()
    }
  }
}

function isRateLimited(actorKey: string, now: number): boolean {
  const recent = (actorBurstMap.get(actorKey) ?? []).filter(
    (ts) => now - ts < RATE_LIMIT_WINDOW_MS
  )
  if (recent.length >= RATE_LIMIT_MAX_REQUESTS) {
    actorBurstMap.set(actorKey, recent)
    return true
  }
  recent.push(now)
  actorBurstMap.set(actorKey, recent)
  return false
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

function sanitizeText(raw: string): string {
  let cleaned = ''
  for (let i = 0; i < raw.length; i += 1) {
    const code = raw.charCodeAt(i)
    cleaned += code <= 0x1f || code === 0x7f ? ' ' : raw[i]
  }
  return cleaned.replace(/\s+/g, ' ').trim()
}

function truncateText(text: string, maxLength: number): string {
  if (text.length <= maxLength) return text
  return `${text.slice(0, maxLength - 1).trimEnd()}…`
}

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

function parseOptionalUuid(
  rawValue: unknown,
  fieldName: string
): { value: string | null; error: string | null } {
  if (rawValue === undefined || rawValue === null || rawValue === '') {
    return { value: null, error: null }
  }
  if (typeof rawValue !== 'string') {
    return { value: null, error: `El campo ${fieldName} no es válido.` }
  }
  const trimmed = rawValue.trim()
  if (!trimmed) {
    return { value: null, error: null }
  }
  if (!UUID_REGEX.test(trimmed)) {
    return { value: null, error: `El campo ${fieldName} debe ser un UUID válido.` }
  }
  return { value: trimmed, error: null }
}

function cleanEnvValue(value: string | undefined): string {
  if (!value) return ''
  return value.trim().replace(/^["']|["']$/g, '')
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
  const corsHeaders = getCorsHeaders(req)

  const jsonResponse = (
    data: Record<string, unknown>,
    status = 200
  ): Response =>
    new Response(JSON.stringify(data), {
      status,
      headers: {
        ...corsHeaders,
        'Content-Type': 'application/json',
      },
    })

  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Método no permitido. Usa POST.' }, 405)
  }

  const contentLengthHeader = req.headers.get('content-length')
  if (
    contentLengthHeader &&
    Number.parseInt(contentLengthHeader, 10) > MAX_REQUEST_BYTES
  ) {
    return jsonResponse(
      { error: 'El cuerpo de la petición excede el tamaño máximo permitido.' },
      413
    )
  }

  const supabaseUrl = cleanEnvValue(Deno.env.get('SUPABASE_URL'))
  const supabaseServiceRoleKey = cleanEnvValue(
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  )
  const cronSecret = cleanEnvValue(Deno.env.get('CRON_SECRET'))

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

  // 1. Autenticación: soporta llamadas internas (CRON_SECRET / SERVICE_ROLE) y JWT de usuario
  const authHeader = req.headers.get('Authorization')
  const bearerMatch = authHeader?.match(/^Bearer\s+(.+)$/i)
  const token = bearerMatch?.[1]?.trim() ?? ''
  const headerCronSecret = req.headers.get('x-cron-secret')?.trim() ?? ''

  const isCronAuthorized = Boolean(
    cronSecret &&
      ((token && timingSafeEqualStrings(token, cronSecret)) ||
        (headerCronSecret &&
          timingSafeEqualStrings(headerCronSecret, cronSecret)))
  )
  const isServiceRoleAuthorized = Boolean(
    token && timingSafeEqualStrings(token, supabaseServiceRoleKey)
  )
  const isInternalCall = isCronAuthorized || isServiceRoleAuthorized

  let authenticatedUserId: string | null = null

  if (!isInternalCall) {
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

    authenticatedUserId = user.id
  }

  // 2. Leer y validar el cuerpo JSON y límites de longitud
  let rawText: string
  try {
    rawText = await req.text()
  } catch {
    return jsonResponse(
      { error: 'No se pudo leer el cuerpo de la petición.' },
      400
    )
  }

  if (rawText.length > MAX_REQUEST_BYTES) {
    return jsonResponse(
      { error: 'El cuerpo de la petición excede el tamaño máximo permitido.' },
      413
    )
  }

  let parsedJson: unknown
  try {
    parsedJson = JSON.parse(rawText)
  } catch {
    return jsonResponse(
      { error: 'El cuerpo de la petición no es un JSON válido.' },
      400
    )
  }

  if (
    typeof parsedJson !== 'object' ||
    parsedJson === null ||
    Array.isArray(parsedJson)
  ) {
    return jsonResponse(
      { error: 'El cuerpo de la petición debe ser un objeto JSON.' },
      400
    )
  }

  const rawBody = parsedJson as SendPushRequestBody

  const groupId =
    typeof rawBody.group_id === 'string' ? rawBody.group_id.trim() : ''

  if (typeof rawBody.title !== 'string' || typeof rawBody.body !== 'string') {
    return jsonResponse(
      { error: 'Los campos group_id, title y body son obligatorios.' },
      400
    )
  }

  if (
    rawBody.title.length > MAX_RAW_TITLE_LENGTH ||
    rawBody.body.length > MAX_RAW_BODY_LENGTH
  ) {
    return jsonResponse(
      {
        error: `Los campos title (máx. ${MAX_RAW_TITLE_LENGTH}) o body (máx. ${MAX_RAW_BODY_LENGTH}) superan el límite permitido.`,
      },
      400
    )
  }

  const cleanTitle = sanitizeText(rawBody.title)
  const cleanBody = sanitizeText(rawBody.body)

  if (!groupId || !cleanTitle || !cleanBody) {
    return jsonResponse(
      { error: 'Los campos group_id, title y body son obligatorios.' },
      400
    )
  }

  if (!UUID_REGEX.test(groupId)) {
    return jsonResponse(
      { error: 'El identificador de grupo no es válido.' },
      400
    )
  }

  const title = truncateText(cleanTitle, MAX_TITLE_LENGTH)
  let body = truncateText(cleanBody, MAX_BODY_LENGTH)
  const url = sanitizeInternalPath(rawBody.url)

  const parsedSenderMember = parseOptionalUuid(
    rawBody.sender_member_id ?? rawBody.member_id,
    'sender_member_id'
  )
  if (parsedSenderMember.error) {
    return jsonResponse({ error: parsedSenderMember.error }, 400)
  }

  const parsedBetId = parseOptionalUuid(rawBody.bet_id, 'bet_id')
  if (parsedBetId.error) {
    return jsonResponse({ error: parsedBetId.error }, 400)
  }

  const parsedInternalExcludeUser = parseOptionalUuid(
    rawBody.exclude_user_id,
    'exclude_user_id'
  )
  if (parsedInternalExcludeUser.error) {
    return jsonResponse({ error: parsedInternalExcludeUser.error }, 400)
  }

  let effectiveEventType: PushEventType | null = null
  if (rawBody.event_type !== undefined && rawBody.event_type !== null) {
    if (
      typeof rawBody.event_type !== 'string' ||
      !ALLOWED_EVENT_TYPES.has(rawBody.event_type as PushEventType)
    ) {
      return jsonResponse({ error: 'El campo event_type no es válido.' }, 400)
    }
    effectiveEventType = rawBody.event_type as PushEventType
  }

  // 3. Verificar en BD (service role) que group_id existe y validar membresía / sender_member_id / bet_id
  const [groupResult, membersResult] = await Promise.all([
    supabaseAdmin
      .from('groups')
      .select('id')
      .eq('id', groupId)
      .maybeSingle(),
    supabaseAdmin
      .from('group_members')
      .select('id, user_id, nickname')
      .eq('group_id', groupId),
  ])

  if (groupResult.error) {
    console.error('Error al comprobar el grupo:', groupResult.error.message)
    return jsonResponse({ error: groupResult.error.message }, 500)
  }

  const groupRow = groupResult.data as GroupRow | null
  if (!groupRow) {
    return jsonResponse({ error: 'El grupo indicado no existe.' }, 404)
  }

  if (membersResult.error) {
    console.error(
      'Error al obtener miembros del grupo:',
      membersResult.error.message
    )
    return jsonResponse({ error: membersResult.error.message }, 500)
  }

  const groupMembers = (membersResult.data ?? []) as GroupMemberRow[]

  let callerMember: GroupMemberRow | null = null
  if (!isInternalCall) {
    callerMember =
      groupMembers.find((m) => m.user_id === authenticatedUserId) ?? null
    if (!callerMember) {
      return jsonResponse(
        { error: 'Prohibido. No eres miembro de este grupo.' },
        403
      )
    }
  }

  let excludedUserId: string | null = isInternalCall
    ? parsedInternalExcludeUser.value
    : authenticatedUserId

  if (parsedSenderMember.value) {
    const senderMember =
      groupMembers.find(
        (m) =>
          m.id === parsedSenderMember.value ||
          (isInternalCall && m.user_id === parsedSenderMember.value)
      ) ?? null

    if (!senderMember) {
      return jsonResponse(
        { error: 'El miembro remitente no pertenece al grupo indicado.' },
        403
      )
    }

    if (!isInternalCall && senderMember.user_id !== authenticatedUserId) {
      return jsonResponse(
        {
          error:
            'Prohibido. El miembro remitente no coincide con el usuario autenticado.',
        },
        403
      )
    }

    if (isInternalCall && !excludedUserId) {
      excludedUserId = senderMember.user_id
    }
  }

  let verifiedBet: BetRow | null = null
  if (parsedBetId.value) {
    const { data: betData, error: betError } = await supabaseAdmin
      .from('bets')
      .select('id, group_id, title, status, vetoed_member_ids')
      .eq('id', parsedBetId.value)
      .maybeSingle()

    if (betError) {
      console.error('Error al verificar apuesta en send-push:', betError.message)
      return jsonResponse({ error: betError.message }, 500)
    }

    const betRow = betData as BetRow | null
    if (!betRow || betRow.group_id !== groupId) {
      return jsonResponse(
        { error: 'La apuesta indicada no existe o no pertenece a este grupo.' },
        403
      )
    }

    verifiedBet = betRow
  }

  // 4. Sincronización autoritativa en servidor para "Ya habéis apostado todos" con eligibleMemberCount
  const isWagerNotification =
    verifiedBet !== null &&
    (effectiveEventType === 'wager_placed' ||
      effectiveEventType === 'all_voted' ||
      (!effectiveEventType &&
        (body.includes('Ya habéis apostado todos') ||
          body.includes('se ha empirrado en'))))

  if (isWagerNotification && verifiedBet) {
    const { data: wagerRows, error: wagersError } = await supabaseAdmin
      .from('wagers')
      .select('user_id')
      .eq('bet_id', verifiedBet.id)

    if (!wagersError && Array.isArray(wagerRows)) {
      const vetoedSet = new Set<string>(
        Array.isArray(verifiedBet.vetoed_member_ids)
          ? verifiedBet.vetoed_member_ids
          : []
      )
      const eligibleMembers = groupMembers.filter(
        (m) => !vetoedSet.has(m.user_id) && !vetoedSet.has(m.id)
      )
      const eligibleMemberCount = eligibleMembers.length
      const wagerUserIds = new Set(
        (wagerRows as WagerUserRow[]).map((w) => w.user_id)
      )

      const allEligibleVoted =
        groupMembers.length >= 2 &&
        eligibleMemberCount >= 1 &&
        eligibleMembers.every((m) => wagerUserIds.has(m.user_id))

      const cleanBetTitle = verifiedBet.title.trim()

      if (allEligibleVoted && effectiveEventType !== 'all_voted') {
        effectiveEventType = 'all_voted'
        body = truncateText(
          `⏰ Ya habéis apostado todos en "${cleanBetTitle}". En cuanto pase, ¡entra y resuélvela!`,
          MAX_BODY_LENGTH
        )
      } else if (!allEligibleVoted && effectiveEventType === 'all_voted') {
        effectiveEventType = 'wager_placed'
        const actorName = callerMember?.nickname?.trim() || 'Un colega'
        body = truncateText(
          `🔥 ${actorName} se ha empirrado en "${cleanBetTitle}"`,
          MAX_BODY_LENGTH
        )
      }
    }
  }

  // 5. Control básico anti-spam y prevención de duplicados cercanos en el tiempo
  const now = Date.now()
  pruneAntiSpamMaps(now)

  if (!isInternalCall && authenticatedUserId) {
    if (isRateLimited(`${groupId}:${authenticatedUserId}`, now)) {
      return jsonResponse(
        { error: 'Demasiadas notificaciones seguidas. Espera unos segundos.' },
        429
      )
    }
  }

  let dedupeKey: string
  if (
    verifiedBet &&
    effectiveEventType &&
    ONCE_PER_BET_EVENTS.has(effectiveEventType)
  ) {
    dedupeKey = `bet-once:${groupId}:${verifiedBet.id}:${effectiveEventType}`
  } else if (verifiedBet) {
    dedupeKey = `bet-actor:${groupId}:${verifiedBet.id}:${effectiveEventType ?? 'custom'}:${excludedUserId ?? 'internal'}`
  } else {
    dedupeKey = `group-msg:${groupId}:${effectiveEventType ?? 'custom'}:${excludedUserId ?? 'internal'}:${title}:${body}`
  }

  const lastSentAt = recentPushDedupeMap.get(dedupeKey)
  if (lastSentAt !== undefined && now - lastSentAt < DEDUPE_WINDOW_MS) {
    return jsonResponse({
      sent: 0,
      failed: 0,
      removed: 0,
      deduplicated: true,
    })
  }
  recentPushDedupeMap.set(dedupeKey, now)

  // 6. Obtener destinatarios del grupo excluyendo al autor de la acción
  const recipientUserIds = [
    ...new Set(
      groupMembers
        .map((row) => row.user_id)
        .filter((id) => Boolean(id) && id !== excludedUserId)
    ),
  ]

  if (recipientUserIds.length === 0) {
    return jsonResponse({ sent: 0, failed: 0, removed: 0 })
  }

  // 7. Obtener suscripciones push de los destinatarios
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

  const subscriptions = (
    (subscriptionRows ?? []) as PushSubscriptionRow[]
  ).filter((sub) => HTTPS_ENDPOINT_REGEX.test(sub.endpoint))

  if (subscriptions.length === 0) {
    return jsonResponse({ sent: 0, failed: 0, removed: 0 })
  }

  // 8. Enviar notificaciones Web Push en paralelo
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

  // 9. Limpiar suscripciones obsoletas (410 / 404)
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
