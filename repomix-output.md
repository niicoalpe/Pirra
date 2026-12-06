This file is a merged representation of the entire codebase, combined into a single document by Repomix.

# File Summary

## Purpose
This file contains a packed representation of the entire repository's contents.
It is designed to be easily consumable by AI systems for analysis, code review,
or other automated processes.

## File Format
The content is organized as follows:
1. This summary section
2. Repository information
3. Directory structure
4. Repository files (if enabled)
5. Multiple file entries, each consisting of:
  a. A header with the file path (## File: path/to/file)
  b. The full contents of the file in a code block

## Usage Guidelines
- This file should be treated as read-only. Any changes should be made to the
  original repository files, not this packed version.
- When processing this file, use the file path to distinguish
  between different files in the repository.
- Be aware that this file may contain sensitive information. Handle it with
  the same level of security as you would the original repository.

## Notes
- Some files may have been excluded based on .gitignore rules and Repomix's configuration
- Binary files are not included in this packed representation. Please refer to the Repository Structure section for a complete list of file paths, including binary files
- Files matching patterns in .gitignore are excluded
- Files matching default ignore patterns are excluded
- Files are sorted by Git change count (files with more changes are at the bottom)

# Directory Structure
````
public/
  apple-touch-icon.png
  favicon.svg
  icons.svg
  pwa-192x192.png
  pwa-512x512.png
src/
  assets/
    hero.png
    react.svg
    vite.svg
  components/
    AuthScreen.tsx
    BetCard.tsx
    BetsFeed.tsx
    CreateBetForm.tsx
    EmpirrarModal.tsx
    GroupOnboarding.tsx
    Header.tsx
    ProofImageModal.tsx
    PushPromptBanner.tsx
    RankingTab.tsx
    ResolveBetModal.tsx
    ShareCardButton.tsx
  hooks/
    useGroupBets.ts
    useGroupRanking.ts
    usePirraSession.ts
  lib/
    betUtils.ts
    imageUtils.ts
    pushNotifications.ts
    shareUtils.ts
    storyCardGenerator.ts
    supabase.ts
  types/
    database.ts
  App.css
  App.tsx
  index.css
  main.tsx
  sw.ts
  vite-env.d.ts
supabase/
  functions/
    send-push/
      index.ts
  migrations/
    001_initial_schema.sql
    002_bet_participant_counts.sql
    003_weekly_stake_and_fixes.sql
    004_bet_reactions.sql
    005_push_subscriptions.sql
.env.example
.gitignore
.oxlintrc.json
index.html
package.json
README.md
tsconfig.app.json
tsconfig.json
tsconfig.node.json
tsconfig.sw.json
vite.config.ts
````

# Files

## File: supabase/functions/send-push/index.ts
````typescript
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
import webpush from 'npm:web-push'

const corsHeaders: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

interface SendPushRequestBody {
  group_id?: unknown
  exclude_user_id?: unknown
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

  if (!vapidPublicKey || !vapidPrivateKey) {
    return jsonResponse(
      {
        error:
          'Faltan VAPID_PUBLIC_KEY o VAPID_PRIVATE_KEY en las variables de entorno.',
      },
      500
    )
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

  let rawBody: SendPushRequestBody
  try {
    rawBody = (await req.json()) as SendPushRequestBody
  } catch {
    return jsonResponse({ error: 'El cuerpo de la petición no es un JSON válido.' }, 400)
  }

  const groupId =
    typeof rawBody.group_id === 'string' ? rawBody.group_id.trim() : ''
  const excludeUserId =
    typeof rawBody.exclude_user_id === 'string' &&
    rawBody.exclude_user_id.trim().length > 0
      ? rawBody.exclude_user_id.trim()
      : null
  const title = typeof rawBody.title === 'string' ? rawBody.title.trim() : ''
  const body = typeof rawBody.body === 'string' ? rawBody.body.trim() : ''
  const url =
    typeof rawBody.url === 'string' && rawBody.url.trim().length > 0
      ? rawBody.url.trim()
      : '/'

  if (!groupId || !title || !body) {
    return jsonResponse(
      { error: 'Los campos group_id, title y body son obligatorios.' },
      400
    )
  }

  const supabaseAdmin = createClient(supabaseUrl, supabaseServiceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  })

  // 1. Obtener miembros del grupo excluyendo a quien disparó la acción
  let membersQuery = supabaseAdmin
    .from('group_members')
    .select('user_id')
    .eq('group_id', groupId)

  if (excludeUserId) {
    membersQuery = membersQuery.neq('user_id', excludeUserId)
  }

  const { data: memberRows, error: membersError } = await membersQuery

  if (membersError) {
    console.error('Error al obtener miembros del grupo:', membersError.message)
    return jsonResponse({ error: membersError.message }, 500)
  }

  const recipientUserIds = [
    ...new Set(
      ((memberRows ?? []) as GroupMemberRow[])
        .map((row) => row.user_id)
        .filter(Boolean)
    ),
  ]

  if (recipientUserIds.length === 0) {
    return jsonResponse({ sent: 0, failed: 0, removed: 0 })
  }

  // 2. Obtener suscripciones push de los destinatarios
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

  const subscriptions = (subscriptionRows ?? []) as PushSubscriptionRow[]
  if (subscriptions.length === 0) {
    return jsonResponse({ sent: 0, failed: 0, removed: 0 })
  }

  // 3. Enviar notificaciones Web Push en paralelo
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
        notificationPayload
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

  // 4. Limpiar suscripciones obsoletas (410 / 404)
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
````

## File: public/favicon.svg
````xml
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" rx="112" fill="#09090b" />
  <rect x="16" y="16" width="480" height="480" rx="96" fill="none" stroke="#27272a" stroke-width="8" />
  <path
    d="M176 384V128h112c56 0 96 36 96 88s-40 88-96 88h-48v80h-64zm64-136h44c24 0 38-12 38-32s-14-32-38-32h-44v64z"
    fill="#a3e635"
  />
  <circle cx="364" cy="348" r="28" fill="#f43f5e" />
</svg>
````

## File: public/icons.svg
````xml
<svg xmlns="http://www.w3.org/2000/svg">
  <symbol id="bluesky-icon" viewBox="0 0 16 17">
    <g clip-path="url(#bluesky-clip)"><path fill="#08060d" d="M7.75 7.735c-.693-1.348-2.58-3.86-4.334-5.097-1.68-1.187-2.32-.981-2.74-.79C.188 2.065.1 2.812.1 3.251s.241 3.602.398 4.13c.52 1.744 2.367 2.333 4.07 2.145-2.495.37-4.71 1.278-1.805 4.512 3.196 3.309 4.38-.71 4.987-2.746.608 2.036 1.307 5.91 4.93 2.746 2.72-2.746.747-4.143-1.747-4.512 1.702.189 3.55-.4 4.07-2.145.156-.528.397-3.691.397-4.13s-.088-1.186-.575-1.406c-.42-.19-1.06-.395-2.741.79-1.755 1.24-3.64 3.752-4.334 5.099"/></g>
    <defs><clipPath id="bluesky-clip"><path fill="#fff" d="M.1.85h15.3v15.3H.1z"/></clipPath></defs>
  </symbol>
  <symbol id="discord-icon" viewBox="0 0 20 19">
    <path fill="#08060d" d="M16.224 3.768a14.5 14.5 0 0 0-3.67-1.153c-.158.286-.343.67-.47.976a13.5 13.5 0 0 0-4.067 0c-.128-.306-.317-.69-.476-.976A14.4 14.4 0 0 0 3.868 3.77C1.546 7.28.916 10.703 1.231 14.077a14.7 14.7 0 0 0 4.5 2.306q.545-.748.965-1.587a9.5 9.5 0 0 1-1.518-.74q.191-.14.372-.293c2.927 1.369 6.107 1.369 8.999 0q.183.152.372.294-.723.437-1.52.74.418.838.963 1.588a14.6 14.6 0 0 0 4.504-2.308c.37-3.911-.63-7.302-2.644-10.309m-9.13 8.234c-.878 0-1.599-.82-1.599-1.82 0-.998.705-1.82 1.6-1.82.894 0 1.614.82 1.599 1.82.001 1-.705 1.82-1.6 1.82m5.91 0c-.878 0-1.599-.82-1.599-1.82 0-.998.705-1.82 1.6-1.82.893 0 1.614.82 1.599 1.82 0 1-.706 1.82-1.6 1.82"/>
  </symbol>
  <symbol id="documentation-icon" viewBox="0 0 21 20">
    <path fill="none" stroke="#aa3bff" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.35" d="m15.5 13.333 1.533 1.322c.645.555.967.833.967 1.178s-.322.623-.967 1.179L15.5 18.333m-3.333-5-1.534 1.322c-.644.555-.966.833-.966 1.178s.322.623.966 1.179l1.534 1.321"/>
    <path fill="none" stroke="#aa3bff" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.35" d="M17.167 10.836v-4.32c0-1.41 0-2.117-.224-2.68-.359-.906-1.118-1.621-2.08-1.96-.599-.21-1.349-.21-2.848-.21-2.623 0-3.935 0-4.983.369-1.684.591-3.013 1.842-3.641 3.428C3 6.449 3 7.684 3 10.154v2.122c0 2.558 0 3.838.706 4.726q.306.383.713.671c.76.536 1.79.64 3.581.66"/>
    <path fill="none" stroke="#aa3bff" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.35" d="M3 10a2.78 2.78 0 0 1 2.778-2.778c.555 0 1.209.097 1.748-.047.48-.129.854-.503.982-.982.145-.54.048-1.194.048-1.749a2.78 2.78 0 0 1 2.777-2.777"/>
  </symbol>
  <symbol id="github-icon" viewBox="0 0 19 19">
    <path fill="#08060d" fill-rule="evenodd" d="M9.356 1.85C5.05 1.85 1.57 5.356 1.57 9.694a7.84 7.84 0 0 0 5.324 7.44c.387.079.528-.168.528-.376 0-.182-.013-.805-.013-1.454-2.165.467-2.616-.935-2.616-.935-.349-.91-.864-1.143-.864-1.143-.71-.48.051-.48.051-.48.787.051 1.2.805 1.2.805.695 1.194 1.817.857 2.268.649.064-.507.27-.857.49-1.052-1.728-.182-3.545-.857-3.545-3.87 0-.857.31-1.558.8-2.104-.078-.195-.349-1 .077-2.078 0 0 .657-.208 2.14.805a7.5 7.5 0 0 1 1.946-.26c.657 0 1.328.092 1.946.26 1.483-1.013 2.14-.805 2.14-.805.426 1.078.155 1.883.078 2.078.502.546.799 1.247.799 2.104 0 3.013-1.818 3.675-3.558 3.87.284.247.528.714.528 1.454 0 1.052-.012 1.896-.012 2.156 0 .208.142.455.528.377a7.84 7.84 0 0 0 5.324-7.441c.013-4.338-3.48-7.844-7.773-7.844" clip-rule="evenodd"/>
  </symbol>
  <symbol id="social-icon" viewBox="0 0 20 20">
    <path fill="none" stroke="#aa3bff" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.35" d="M12.5 6.667a4.167 4.167 0 1 0-8.334 0 4.167 4.167 0 0 0 8.334 0"/>
    <path fill="none" stroke="#aa3bff" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.35" d="M2.5 16.667a5.833 5.833 0 0 1 8.75-5.053m3.837.474.513 1.035c.07.144.257.282.414.309l.93.155c.596.1.736.536.307.965l-.723.73a.64.64 0 0 0-.152.531l.207.903c.164.715-.213.991-.84.618l-.872-.52a.63.63 0 0 0-.577 0l-.872.52c-.624.373-1.003.094-.84-.618l.207-.903a.64.64 0 0 0-.152-.532l-.723-.729c-.426-.43-.289-.864.306-.964l.93-.156a.64.64 0 0 0 .412-.31l.513-1.034c.28-.562.735-.562 1.012 0"/>
  </symbol>
  <symbol id="x-icon" viewBox="0 0 19 19">
    <path fill="#08060d" fill-rule="evenodd" d="M1.893 1.98c.052.072 1.245 1.769 2.653 3.77l2.892 4.114c.183.261.333.48.333.486s-.068.089-.152.183l-.522.593-.765.867-3.597 4.087c-.375.426-.734.834-.798.905a1 1 0 0 0-.118.148c0 .01.236.017.664.017h.663l.729-.83c.4-.457.796-.906.879-.999a692 692 0 0 0 1.794-2.038c.034-.037.301-.34.594-.675l.551-.624.345-.392a7 7 0 0 1 .34-.374c.006 0 .93 1.306 2.052 2.903l2.084 2.965.045.063h2.275c1.87 0 2.273-.003 2.266-.021-.008-.02-1.098-1.572-3.894-5.547-2.013-2.862-2.28-3.246-2.273-3.266.008-.019.282-.332 2.085-2.38l2-2.274 1.567-1.782c.022-.028-.016-.03-.65-.03h-.674l-.3.342a871 871 0 0 1-1.782 2.025c-.067.075-.405.458-.75.852a100 100 0 0 1-.803.91c-.148.172-.299.344-.99 1.127-.304.343-.32.358-.345.327-.015-.019-.904-1.282-1.976-2.808L6.365 1.85H1.8zm1.782.91 8.078 11.294c.772 1.08 1.413 1.973 1.425 1.984.016.017.241.02 1.05.017l1.03-.004-2.694-3.766L7.796 5.75 5.722 2.852l-1.039-.004-1.039-.004z" clip-rule="evenodd"/>
  </symbol>
</svg>
````

## File: src/assets/react.svg
````xml
<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" aria-hidden="true" role="img" class="iconify iconify--logos" width="35.93" height="32" preserveAspectRatio="xMidYMid meet" viewBox="0 0 256 228"><path fill="#00D8FF" d="M210.483 73.824a171.49 171.49 0 0 0-8.24-2.597c.465-1.9.893-3.777 1.273-5.621c6.238-30.281 2.16-54.676-11.769-62.708c-13.355-7.7-35.196.329-57.254 19.526a171.23 171.23 0 0 0-6.375 5.848a155.866 155.866 0 0 0-4.241-3.917C100.759 3.829 77.587-4.822 63.673 3.233C50.33 10.957 46.379 33.89 51.995 62.588a170.974 170.974 0 0 0 1.892 8.48c-3.28.932-6.445 1.924-9.474 2.98C17.309 83.498 0 98.307 0 113.668c0 15.865 18.582 31.778 46.812 41.427a145.52 145.52 0 0 0 6.921 2.165a167.467 167.467 0 0 0-2.01 9.138c-5.354 28.2-1.173 50.591 12.134 58.266c13.744 7.926 36.812-.22 59.273-19.855a145.567 145.567 0 0 0 5.342-4.923a168.064 168.064 0 0 0 6.92 6.314c21.758 18.722 43.246 26.282 56.54 18.586c13.731-7.949 18.194-32.003 12.4-61.268a145.016 145.016 0 0 0-1.535-6.842c1.62-.48 3.21-.974 4.76-1.488c29.348-9.723 48.443-25.443 48.443-41.52c0-15.417-17.868-30.326-45.517-39.844Zm-6.365 70.984c-1.4.463-2.836.91-4.3 1.345c-3.24-10.257-7.612-21.163-12.963-32.432c5.106-11 9.31-21.767 12.459-31.957c2.619.758 5.16 1.557 7.61 2.4c23.69 8.156 38.14 20.213 38.14 29.504c0 9.896-15.606 22.743-40.946 31.14Zm-10.514 20.834c2.562 12.94 2.927 24.64 1.23 33.787c-1.524 8.219-4.59 13.698-8.382 15.893c-8.067 4.67-25.32-1.4-43.927-17.412a156.726 156.726 0 0 1-6.437-5.87c7.214-7.889 14.423-17.06 21.459-27.246c12.376-1.098 24.068-2.894 34.671-5.345a134.17 134.17 0 0 1 1.386 6.193ZM87.276 214.515c-7.882 2.783-14.16 2.863-17.955.675c-8.075-4.657-11.432-22.636-6.853-46.752a156.923 156.923 0 0 1 1.869-8.499c10.486 2.32 22.093 3.988 34.498 4.994c7.084 9.967 14.501 19.128 21.976 27.15a134.668 134.668 0 0 1-4.877 4.492c-9.933 8.682-19.886 14.842-28.658 17.94ZM50.35 144.747c-12.483-4.267-22.792-9.812-29.858-15.863c-6.35-5.437-9.555-10.836-9.555-15.216c0-9.322 13.897-21.212 37.076-29.293c2.813-.98 5.757-1.905 8.812-2.773c3.204 10.42 7.406 21.315 12.477 32.332c-5.137 11.18-9.399 22.249-12.634 32.792a134.718 134.718 0 0 1-6.318-1.979Zm12.378-84.26c-4.811-24.587-1.616-43.134 6.425-47.789c8.564-4.958 27.502 2.111 47.463 19.835a144.318 144.318 0 0 1 3.841 3.545c-7.438 7.987-14.787 17.08-21.808 26.988c-12.04 1.116-23.565 2.908-34.161 5.309a160.342 160.342 0 0 1-1.76-7.887Zm110.427 27.268a347.8 347.8 0 0 0-7.785-12.803c8.168 1.033 15.994 2.404 23.343 4.08c-2.206 7.072-4.956 14.465-8.193 22.045a381.151 381.151 0 0 0-7.365-13.322Zm-45.032-43.861c5.044 5.465 10.096 11.566 15.065 18.186a322.04 322.04 0 0 0-30.257-.006c4.974-6.559 10.069-12.652 15.192-18.18ZM82.802 87.83a323.167 323.167 0 0 0-7.227 13.238c-3.184-7.553-5.909-14.98-8.134-22.152c7.304-1.634 15.093-2.97 23.209-3.984a321.524 321.524 0 0 0-7.848 12.897Zm8.081 65.352c-8.385-.936-16.291-2.203-23.593-3.793c2.26-7.3 5.045-14.885 8.298-22.6a321.187 321.187 0 0 0 7.257 13.246c2.594 4.48 5.28 8.868 8.038 13.147Zm37.542 31.03c-5.184-5.592-10.354-11.779-15.403-18.433c4.902.192 9.899.29 14.978.29c5.218 0 10.376-.117 15.453-.343c-4.985 6.774-10.018 12.97-15.028 18.486Zm52.198-57.817c3.422 7.8 6.306 15.345 8.596 22.52c-7.422 1.694-15.436 3.058-23.88 4.071a382.417 382.417 0 0 0 7.859-13.026a347.403 347.403 0 0 0 7.425-13.565Zm-16.898 8.101a358.557 358.557 0 0 1-12.281 19.815a329.4 329.4 0 0 1-23.444.823c-7.967 0-15.716-.248-23.178-.732a310.202 310.202 0 0 1-12.513-19.846h.001a307.41 307.41 0 0 1-10.923-20.627a310.278 310.278 0 0 1 10.89-20.637l-.001.001a307.318 307.318 0 0 1 12.413-19.761c7.613-.576 15.42-.876 23.31-.876H128c7.926 0 15.743.303 23.354.883a329.357 329.357 0 0 1 12.335 19.695a358.489 358.489 0 0 1 11.036 20.54a329.472 329.472 0 0 1-11 20.722Zm22.56-122.124c8.572 4.944 11.906 24.881 6.52 51.026c-.344 1.668-.73 3.367-1.15 5.09c-10.622-2.452-22.155-4.275-34.23-5.408c-7.034-10.017-14.323-19.124-21.64-27.008a160.789 160.789 0 0 1 5.888-5.4c18.9-16.447 36.564-22.941 44.612-18.3ZM128 90.808c12.625 0 22.86 10.235 22.86 22.86s-10.235 22.86-22.86 22.86s-22.86-10.235-22.86-22.86s10.235-22.86 22.86-22.86Z"></path></svg>
````

## File: src/assets/vite.svg
````xml
<svg xmlns="http://www.w3.org/2000/svg" width="77" height="47" fill="none" aria-labelledby="vite-logo-title" viewBox="0 0 77 47"><title id="vite-logo-title">Vite</title><style>.parenthesis{fill:#000}@media (prefers-color-scheme:dark){.parenthesis{fill:#fff}}</style><path fill="#9135ff" d="M40.151 45.71c-.663.844-2.02.374-2.02-.699V34.708a2.26 2.26 0 0 0-2.262-2.262H24.493c-.92 0-1.457-1.04-.92-1.788l7.479-10.471c1.07-1.498 0-3.578-1.842-3.578H15.443c-.92 0-1.456-1.04-.92-1.788l9.696-13.576c.213-.297.556-.474.92-.474h28.894c.92 0 1.456 1.04.92 1.788l-7.48 10.472c-1.07 1.497 0 3.578 1.842 3.578h11.376c.944 0 1.474 1.087.89 1.83L40.153 45.712z"/><mask id="a" width="48" height="47" x="14" y="0" maskUnits="userSpaceOnUse" style="mask-type:alpha"><path fill="#000" d="M40.047 45.71c-.663.843-2.02.374-2.02-.699V34.708a2.26 2.26 0 0 0-2.262-2.262H24.389c-.92 0-1.457-1.04-.92-1.788l7.479-10.472c1.07-1.497 0-3.578-1.842-3.578H15.34c-.92 0-1.456-1.04-.92-1.788l9.696-13.575c.213-.297.556-.474.92-.474H53.93c.92 0 1.456 1.04.92 1.788L47.37 13.03c-1.07 1.498 0 3.578 1.842 3.578h11.376c.944 0 1.474 1.088.89 1.831L40.049 45.712z"/></mask><g mask="url(#a)"><g filter="url(#b)"><ellipse cx="5.508" cy="14.704" fill="#eee6ff" rx="5.508" ry="14.704" transform="rotate(269.814 20.96 11.29)scale(-1 1)"/></g><g filter="url(#c)"><ellipse cx="10.399" cy="29.851" fill="#eee6ff" rx="10.399" ry="29.851" transform="rotate(89.814 -16.902 -8.275)scale(1 -1)"/></g><g filter="url(#d)"><ellipse cx="5.508" cy="30.487" fill="#8900ff" rx="5.508" ry="30.487" transform="rotate(89.814 -19.197 -7.127)scale(1 -1)"/></g><g filter="url(#e)"><ellipse cx="5.508" cy="30.599" fill="#8900ff" rx="5.508" ry="30.599" transform="rotate(89.814 -25.928 4.177)scale(1 -1)"/></g><g filter="url(#f)"><ellipse cx="5.508" cy="30.599" fill="#8900ff" rx="5.508" ry="30.599" transform="rotate(89.814 -25.738 5.52)scale(1 -1)"/></g><g filter="url(#g)"><ellipse cx="14.072" cy="22.078" fill="#eee6ff" rx="14.072" ry="22.078" transform="rotate(93.35 31.245 55.578)scale(-1 1)"/></g><g filter="url(#h)"><ellipse cx="3.47" cy="21.501" fill="#8900ff" rx="3.47" ry="21.501" transform="rotate(89.009 35.419 55.202)scale(-1 1)"/></g><g filter="url(#i)"><ellipse cx="3.47" cy="21.501" fill="#8900ff" rx="3.47" ry="21.501" transform="rotate(89.009 35.419 55.202)scale(-1 1)"/></g><g filter="url(#j)"><ellipse cx="14.592" cy="9.743" fill="#8900ff" rx="4.407" ry="29.108" transform="rotate(39.51 14.592 9.743)"/></g><g filter="url(#k)"><ellipse cx="61.728" cy="-5.321" fill="#8900ff" rx="4.407" ry="29.108" transform="rotate(37.892 61.728 -5.32)"/></g><g filter="url(#l)"><ellipse cx="55.618" cy="7.104" fill="#00c2ff" rx="5.971" ry="9.665" transform="rotate(37.892 55.618 7.104)"/></g><g filter="url(#m)"><ellipse cx="12.326" cy="39.103" fill="#8900ff" rx="4.407" ry="29.108" transform="rotate(37.892 12.326 39.103)"/></g><g filter="url(#n)"><ellipse cx="12.326" cy="39.103" fill="#8900ff" rx="4.407" ry="29.108" transform="rotate(37.892 12.326 39.103)"/></g><g filter="url(#o)"><ellipse cx="49.857" cy="30.678" fill="#8900ff" rx="4.407" ry="29.108" transform="rotate(37.892 49.857 30.678)"/></g><g filter="url(#p)"><ellipse cx="52.623" cy="33.171" fill="#00c2ff" rx="5.971" ry="15.297" transform="rotate(37.892 52.623 33.17)"/></g></g><path d="M6.919 0c-9.198 13.166-9.252 33.575 0 46.789h6.215c-9.25-13.214-9.196-33.623 0-46.789zm62.424 0h-6.215c9.198 13.166 9.252 33.575 0 46.789h6.215c9.25-13.214 9.196-33.623 0-46.789" class="parenthesis"/><defs><filter id="b" width="60.045" height="41.654" x="-5.564" y="16.92" color-interpolation-filters="sRGB" filterUnits="userSpaceOnUse"><feFlood flood-opacity="0" result="BackgroundImageFix"/><feBlend in="SourceGraphic" in2="BackgroundImageFix" result="shape"/><feGaussianBlur result="effect1_foregroundBlur_2002_17286" stdDeviation="7.659"/></filter><filter id="c" width="90.34" height="51.437" x="-40.407" y="-6.762" color-interpolation-filters="sRGB" filterUnits="userSpaceOnUse"><feFlood flood-opacity="0" result="BackgroundImageFix"/><feBlend in="SourceGraphic" in2="BackgroundImageFix" result="shape"/><feGaussianBlur result="effect1_foregroundBlur_2002_17286" stdDeviation="7.659"/></filter><filter id="d" width="79.355" height="29.4" x="-35.435" y="2.801" color-interpolation-filters="sRGB" filterUnits="userSpaceOnUse"><feFlood flood-opacity="0" result="BackgroundImageFix"/><feBlend in="SourceGraphic" in2="BackgroundImageFix" result="shape"/><feGaussianBlur result="effect1_foregroundBlur_2002_17286" stdDeviation="4.596"/></filter><filter id="e" width="79.579" height="29.4" x="-30.84" y="20.8" color-interpolation-filters="sRGB" filterUnits="userSpaceOnUse"><feFlood flood-opacity="0" result="BackgroundImageFix"/><feBlend in="SourceGraphic" in2="BackgroundImageFix" result="shape"/><feGaussianBlur result="effect1_foregroundBlur_2002_17286" stdDeviation="4.596"/></filter><filter id="f" width="79.579" height="29.4" x="-29.307" y="21.949" color-interpolation-filters="sRGB" filterUnits="userSpaceOnUse"><feFlood flood-opacity="0" result="BackgroundImageFix"/><feBlend in="SourceGraphic" in2="BackgroundImageFix" result="shape"/><feGaussianBlur result="effect1_foregroundBlur_2002_17286" stdDeviation="4.596"/></filter><filter id="g" width="74.749" height="58.852" x="29.961" y="-17.13" color-interpolation-filters="sRGB" filterUnits="userSpaceOnUse"><feFlood flood-opacity="0" result="BackgroundImageFix"/><feBlend in="SourceGraphic" in2="BackgroundImageFix" result="shape"/><feGaussianBlur result="effect1_foregroundBlur_2002_17286" stdDeviation="7.659"/></filter><filter id="h" width="61.377" height="25.362" x="37.754" y="3.055" color-interpolation-filters="sRGB" filterUnits="userSpaceOnUse"><feFlood flood-opacity="0" result="BackgroundImageFix"/><feBlend in="SourceGraphic" in2="BackgroundImageFix" result="shape"/><feGaussianBlur result="effect1_foregroundBlur_2002_17286" stdDeviation="4.596"/></filter><filter id="i" width="61.377" height="25.362" x="37.754" y="3.055" color-interpolation-filters="sRGB" filterUnits="userSpaceOnUse"><feFlood flood-opacity="0" result="BackgroundImageFix"/><feBlend in="SourceGraphic" in2="BackgroundImageFix" result="shape"/><feGaussianBlur result="effect1_foregroundBlur_2002_17286" stdDeviation="4.596"/></filter><filter id="j" width="56.045" height="63.649" x="-13.43" y="-22.082" color-interpolation-filters="sRGB" filterUnits="userSpaceOnUse"><feFlood flood-opacity="0" result="BackgroundImageFix"/><feBlend in="SourceGraphic" in2="BackgroundImageFix" result="shape"/><feGaussianBlur result="effect1_foregroundBlur_2002_17286" stdDeviation="4.596"/></filter><filter id="k" width="54.814" height="64.646" x="34.321" y="-37.644" color-interpolation-filters="sRGB" filterUnits="userSpaceOnUse"><feFlood flood-opacity="0" result="BackgroundImageFix"/><feBlend in="SourceGraphic" in2="BackgroundImageFix" result="shape"/><feGaussianBlur result="effect1_foregroundBlur_2002_17286" stdDeviation="4.596"/></filter><filter id="l" width="33.541" height="35.313" x="38.847" y="-10.552" color-interpolation-filters="sRGB" filterUnits="userSpaceOnUse"><feFlood flood-opacity="0" result="BackgroundImageFix"/><feBlend in="SourceGraphic" in2="BackgroundImageFix" result="shape"/><feGaussianBlur result="effect1_foregroundBlur_2002_17286" stdDeviation="4.596"/></filter><filter id="m" width="54.814" height="64.646" x="-15.081" y="6.78" color-interpolation-filters="sRGB" filterUnits="userSpaceOnUse"><feFlood flood-opacity="0" result="BackgroundImageFix"/><feBlend in="SourceGraphic" in2="BackgroundImageFix" result="shape"/><feGaussianBlur result="effect1_foregroundBlur_2002_17286" stdDeviation="4.596"/></filter><filter id="n" width="54.814" height="64.646" x="-15.081" y="6.78" color-interpolation-filters="sRGB" filterUnits="userSpaceOnUse"><feFlood flood-opacity="0" result="BackgroundImageFix"/><feBlend in="SourceGraphic" in2="BackgroundImageFix" result="shape"/><feGaussianBlur result="effect1_foregroundBlur_2002_17286" stdDeviation="4.596"/></filter><filter id="o" width="54.814" height="64.646" x="22.45" y="-1.645" color-interpolation-filters="sRGB" filterUnits="userSpaceOnUse"><feFlood flood-opacity="0" result="BackgroundImageFix"/><feBlend in="SourceGraphic" in2="BackgroundImageFix" result="shape"/><feGaussianBlur result="effect1_foregroundBlur_2002_17286" stdDeviation="4.596"/></filter><filter id="p" width="39.409" height="43.623" x="32.919" y="11.36" color-interpolation-filters="sRGB" filterUnits="userSpaceOnUse"><feFlood flood-opacity="0" result="BackgroundImageFix"/><feBlend in="SourceGraphic" in2="BackgroundImageFix" result="shape"/><feGaussianBlur result="effect1_foregroundBlur_2002_17286" stdDeviation="4.596"/></filter></defs></svg>
````

## File: src/components/EmpirrarModal.tsx
````typescript
import { useEffect, useState } from 'react'
import { AlertCircle, Check, Coins, Flame, Loader2, X } from 'lucide-react'
import type { Bet, BetOption } from '../types/database'

interface EmpirrarModalProps {
  bet: Bet
  initialOption?: BetOption
  balance: number
  onClose: () => void
  onConfirm: (betId: string, option: BetOption, amount: number) => Promise<void>
}

const QUICK_AMOUNTS = [50, 100, 250] as const

export function EmpirrarModal({
  bet,
  initialOption = 'A',
  balance,
  onClose,
  onConfirm,
}: EmpirrarModalProps) {
  const safeBalance = Math.max(0, Math.floor(balance))
  const defaultAmount = safeBalance > 0 ? Math.min(50, safeBalance) : 0

  const [selectedOption, setSelectedOption] = useState<BetOption>(initialOption)
  const [amount, setAmount] = useState<number>(defaultAmount)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose, submitting])

  const canSubmit =
    !submitting && safeBalance > 0 && amount >= 1 && amount <= safeBalance

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!canSubmit) return

    setSubmitting(true)
    setError(null)
    try {
      await onConfirm(bet.id, selectedOption, amount)
      onClose()
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'No se pudo registrar tu apuesta'
      )
      setSubmitting(false)
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="empirrar-modal-title"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) {
          onClose()
        }
      }}
    >
      <div className="w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-zinc-900 border-t sm:border border-zinc-800 shadow-2xl shadow-black/80 overflow-hidden animate-in fade-in slide-in-from-bottom-4 duration-200">
        {/* Handle visual móvil */}
        <div className="flex justify-center pt-2.5 pb-1 sm:hidden">
          <div className="w-10 h-1 rounded-full bg-zinc-700" />
        </div>

        {/* Cabecera */}
        <div className="flex items-start justify-between gap-3 px-5 pt-3 sm:pt-5 pb-3 border-b border-zinc-800/80">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center justify-center w-6 h-6 rounded-lg bg-lime-400/15 text-lime-400">
                <Flame className="w-3.5 h-3.5" />
              </span>
              <h2
                id="empirrar-modal-title"
                className="text-lg font-black tracking-tight text-zinc-50"
              >
                ¿Cuánto te empirras?
              </h2>
            </div>
            <p className="text-xs text-zinc-400 mt-1 line-clamp-2">
              {bet.title}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Cerrar"
            className="w-8 h-8 rounded-full bg-zinc-800/90 hover:bg-zinc-700 text-zinc-400 hover:text-zinc-100 flex items-center justify-center shrink-0 transition-colors disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="px-5 py-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] space-y-5"
        >
          {/* Selector de Opción A o B */}
          <div className="space-y-2">
            <span className="block text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Elige tu bando
            </span>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setSelectedOption('A')}
                className={`relative rounded-2xl border p-3 text-left transition-all ${
                  selectedOption === 'A'
                    ? 'bg-lime-400/15 border-lime-400 text-lime-200 shadow-[0_0_20px_rgba(163,230,53,0.18)]'
                    : 'bg-zinc-950/80 border-zinc-800 text-zinc-300 hover:border-zinc-700'
                }`}
              >
                <div className="flex items-center justify-between gap-1 mb-1">
                  <span
                    className={`text-[10px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded-md ${
                      selectedOption === 'A'
                        ? 'bg-lime-400 text-zinc-950'
                        : 'bg-zinc-800 text-zinc-400'
                    }`}
                  >
                    Opción A
                  </span>
                  {selectedOption === 'A' && (
                    <Check className="w-4 h-4 text-lime-400 shrink-0" />
                  )}
                </div>
                <p className="text-sm font-bold leading-snug break-words">
                  {bet.option_a}
                </p>
              </button>

              <button
                type="button"
                disabled={submitting}
                onClick={() => setSelectedOption('B')}
                className={`relative rounded-2xl border p-3 text-left transition-all ${
                  selectedOption === 'B'
                    ? 'bg-rose-500/15 border-rose-500 text-rose-200 shadow-[0_0_20px_rgba(244,63,94,0.18)]'
                    : 'bg-zinc-950/80 border-zinc-800 text-zinc-300 hover:border-zinc-700'
                }`}
              >
                <div className="flex items-center justify-between gap-1 mb-1">
                  <span
                    className={`text-[10px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded-md ${
                      selectedOption === 'B'
                        ? 'bg-rose-500 text-zinc-50'
                        : 'bg-zinc-800 text-zinc-400'
                    }`}
                  >
                    Opción B
                  </span>
                  {selectedOption === 'B' && (
                    <Check className="w-4 h-4 text-rose-400 shrink-0" />
                  )}
                </div>
                <p className="text-sm font-bold leading-snug break-words">
                  {bet.option_b}
                </p>
              </button>
            </div>
          </div>

          {/* Cantidad + Saldo */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Cantidad
              </span>
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-zinc-400">
                <Coins className="w-3.5 h-3.5 text-lime-400" />
                Saldo:{' '}
                <span className="text-zinc-100 font-bold">
                  {safeBalance.toLocaleString('es-ES')} 🪙
                </span>
              </span>
            </div>

            {safeBalance === 0 ? (
              <div className="rounded-2xl bg-rose-500/10 border border-rose-500/25 px-3.5 py-3 text-xs text-rose-300 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
                <span>
                  Te has quedado a 0 🪙. Necesitas monedas para poder empirrar.
                </span>
              </div>
            ) : (
              <>
                {/* Botones rápidos */}
                <div className="grid grid-cols-4 gap-2">
                  {QUICK_AMOUNTS.map((preset) => {
                    const disabled = preset > safeBalance || submitting
                    const isActive = amount === preset
                    return (
                      <button
                        key={preset}
                        type="button"
                        disabled={disabled}
                        onClick={() => setAmount(preset)}
                        className={`py-2 rounded-xl text-xs font-extrabold border transition-all ${
                          isActive
                            ? 'bg-lime-400/20 border-lime-400 text-lime-300'
                            : 'bg-zinc-950 border-zinc-800 text-zinc-300 hover:border-zinc-700'
                        } disabled:opacity-35 disabled:cursor-not-allowed`}
                      >
                        {preset} 🪙
                      </button>
                    )
                  })}

                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => setAmount(safeBalance)}
                    className={`py-2 rounded-xl text-xs font-black border transition-all ${
                      amount === safeBalance
                        ? 'bg-amber-400/20 border-amber-400 text-amber-300 shadow-[0_0_16px_rgba(251,191,36,0.18)]'
                        : 'bg-zinc-950 border-zinc-800 text-amber-400 hover:border-amber-400/50'
                    } disabled:opacity-35`}
                  >
                    All-in
                  </button>
                </div>

                {/* Slider + display */}
                <div className="rounded-2xl bg-zinc-950 border border-zinc-800/90 px-4 py-3 space-y-2.5">
                  <div className="flex items-baseline justify-between">
                    <span className="text-xs text-zinc-500">Tu apuesta</span>
                    <span className="text-2xl font-black tabular-nums text-lime-400">
                      {amount.toLocaleString('es-ES')}{' '}
                      <span className="text-base">🪙</span>
                    </span>
                  </div>

                  <input
                    type="range"
                    aria-label="Cantidad a apostar"
                    min={1}
                    max={safeBalance}
                    step={safeBalance >= 50 ? 5 : 1}
                    value={amount}
                    disabled={submitting}
                    onChange={(e) => setAmount(Number(e.target.value))}
                    className="w-full accent-lime-400 cursor-pointer h-2 bg-zinc-800 rounded-lg"
                  />

                  <div className="flex items-center justify-between text-[11px] text-zinc-500 tabular-nums">
                    <span>1 🪙</span>
                    <span>
                      Restante:{' '}
                      {(safeBalance - amount).toLocaleString('es-ES')} 🪙
                    </span>
                    <span>{safeBalance.toLocaleString('es-ES')} 🪙</span>
                  </div>
                </div>
              </>
            )}
          </div>

          {error && (
            <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-3.5 py-2.5 text-xs text-rose-300 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
              <span>{error}</span>
            </div>
          )}

          {/* Botón de confirmación dinámico */}
          <button
            type="submit"
            disabled={!canSubmit}
            className="w-full py-3.5 rounded-2xl bg-lime-400 hover:bg-lime-300 active:scale-[0.99] text-zinc-950 font-black text-sm tracking-wide transition-all shadow-[0_0_24px_rgba(163,230,53,0.3)] disabled:opacity-45 disabled:shadow-none disabled:cursor-not-allowed flex items-center justify-center gap-2"
          >
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Empirrando...</span>
              </>
            ) : (
              <span>
                Empirra {amount.toLocaleString('es-ES')} 🪙
              </span>
            )}
          </button>
        </form>
      </div>
    </div>
  )
}
````

## File: src/components/GroupOnboarding.tsx
````typescript
import { useState, type FormEvent } from 'react'
import {
  Users,
  KeyRound,
  PlusCircle,
  Loader2,
  LogOut,
  X,
  Coins,
  Sparkles,
} from 'lucide-react'
import type { Group } from '../types/database'

type OnboardingTab = 'create' | 'join'

interface GroupOnboardingProps {
  initialInviteCode: string | null
  userEmail?: string
  onCreateGroup: (name: string, nickname: string) => Promise<Group>
  onJoinGroup: (inviteCode: string, nickname: string) => Promise<Group>
  onSignOut?: () => Promise<void>
  isModal?: boolean
  onClose?: () => void
}

export function GroupOnboarding({
  initialInviteCode,
  userEmail,
  onCreateGroup,
  onJoinGroup,
  onSignOut,
  isModal = false,
  onClose,
}: GroupOnboardingProps) {
  const [tab, setTab] = useState<OnboardingTab>(
    initialInviteCode ? 'join' : 'create'
  )
  const [groupName, setGroupName] = useState('')
  const [inviteCode, setInviteCode] = useState(initialInviteCode ?? '')
  const [nickname, setNickname] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)

    const trimmedNickname = nickname.trim()
    if (!trimmedNickname) {
      setError('Elige un apodo para que te reconozcan en el grupo.')
      return
    }

    if (tab === 'create') {
      const trimmedName = groupName.trim()
      if (!trimmedName) {
        setError('Escribe un nombre para tu grupo.')
        return
      }
      setLoading(true)
      try {
        await onCreateGroup(trimmedName, trimmedNickname)
        onClose?.()
      } catch (err) {
        setError(
          err instanceof Error ? err.message : 'No se pudo crear el grupo.'
        )
      } finally {
        setLoading(false)
      }
    } else {
      const normalizedCode = inviteCode.trim().toUpperCase()
      if (normalizedCode.length !== 6) {
        setError('El código de invitación debe tener 6 caracteres.')
        return
      }
      setLoading(true)
      try {
        await onJoinGroup(normalizedCode, trimmedNickname)
        onClose?.()
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'No se pudo unir al grupo con ese código.'
        )
      } finally {
        setLoading(false)
      }
    }
  }

  const switchTab = (next: OnboardingTab) => {
    setTab(next)
    setError(null)
  }

  const card = (
    <div className="w-full max-w-md space-y-5">
      {!isModal && (
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-lime-400 text-zinc-950 font-black text-xl flex items-center justify-center shadow-[0_0_20px_rgba(163,230,53,0.35)]">
              P
            </div>
            <div>
              <div className="flex items-baseline gap-1.5">
                <span className="text-lg font-black tracking-wider text-zinc-50">
                  PIRRA
                </span>
                <span className="w-2 h-2 rounded-full bg-rose-500" />
              </div>
              {userEmail && (
                <p className="text-[11px] text-zinc-500 truncate max-w-[180px]">
                  {userEmail}
                </p>
              )}
            </div>
          </div>

          {onSignOut && (
            <button
              type="button"
              onClick={() => void onSignOut()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 px-3 py-1.5 text-xs font-semibold text-zinc-400 hover:text-zinc-200 transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Salir</span>
            </button>
          )}
        </div>
      )}

      <div className="bg-zinc-900/95 border border-zinc-800/90 rounded-2xl p-5 shadow-2xl shadow-black/50 space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <h2 className="text-lg font-black text-zinc-50">
              {isModal
                ? initialInviteCode
                  ? 'Invitación a grupo'
                  : 'Otro grupo'
                : '¡Bienvenido a Pirra!'}
            </h2>
            <p className="text-xs text-zinc-400 leading-relaxed">
              {isModal && initialInviteCode
                ? 'Te han invitado a un grupo. Pon tu apodo y entra en 1 clic.'
                : 'Crea un grupo nuevo con tus colegas o únete con un código de 6 letras.'}
            </p>
          </div>
          {isModal && onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar"
              className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {initialInviteCode && (
          <div className="rounded-xl bg-lime-400/10 border border-lime-400/30 px-3.5 py-2.5 flex items-center gap-2.5">
            <Sparkles className="w-4 h-4 text-lime-400 shrink-0" />
            <p className="text-xs text-lime-200">
              Código pre-rellenado:{' '}
              <span className="font-mono font-bold text-lime-300 tracking-widest">
                {initialInviteCode}
              </span>
            </p>
          </div>
        )}

        {/* Selector Crear / Unirse */}
        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-zinc-950 border border-zinc-800/80">
          <button
            type="button"
            onClick={() => switchTab('create')}
            className={`py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors ${
              tab === 'create'
                ? 'bg-lime-400 text-zinc-950 shadow-sm'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <PlusCircle className="w-3.5 h-3.5" />
            <span>Crear grupo</span>
          </button>
          <button
            type="button"
            onClick={() => switchTab('join')}
            className={`py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors ${
              tab === 'join'
                ? 'bg-lime-400 text-zinc-950 shadow-sm'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <KeyRound className="w-3.5 h-3.5" />
            <span>Unirme con código</span>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {tab === 'create' ? (
            <div className="space-y-1.5">
              <label
                htmlFor="group-name"
                className="block text-xs font-semibold text-zinc-300"
              >
                Nombre del grupo
              </label>
              <div className="relative">
                <Users className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="group-name"
                  type="text"
                  required
                  maxLength={40}
                  value={groupName}
                  onChange={(e) => setGroupName(e.target.value)}
                  placeholder="Ej: Los de siempre"
                  className="w-full rounded-xl bg-zinc-950 border border-zinc-800 pl-10 pr-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-lime-400/60"
                />
              </div>
              <p className="text-[11px] text-zinc-500 flex items-center gap-1 pt-0.5">
                <Coins className="w-3 h-3 text-lime-400" />
                Empiezas con 1.000 monedas y generamos tu código de invitación.
              </p>
            </div>
          ) : (
            <div className="space-y-1.5">
              <label
                htmlFor="invite-code"
                className="block text-xs font-semibold text-zinc-300"
              >
                Código de invitación (6 caracteres)
              </label>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="invite-code"
                  type="text"
                  required
                  maxLength={6}
                  value={inviteCode}
                  onChange={(e) =>
                    setInviteCode(
                      e.target.value.replace(/[^a-zA-Z0-9]/g, '').toUpperCase()
                    )
                  }
                  placeholder="ABC123"
                  className="w-full rounded-xl bg-zinc-950 border border-zinc-800 pl-10 pr-3.5 py-2.5 text-sm font-mono font-bold tracking-[0.25em] uppercase text-lime-300 placeholder:text-zinc-600 placeholder:tracking-normal placeholder:font-sans placeholder:font-normal focus:outline-none focus:border-lime-400/60"
                />
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <label
              htmlFor="member-nickname"
              className="block text-xs font-semibold text-zinc-300"
            >
              Tu apodo en este grupo
            </label>
            <input
              id="member-nickname"
              type="text"
              required
              maxLength={24}
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
              placeholder="Ej: Marcos"
              className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-lime-400/60"
            />
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-3.5 py-2.5 text-xs text-rose-300"
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 rounded-xl bg-lime-400 hover:bg-lime-300 disabled:opacity-60 disabled:cursor-not-allowed text-zinc-950 font-black text-sm tracking-wide transition-colors shadow-[0_0_24px_rgba(163,230,53,0.25)] flex items-center justify-center gap-2"
          >
            {loading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>
                  {tab === 'create' ? 'Creando grupo...' : 'Uniéndote...'}
                </span>
              </>
            ) : (
              <span>
                {tab === 'create' ? 'Crear grupo y empezar' : 'Unirme al grupo'}
              </span>
            )}
          </button>
        </form>
      </div>
    </div>
  )

  if (isModal) {
    return (
      <div
        role="dialog"
        aria-modal="true"
        className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center px-4 py-6"
      >
        {card}
      </div>
    )
  }

  return (
    <div className="min-h-dvh bg-zinc-950 text-zinc-100 flex items-center justify-center px-4 py-8">
      {card}
    </div>
  )
}
````

## File: src/components/ProofImageModal.tsx
````typescript
import { useEffect } from 'react'
import { ExternalLink, Trophy, X } from 'lucide-react'

interface ProofImageModalProps {
  title: string
  winnerLabel: string
  imageUrl: string
  onClose: () => void
}

export function ProofImageModal({
  title,
  winnerLabel,
  imageUrl,
  onClose,
}: ProofImageModalProps) {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Foto de prueba"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="w-full max-w-md rounded-3xl bg-zinc-900 border border-zinc-800 shadow-2xl overflow-hidden">
        <div className="flex items-start justify-between gap-3 px-4 py-3.5 border-b border-zinc-800">
          <div className="min-w-0">
            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-lime-400">
              <Trophy className="w-3 h-3" />
              Ganó: {winnerLabel}
            </span>
            <p className="text-sm font-bold text-zinc-100 truncate mt-0.5">
              {title}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar foto de prueba"
            className="w-8 h-8 rounded-full bg-zinc-800 hover:bg-zinc-700 text-zinc-300 flex items-center justify-center shrink-0 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="bg-zinc-950 flex items-center justify-center max-h-[68vh] overflow-hidden">
          <img
            src={imageUrl}
            alt={`Prueba de: ${title}`}
            className="w-full h-full max-h-[68vh] object-contain"
          />
        </div>

        <div className="px-4 py-3 flex items-center justify-between gap-2 border-t border-zinc-800">
          <a
            href={imageUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-400 hover:text-lime-400 transition-colors"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Abrir imagen original</span>
          </a>

          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-bold text-zinc-100 transition-colors"
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>
  )
}
````

## File: src/components/PushPromptBanner.tsx
````typescript
import { useEffect, useState } from 'react'
import { Bell, Loader2, X } from 'lucide-react'
import {
  type PushPromptState,
  getPushPromptState,
  subscribeUserToPush,
} from '../lib/pushNotifications'

const DISMISS_STORAGE_KEY = 'pirra_push_banner_dismissed'

interface PushPromptBannerProps {
  userId: string
}

export function PushPromptBanner({ userId }: PushPromptBannerProps) {
  const [state, setState] = useState<PushPromptState | 'checking'>('checking')
  const [subscribing, setSubscribing] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [dismissed, setDismissed] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem(DISMISS_STORAGE_KEY) === '1'
    } catch {
      return false
    }
  })

  useEffect(() => {
    let cancelled = false

    void getPushPromptState(userId).then((resolvedState) => {
      if (!cancelled) {
        setState(resolvedState)
      }
    })

    return () => {
      cancelled = true
    }
  }, [userId])

  const handleDismiss = () => {
    setDismissed(true)
    try {
      sessionStorage.setItem(DISMISS_STORAGE_KEY, '1')
    } catch {
      // Ignorar si sessionStorage no está disponible
    }
  }

  const handleSubscribe = async () => {
    setSubscribing(true)
    setErrorMessage(null)

    try {
      await subscribeUserToPush(userId)
      setState('subscribed')
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'No se pudieron activar los avisos.'
      setErrorMessage(message)
      if (typeof Notification !== 'undefined' && Notification.permission === 'denied') {
        setState('denied')
      }
    } finally {
      setSubscribing(false)
    }
  }

  if (dismissed || state === 'checking' || state === 'unsupported' || state === 'subscribed') {
    return null
  }

  if (state === 'denied' && !errorMessage) {
    return null
  }

  if (state === 'ios-install-required') {
    return (
      <div className="rounded-xl bg-zinc-900/80 border border-zinc-800/90 px-3 py-2 flex items-center justify-between gap-2">
        <p className="text-[11px] leading-snug text-zinc-300">
          📲 En iPhone: pulsa Compartir → Añadir a pantalla de inicio para activar avisos
        </p>
        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Cerrar aviso"
          className="text-zinc-500 hover:text-zinc-300 p-0.5 rounded-md transition-colors shrink-0"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    )
  }

  return (
    <div className="rounded-xl bg-zinc-900/80 border border-zinc-800/90 px-3 py-2 space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Bell className="w-3.5 h-3.5 text-lime-400 shrink-0" />
          <span className="text-xs text-zinc-300 truncate">
            Entérate al instante
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {state === 'prompt' && (
            <button
              type="button"
              onClick={() => void handleSubscribe()}
              disabled={subscribing}
              className="inline-flex items-center gap-1.5 rounded-lg bg-lime-400 hover:bg-lime-300 disabled:opacity-60 text-zinc-950 font-bold text-xs px-2.5 py-1.5 transition-colors"
            >
              {subscribing && <Loader2 className="w-3 h-3 animate-spin" />}
              <span>Activar avisos de apuestas</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleDismiss}
            aria-label="Cerrar aviso"
            className="text-zinc-500 hover:text-zinc-300 p-1 rounded-md transition-colors"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {errorMessage && (
        <p className="text-[11px] text-rose-400 leading-snug">{errorMessage}</p>
      )}
    </div>
  )
}
````

## File: src/components/RankingTab.tsx
````typescript
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertCircle,
  Check,
  Clock,
  Coins,
  Handshake,
  History,
  LifeBuoy,
  Loader2,
  MessageCircle,
  Pencil,
  RefreshCw,
  Trophy,
  X,
} from 'lucide-react'
import { useNow } from '../hooks/useGroupBets'
import {
  formatCountdown,
  getCurrentWeekSundayLimit,
} from '../lib/betUtils'
import {
  buildWhatsAppShareMessage,
  shareOnWhatsApp,
} from '../lib/shareUtils'
import type { Group, GroupMember, WeeklyHistory } from '../types/database'
import { ShareCardButton } from './ShareCardButton'

const RESCUE_COOLDOWN_MS = 24 * 60 * 60 * 1000

interface RankingTabProps {
  group: Group
  currentMember: GroupMember
  members: GroupMember[]
  history: WeeklyHistory[]
  loading: boolean
  refreshing: boolean
  error: string | null
  onRefetch: () => Promise<void>
  onUpdateStake: (stake: string) => Promise<Group>
  onClaimRescue: () => Promise<GroupMember>
  onMembershipChanged: () => Promise<void>
}

function formatCooldownRemaining(remainingMs: number): string {
  const totalSeconds = Math.max(0, Math.ceil(remainingMs / 1000))
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60
  const pad2 = (n: number) => String(n).padStart(2, '0')
  return `${pad2(hours)}h ${pad2(minutes)}m ${pad2(seconds)}s`
}

function formatWeekLabel(weekStartIso: string): string {
  const date = new Date(weekStartIso)
  if (!Number.isFinite(date.getTime())) return 'Semana anterior'
  return `Semana del ${date.toLocaleDateString('es-ES', {
    day: 'numeric',
    month: 'short',
  })}`
}

export function RankingTab({
  group,
  currentMember,
  members,
  history,
  loading,
  refreshing,
  error,
  onRefetch,
  onUpdateStake,
  onClaimRescue,
  onMembershipChanged,
}: RankingTabProps) {
  const nowMs = useNow(1000)

  const [editingStake, setEditingStake] = useState(false)
  const [stakeDraft, setStakeDraft] = useState(group.weekly_stake)
  const [savingStake, setSavingStake] = useState(false)
  const [stakeError, setStakeError] = useState<string | null>(null)

  const [claimingRescue, setClaimingRescue] = useState(false)
  const [rescueError, setRescueError] = useState<string | null>(null)

  const [shareFeedback, setShareFeedback] = useState<string | null>(null)
  const shareTimeoutRef = useRef<number | null>(null)

  useEffect(() => {
    return () => {
      if (shareTimeoutRef.current !== null) {
        window.clearTimeout(shareTimeoutRef.current)
      }
    }
  }, [])

  const sundayCountdown = useMemo(() => {
    const sundayLimit = getCurrentWeekSundayLimit(nowMs)
    return formatCountdown(sundayLimit.toISOString(), nowMs)
  }, [nowMs])

  const effectiveCurrentMember = useMemo(
    () =>
      members.find((m) => m.user_id === currentMember.user_id) ?? currentMember,
    [members, currentMember]
  )

  const rescueCooldownMs = useMemo(() => {
    if (!effectiveCurrentMember.last_rescue_at) return 0
    const lastMs = new Date(effectiveCurrentMember.last_rescue_at).getTime()
    if (!Number.isFinite(lastMs)) return 0
    return Math.max(0, lastMs + RESCUE_COOLDOWN_MS - nowMs)
  }, [effectiveCurrentMember.last_rescue_at, nowMs])

  const isBankrupt = effectiveCurrentMember.balance === 0
  const leader = members[0] ?? null
  const ruined = members.length >= 2 ? members[members.length - 1] : null

  const handleStartEditStake = () => {
    setStakeDraft(group.weekly_stake)
    setStakeError(null)
    setEditingStake(true)
  }

  const handleCancelEditStake = () => {
    setStakeDraft(group.weekly_stake)
    setStakeError(null)
    setEditingStake(false)
  }

  const handleSaveStake = async () => {
    const trimmed = stakeDraft.trim()
    if (!trimmed) {
      setStakeError('El pacto semanal no puede estar vacío')
      return
    }
    if (trimmed.length > 100) {
      setStakeError('Máximo 100 caracteres')
      return
    }

    setSavingStake(true)
    setStakeError(null)
    try {
      await onUpdateStake(trimmed)
      await onMembershipChanged()
      setEditingStake(false)
    } catch (err) {
      setStakeError(
        err instanceof Error
          ? err.message
          : 'No se pudo actualizar el pacto semanal'
      )
    } finally {
      setSavingStake(false)
    }
  }

  const handleClaimRescue = async () => {
    setClaimingRescue(true)
    setRescueError(null)
    try {
      await onClaimRescue()
      await onMembershipChanged()
    } catch (err) {
      setRescueError(
        err instanceof Error
          ? err.message
          : 'No se pudo reclamar el rescate diario'
      )
    } finally {
      setClaimingRescue(false)
    }
  }

  const handleShareWhatsApp = async () => {
    const message = buildWhatsAppShareMessage(
      group,
      leader ? { nickname: leader.nickname, balance: leader.balance } : null
    )
    const result = await shareOnWhatsApp(message)

    setShareFeedback(
      result === 'copied'
        ? 'Mensaje copiado al portapapeles'
        : 'Abriendo WhatsApp...'
    )
    if (shareTimeoutRef.current !== null) {
      window.clearTimeout(shareTimeoutRef.current)
    }
    shareTimeoutRef.current = window.setTimeout(() => {
      setShareFeedback(null)
    }, 2500)
  }

  return (
    <section className="space-y-4">
      {/* Cabecera: título + cuenta atrás semanal */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-zinc-400">
            Ranking del grupo
          </h2>
          <button
            type="button"
            onClick={() => void onRefetch()}
            disabled={refreshing || loading}
            aria-label="Actualizar ranking"
            className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-200 hover:bg-zinc-900 transition-colors disabled:opacity-40"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin text-lime-400' : ''}`}
            />
          </button>
        </div>

        <div
          title="Cierre de la temporada semanal (domingo 23:59)"
          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold tabular-nums ${
            sundayCountdown.expired
              ? 'bg-zinc-900 border-zinc-800 text-zinc-400'
              : sundayCountdown.isUrgent
                ? 'bg-rose-500/10 border-rose-500/30 text-rose-300'
                : 'bg-zinc-900 border-zinc-800 text-zinc-300'
          }`}
        >
          <Clock className="w-3 h-3 text-lime-400 shrink-0" />
          <span>
            {sundayCountdown.expired
              ? 'Cierre semanal'
              : `Cierra en ${sundayCountdown.label}`}
          </span>
        </div>
      </div>

      {/* Tarjeta destacada: El Pacto Semanal */}
      <div className="rounded-2xl bg-gradient-to-br from-zinc-900 via-zinc-900 to-lime-950/30 border border-lime-400/25 p-4 shadow-lg shadow-black/30">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-lime-400/15 border border-lime-400/30 flex items-center justify-center shrink-0">
              <Handshake className="w-4 h-4 text-lime-400" />
            </div>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-lime-400">
                El Pacto Semanal
              </p>
              <p className="text-[11px] text-zinc-500">
                Lo que se juega el último al cerrar el domingo
              </p>
            </div>
          </div>

          {!editingStake && (
            <button
              type="button"
              onClick={handleStartEditStake}
              aria-label="Editar pacto semanal"
              title="Editar pacto semanal"
              className="p-1.5 rounded-lg text-zinc-400 hover:text-lime-300 hover:bg-zinc-800/80 transition-colors shrink-0"
            >
              <Pencil className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {editingStake ? (
          <div className="mt-3 space-y-2">
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={stakeDraft}
                onChange={(e) => setStakeDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    void handleSaveStake()
                  } else if (e.key === 'Escape') {
                    handleCancelEditStake()
                  }
                }}
                maxLength={100}
                autoFocus
                placeholder="Ej: El último paga la ronda 🍻"
                className="flex-1 min-w-0 rounded-xl bg-zinc-950/90 border border-zinc-700 focus:border-lime-400 focus:outline-none px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-600"
              />
              <button
                type="button"
                onClick={() => void handleSaveStake()}
                disabled={savingStake}
                aria-label="Guardar pacto semanal"
                className="p-2 rounded-xl bg-lime-400 text-zinc-950 hover:bg-lime-300 transition-colors disabled:opacity-50 shrink-0"
              >
                {savingStake ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Check className="w-4 h-4 stroke-[2.5]" />
                )}
              </button>
              <button
                type="button"
                onClick={handleCancelEditStake}
                disabled={savingStake}
                aria-label="Cancelar edición"
                className="p-2 rounded-xl bg-zinc-800 text-zinc-300 hover:bg-zinc-700 transition-colors disabled:opacity-50 shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {stakeError && (
              <p className="text-xs text-rose-400 font-medium">{stakeError}</p>
            )}
          </div>
        ) : (
          <p className="mt-3 text-base font-bold text-zinc-100 leading-snug break-words">
            {group.weekly_stake}
          </p>
        )}
      </div>

      {/* Banner de Rescate por Bancarrota */}
      {isBankrupt && (
        <div className="rounded-2xl bg-gradient-to-r from-amber-500/15 via-rose-500/10 to-amber-500/15 border border-amber-400/40 p-4 space-y-3">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-amber-400/20 border border-amber-400/40 flex items-center justify-center shrink-0">
              <LifeBuoy className="w-5 h-5 text-amber-300" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-extrabold text-amber-200">
                ¡Estás en bancarrota (0 🪙)!
              </p>
              <p className="text-xs text-zinc-300 mt-0.5">
                {rescueCooldownMs > 0
                  ? `Ya usaste tu rescate diario. Podrás volver a pedir +150 🪙 en ${formatCooldownRemaining(rescueCooldownMs)}.`
                  : 'Reclama tu rescate diario gratuito de +150 🪙 para seguir apostando.'}
              </p>
            </div>
          </div>

          {rescueError && (
            <p className="text-xs text-rose-400 font-medium">{rescueError}</p>
          )}

          {rescueCooldownMs > 0 ? (
            <div className="w-full rounded-xl bg-zinc-950/70 border border-zinc-800 px-3 py-2 text-center text-xs font-bold text-zinc-400 tabular-nums">
              Disponible en {formatCooldownRemaining(rescueCooldownMs)}
            </div>
          ) : (
            <button
              type="button"
              onClick={() => void handleClaimRescue()}
              disabled={claimingRescue}
              className="w-full rounded-xl bg-amber-400 hover:bg-amber-300 text-zinc-950 font-black text-sm py-2.5 px-4 flex items-center justify-center gap-2 transition-colors disabled:opacity-60 shadow-[0_0_20px_rgba(251,191,36,0.25)]"
            >
              {claimingRescue ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Reclamando...</span>
                </>
              ) : (
                <span>Reclamar +150 🪙</span>
              )}
            </button>
          )}
        </div>
      )}

      {/* Lista de jugadores */}
      {loading ? (
        <div className="rounded-2xl bg-zinc-900/80 border border-zinc-800/80 p-8 flex flex-col items-center justify-center gap-2.5">
          <Loader2 className="w-5 h-5 text-lime-400 animate-spin" />
          <p className="text-xs text-zinc-500">Cargando clasificación...</p>
        </div>
      ) : error ? (
        <div className="rounded-2xl bg-rose-500/10 border border-rose-500/30 p-4 flex items-start gap-3">
          <AlertCircle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
          <div className="flex-1 min-w-0 space-y-2">
            <p className="text-xs text-rose-300 font-medium">{error}</p>
            <button
              type="button"
              onClick={() => void onRefetch()}
              className="text-xs font-bold text-rose-200 underline underline-offset-2 hover:text-white"
            >
              Reintentar
            </button>
          </div>
        </div>
      ) : members.length === 0 ? (
        <div className="rounded-2xl bg-zinc-900/80 border border-zinc-800/80 p-8 text-center space-y-2">
          <Trophy className="w-7 h-7 text-zinc-600 mx-auto" />
          <p className="text-sm font-semibold text-zinc-300">
            Aún no hay jugadores en el ranking
          </p>
          <p className="text-xs text-zinc-500">
            Invita a tus colegas por WhatsApp para empezar la semana.
          </p>
        </div>
      ) : (
        <div className="bg-zinc-900/90 border border-zinc-800/80 rounded-2xl divide-y divide-zinc-800/70 overflow-hidden">
          {members.map((member, index) => {
            const pos = index + 1
            const isLeader = pos === 1
            const isRuined = members.length >= 2 && pos === members.length
            const isMe = member.user_id === currentMember.user_id

            return (
              <div
                key={member.id}
                className={`flex items-center justify-between gap-3 px-4 py-3.5 transition-colors ${
                  isMe
                    ? 'bg-lime-400/10 border-l-2 border-l-lime-400'
                    : ''
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-black shrink-0 ${
                      isLeader
                        ? 'bg-lime-400 text-zinc-950'
                        : isRuined
                          ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                          : 'bg-zinc-800 text-zinc-300'
                    }`}
                  >
                    {pos}
                  </span>

                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <p className="text-sm font-bold text-zinc-100 truncate">
                        @{member.nickname}
                      </p>

                      {isMe && (
                        <span className="inline-flex items-center rounded-md bg-lime-400/20 border border-lime-400/40 px-1.5 py-0.5 text-[10px] font-extrabold text-lime-300">
                          Tú
                        </span>
                      )}

                      {isLeader && (
                        <span className="inline-flex items-center rounded-md bg-amber-400/15 border border-amber-400/35 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                          👑 Líder
                        </span>
                      )}

                      {isRuined && (
                        <span className="inline-flex items-center rounded-md bg-rose-500/15 border border-rose-500/35 px-1.5 py-0.5 text-[10px] font-bold text-rose-300">
                          💀 Arruinado
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <Coins
                    className={`w-3.5 h-3.5 ${
                      member.balance === 0 ? 'text-rose-400' : 'text-lime-400'
                    }`}
                  />
                  <span
                    className={`text-sm font-extrabold tabular-nums ${
                      member.balance === 0
                        ? 'text-rose-400'
                        : isLeader
                          ? 'text-lime-400'
                          : 'text-zinc-100'
                    }`}
                  >
                    {member.balance.toLocaleString('es-ES')}
                  </span>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Botones de compartir: Tarjeta Story PNG + WhatsApp */}
      <div className="space-y-2.5">
        <ShareCardButton
          variant="primary"
          label="Compartir podio (Story)"
          disabled={members.length === 0}
          payload={{
            kind: 'weekly-podium',
            groupName: group.name,
            weeklyStake: group.weekly_stake,
            leader: leader
              ? { nickname: leader.nickname, balance: leader.balance }
              : null,
            ruined: ruined
              ? { nickname: ruined.nickname, balance: ruined.balance }
              : null,
            totalMembers: members.length,
          }}
        />

        <button
          type="button"
          onClick={() => void handleShareWhatsApp()}
          className="w-full rounded-2xl bg-[#25D366] hover:bg-[#22c35e] text-zinc-950 font-black text-sm py-3 px-4 flex items-center justify-center gap-2 transition-colors shadow-[0_0_20px_rgba(37,211,102,0.2)]"
        >
          <MessageCircle className="w-4 h-4 fill-zinc-950/15" />
          <span>Compartir en WhatsApp</span>
        </button>
        {shareFeedback && (
          <p className="text-center text-xs font-medium text-lime-400">
            {shareFeedback}
          </p>
        )}
      </div>

      {/* Historial de semanas anteriores */}
      {history.length > 0 && (
        <div className="space-y-2.5 pt-2">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-zinc-400" />
            <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-400">
              Semanas anteriores
            </h3>
          </div>

          <div className="space-y-2">
            {history.map((item) => (
              <div
                key={item.id}
                className="rounded-2xl bg-zinc-900/70 border border-zinc-800/80 p-3.5 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                    {formatWeekLabel(item.week_start)}
                  </p>
                  <ShareCardButton
                    variant="compact"
                    label="Story"
                    payload={{
                      kind: 'weekly-podium',
                      groupName: group.name,
                      weeklyStake: group.weekly_stake,
                      leader: {
                        nickname: item.winner_nickname,
                        balance: item.winner_balance,
                      },
                      ruined: {
                        nickname: item.loser_nickname,
                        balance: item.loser_balance,
                      },
                      weekLabel: formatWeekLabel(item.week_start),
                    }}
                  />
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded-xl bg-lime-400/10 border border-lime-400/20 px-2.5 py-2">
                    <p className="text-[10px] font-bold text-lime-400">
                      👑 Líder
                    </p>
                    <p className="font-bold text-zinc-100 truncate mt-0.5">
                      @{item.winner_nickname}
                    </p>
                    <p className="text-[11px] text-lime-300 font-semibold tabular-nums">
                      {item.winner_balance.toLocaleString('es-ES')} 🪙
                    </p>
                  </div>

                  <div className="rounded-xl bg-rose-500/10 border border-rose-500/20 px-2.5 py-2">
                    <p className="text-[10px] font-bold text-rose-400">
                      💀 Arruinado
                    </p>
                    <p className="font-bold text-zinc-100 truncate mt-0.5">
                      @{item.loser_nickname}
                    </p>
                    <p className="text-[11px] text-rose-300 font-semibold tabular-nums">
                      {item.loser_balance.toLocaleString('es-ES')} 🪙
                    </p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  )
}
````

## File: src/components/ResolveBetModal.tsx
````typescript
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertCircle,
  Camera,
  Check,
  Gavel,
  Loader2,
  Trash2,
  X,
} from 'lucide-react'
import { formatFileSize } from '../lib/imageUtils'
import type { Bet, BetOption } from '../types/database'

interface ResolveBetModalProps {
  bet: Bet
  onClose: () => void
  onConfirm: (
    betId: string,
    winnerOption: BetOption,
    proofFile: File | null
  ) => Promise<void>
}

export function ResolveBetModal({
  bet,
  onClose,
  onConfirm,
}: ResolveBetModalProps) {
  const [winnerOption, setWinnerOption] = useState<BetOption | null>(null)
  const [proofFile, setProofFile] = useState<File | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const previewUrl = useMemo(
    () => (proofFile ? URL.createObjectURL(proofFile) : null),
    [proofFile]
  )

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose, submitting])

  useEffect(() => {
    if (!previewUrl) return
    return () => {
      URL.revokeObjectURL(previewUrl)
    }
  }, [previewUrl])

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0] ?? null
    setError(null)
    if (!selected) return

    if (!selected.type.startsWith('image/')) {
      setError('Selecciona un archivo de imagen válido')
      e.target.value = ''
      return
    }

    setProofFile(selected)
  }

  const handleClearPhoto = () => {
    setProofFile(null)
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
  }

  const canSubmit = !submitting && winnerOption !== null

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!canSubmit || !winnerOption) return

    setSubmitting(true)
    setError(null)
    try {
      await onConfirm(bet.id, winnerOption, proofFile)
      onClose()
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'No se pudo resolver la apuesta'
      )
      setSubmitting(false)
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="resolve-modal-title"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) {
          onClose()
        }
      }}
    >
      <div className="w-full max-w-md rounded-t-3xl sm:rounded-3xl bg-zinc-900 border-t sm:border border-zinc-800 shadow-2xl shadow-black/80 overflow-hidden animate-in fade-in slide-in-from-bottom-4 duration-200 max-h-[92dvh] flex flex-col">
        {/* Handle visual móvil */}
        <div className="flex justify-center pt-2.5 pb-1 sm:hidden shrink-0">
          <div className="w-10 h-1 rounded-full bg-zinc-700" />
        </div>

        {/* Cabecera */}
        <div className="flex items-start justify-between gap-3 px-5 pt-3 sm:pt-5 pb-3 border-b border-zinc-800/80 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center justify-center w-6 h-6 rounded-lg bg-amber-400/15 text-amber-400">
                <Gavel className="w-3.5 h-3.5" />
              </span>
              <h2
                id="resolve-modal-title"
                className="text-lg font-black tracking-tight text-zinc-50"
              >
                Resolver apuesta
              </h2>
            </div>
            <p className="text-xs text-zinc-400 mt-1 line-clamp-2">
              {bet.title}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Cerrar"
            className="w-8 h-8 rounded-full bg-zinc-800/90 hover:bg-zinc-700 text-zinc-400 hover:text-zinc-100 flex items-center justify-center shrink-0 transition-colors disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="px-5 py-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] space-y-5 overflow-y-auto"
        >
          {/* Selector de Opción Ganadora */}
          <div className="space-y-2">
            <span className="block text-xs font-semibold uppercase tracking-wider text-zinc-400">
              ¿Qué opción ha ganado?
            </span>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setWinnerOption('A')}
                className={`relative rounded-2xl border p-3 text-left transition-all ${
                  winnerOption === 'A'
                    ? 'bg-lime-400/15 border-lime-400 text-lime-200 shadow-[0_0_20px_rgba(163,230,53,0.18)]'
                    : 'bg-zinc-950/80 border-zinc-800 text-zinc-300 hover:border-zinc-700'
                }`}
              >
                <div className="flex items-center justify-between gap-1 mb-1">
                  <span
                    className={`text-[10px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded-md ${
                      winnerOption === 'A'
                        ? 'bg-lime-400 text-zinc-950'
                        : 'bg-zinc-800 text-zinc-400'
                    }`}
                  >
                    Opción A
                  </span>
                  {winnerOption === 'A' && (
                    <Check className="w-4 h-4 text-lime-400 shrink-0" />
                  )}
                </div>
                <p className="text-sm font-bold leading-snug break-words">
                  {bet.option_a}
                </p>
              </button>

              <button
                type="button"
                disabled={submitting}
                onClick={() => setWinnerOption('B')}
                className={`relative rounded-2xl border p-3 text-left transition-all ${
                  winnerOption === 'B'
                    ? 'bg-rose-500/15 border-rose-500 text-rose-200 shadow-[0_0_20px_rgba(244,63,94,0.18)]'
                    : 'bg-zinc-950/80 border-zinc-800 text-zinc-300 hover:border-zinc-700'
                }`}
              >
                <div className="flex items-center justify-between gap-1 mb-1">
                  <span
                    className={`text-[10px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded-md ${
                      winnerOption === 'B'
                        ? 'bg-rose-500 text-zinc-50'
                        : 'bg-zinc-800 text-zinc-400'
                    }`}
                  >
                    Opción B
                  </span>
                  {winnerOption === 'B' && (
                    <Check className="w-4 h-4 text-rose-400 shrink-0" />
                  )}
                </div>
                <p className="text-sm font-bold leading-snug break-words">
                  {bet.option_b}
                </p>
              </button>
            </div>
          </div>

          {/* Foto de prueba opcional */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Prueba fotográfica
              </span>
              <span className="text-[11px] text-zinc-500">Opcional</span>
            </div>

            <input
              ref={fileInputRef}
              id="resolve-proof-input"
              type="file"
              accept="image/*"
              capture="environment"
              disabled={submitting}
              onChange={handleFileChange}
              className="sr-only"
            />

            {previewUrl && proofFile ? (
              <div className="rounded-2xl bg-zinc-950 border border-zinc-800 overflow-hidden">
                <div className="relative bg-zinc-950 flex items-center justify-center max-h-52 overflow-hidden">
                  <img
                    src={previewUrl}
                    alt="Vista previa de la foto de prueba"
                    className="w-full max-h-52 object-contain"
                  />
                </div>
                <div className="flex items-center justify-between gap-2 px-3 py-2 border-t border-zinc-800/80">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-zinc-200 truncate">
                      {proofFile.name}
                    </p>
                    <p className="text-[10px] text-zinc-500">
                      {formatFileSize(proofFile.size)} · Se optimizará a máx. 1080px
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <label
                      htmlFor="resolve-proof-input"
                      className={`px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-[11px] font-bold text-zinc-200 cursor-pointer transition-colors ${
                        submitting ? 'pointer-events-none opacity-50' : ''
                      }`}
                    >
                      Cambiar
                    </label>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={handleClearPhoto}
                      aria-label="Quitar foto"
                      className="w-7 h-7 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 flex items-center justify-center transition-colors disabled:opacity-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <label
                htmlFor="resolve-proof-input"
                className={`flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-zinc-700/90 hover:border-lime-400/50 bg-zinc-950/70 hover:bg-zinc-950 px-4 py-5 text-center cursor-pointer transition-colors ${
                  submitting ? 'pointer-events-none opacity-50' : ''
                }`}
              >
                <span className="w-10 h-10 rounded-xl bg-zinc-900 border border-zinc-800 flex items-center justify-center text-lime-400">
                  <Camera className="w-5 h-5" />
                </span>
                <div className="space-y-0.5">
                  <p className="text-xs font-bold text-zinc-200">
                    Hacer foto o subir imagen de prueba
                  </p>
                  <p className="text-[11px] text-zinc-500">
                    Se comprime automáticamente a máx. 1080px antes de subir
                  </p>
                </div>
              </label>
            )}
          </div>

          {error && (
            <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-3.5 py-2.5 text-xs text-rose-300 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
              <span>{error}</span>
            </div>
          )}

          {/* Confirmar resolución */}
          <button
            type="submit"
            disabled={!canSubmit}
            className="w-full py-3.5 rounded-2xl bg-lime-400 hover:bg-lime-300 active:scale-[0.99] text-zinc-950 font-black text-sm tracking-wide transition-all shadow-[0_0_24px_rgba(163,230,53,0.3)] disabled:opacity-45 disabled:shadow-none disabled:cursor-not-allowed flex items-center justify-center gap-2"
          >
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>
                  {proofFile
                    ? 'Subiendo foto y resolviendo...'
                    : 'Resolviendo apuesta...'}
                </span>
              </>
            ) : (
              <>
                <Gavel className="w-4 h-4" />
                <span>Confirmar resultado y repartir bote</span>
              </>
            )}
          </button>
        </form>
      </div>
    </div>
  )
}
````

## File: src/components/ShareCardButton.tsx
````typescript
import { useEffect, useRef, useState } from 'react'
import { Check, Download, Loader2, Share2 } from 'lucide-react'
import {
  shareOrDownloadStoryCard,
  type StoryCardPayload,
} from '../lib/storyCardGenerator'

interface ShareCardButtonProps {
  payload: StoryCardPayload
  label?: string
  variant?: 'compact' | 'primary' | 'secondary'
  disabled?: boolean
  className?: string
}

export function ShareCardButton({
  payload,
  label = 'Compartir Story',
  variant = 'compact',
  disabled = false,
  className = '',
}: ShareCardButtonProps) {
  const [generating, setGenerating] = useState(false)
  const [feedback, setFeedback] = useState<'shared' | 'downloaded' | 'error' | null>(
    null
  )
  const timeoutRef = useRef<number | null>(null)

  useEffect(() => {
    return () => {
      if (timeoutRef.current !== null) {
        window.clearTimeout(timeoutRef.current)
      }
    }
  }, [])

  const showTempFeedback = (status: 'shared' | 'downloaded' | 'error') => {
    setFeedback(status)
    if (timeoutRef.current !== null) {
      window.clearTimeout(timeoutRef.current)
    }
    timeoutRef.current = window.setTimeout(() => {
      setFeedback(null)
    }, 2400)
  }

  const handleClick = async () => {
    if (generating || disabled) return
    setGenerating(true)
    try {
      const result = await shareOrDownloadStoryCard(payload)
      if (result === 'shared' || result === 'downloaded') {
        showTempFeedback(result)
      }
    } catch {
      showTempFeedback('error')
    } finally {
      setGenerating(false)
    }
  }

  const variantClasses =
    variant === 'primary'
      ? 'w-full rounded-2xl bg-lime-400 hover:bg-lime-300 active:scale-[0.99] text-zinc-950 font-black text-sm py-3 px-4 shadow-[0_0_20px_rgba(163,230,53,0.25)]'
      : variant === 'secondary'
        ? 'w-full rounded-xl bg-zinc-800/90 hover:bg-zinc-800 active:scale-[0.99] border border-zinc-700/80 text-zinc-100 font-bold text-xs py-2.5 px-3.5'
        : 'inline-flex rounded-xl bg-zinc-800/90 hover:bg-zinc-800 active:scale-95 border border-zinc-700/80 text-zinc-200 hover:text-lime-300 font-bold text-xs py-1.5 px-2.5'

  const iconClass =
    variant === 'primary'
      ? 'w-4 h-4 shrink-0'
      : 'w-3.5 h-3.5 shrink-0 text-lime-400'

  const buttonText = generating
    ? 'Generando...'
    : feedback === 'shared'
      ? '¡Compartida!'
      : feedback === 'downloaded'
        ? 'PNG guardado'
        : feedback === 'error'
          ? 'Error al exportar'
          : label

  return (
    <button
      type="button"
      onClick={() => void handleClick()}
      disabled={disabled || generating}
      className={`flex items-center justify-center gap-1.5 transition-all disabled:opacity-50 disabled:cursor-not-allowed ${variantClasses} ${className}`}
    >
      {generating ? (
        <Loader2 className={`${iconClass} animate-spin`} />
      ) : feedback === 'shared' ? (
        <Check className={iconClass} />
      ) : feedback === 'downloaded' ? (
        <Download className={iconClass} />
      ) : (
        <Share2 className={iconClass} />
      )}
      <span>{buttonText}</span>
    </button>
  )
}
````

## File: src/hooks/useGroupRanking.ts
````typescript
import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import type { Group, GroupMember, WeeklyHistory } from '../types/database'

interface RankingData {
  members: GroupMember[]
  history: WeeklyHistory[]
}

async function queryGroupRanking(groupId: string): Promise<RankingData> {
  const [membersResult, historyResult] = await Promise.all([
    supabase
      .from('group_members')
      .select('*')
      .eq('group_id', groupId)
      .order('balance', { ascending: false })
      .order('nickname', { ascending: true }),
    supabase
      .from('weekly_history')
      .select('*')
      .eq('group_id', groupId)
      .order('week_start', { ascending: false })
      .order('created_at', { ascending: false }),
  ])

  if (membersResult.error) {
    throw new Error(membersResult.error.message)
  }
  if (historyResult.error) {
    throw new Error(historyResult.error.message)
  }

  return {
    members: (membersResult.data ?? []) as GroupMember[],
    history: (historyResult.data ?? []) as WeeklyHistory[],
  }
}

export function useGroupRanking(groupId: string | null) {
  const [members, setMembers] = useState<GroupMember[]>([])
  const [history, setHistory] = useState<WeeklyHistory[]>([])
  const [loadedGroupId, setLoadedGroupId] = useState<string | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const loading = Boolean(groupId && loadedGroupId !== groupId)

  useEffect(() => {
    if (!groupId) return

    let cancelled = false

    queryGroupRanking(groupId)
      .then((data) => {
        if (cancelled) return
        setMembers(data.members)
        setHistory(data.history)
        setError(null)
        setLoadedGroupId(groupId)
      })
      .catch((err: unknown) => {
        if (cancelled) return
        setError(
          err instanceof Error ? err.message : 'No se pudo cargar el ranking'
        )
        setLoadedGroupId(groupId)
      })

    return () => {
      cancelled = true
    }
  }, [groupId])

  const refetch = useCallback(async () => {
    if (!groupId) return
    setRefreshing(true)
    setError(null)
    try {
      const data = await queryGroupRanking(groupId)
      setMembers(data.members)
      setHistory(data.history)
      setLoadedGroupId(groupId)
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'No se pudo cargar el ranking'
      )
    } finally {
      setRefreshing(false)
    }
  }, [groupId])

  const updateGroupStake = useCallback(
    async (stake: string): Promise<Group> => {
      if (!groupId) {
        throw new Error('No hay ningún grupo activo seleccionado')
      }

      const { data, error: rpcError } = await supabase.rpc('update_group_stake', {
        p_group_id: groupId,
        p_stake: stake.trim(),
      })

      if (rpcError) {
        throw new Error(rpcError.message)
      }

      return data as Group
    },
    [groupId]
  )

  const claimDailyRescue = useCallback(async (): Promise<GroupMember> => {
    if (!groupId) {
      throw new Error('No hay ningún grupo activo seleccionado')
    }

    const { data, error: rpcError } = await supabase.rpc('claim_daily_rescue', {
      p_group_id: groupId,
    })

    if (rpcError) {
      throw new Error(rpcError.message)
    }

    await refetch()
    return data as GroupMember
  }, [groupId, refetch])

  return {
    members,
    history,
    loading,
    refreshing,
    error,
    refetch,
    updateGroupStake,
    claimDailyRescue,
  }
}
````

## File: src/lib/imageUtils.ts
````typescript
export interface CompressedImage {
  blob: Blob
  width: number
  height: number
  contentType: string
  extension: string
}

function loadImageElement(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file)
    const img = new Image()

    img.onload = () => {
      URL.revokeObjectURL(objectUrl)
      resolve(img)
    }

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl)
      reject(new Error('No se pudo leer la imagen seleccionada'))
    }

    img.src = objectUrl
  })
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('No se pudo comprimir la imagen'))
          return
        }
        resolve(blob)
      },
      mimeType,
      quality
    )
  })
}

/**
 * Redimensiona y comprime una imagen en cliente para que su lado mayor
 * no supere `maxDimension` px (por defecto 1080px), manteniendo la proporción.
 */
export async function compressProofImage(
  file: File,
  maxDimension = 1080,
  quality = 0.82
): Promise<CompressedImage> {
  if (!file.type.startsWith('image/')) {
    throw new Error('El archivo seleccionado debe ser una imagen')
  }

  let source: CanvasImageSource
  let origWidth: number
  let origHeight: number
  let bitmapToClose: ImageBitmap | null = null

  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file)
      bitmapToClose = bitmap
      source = bitmap
      origWidth = bitmap.width
      origHeight = bitmap.height
    } catch {
      const img = await loadImageElement(file)
      source = img
      origWidth = img.naturalWidth || img.width
      origHeight = img.naturalHeight || img.height
    }
  } else {
    const img = await loadImageElement(file)
    source = img
    origWidth = img.naturalWidth || img.width
    origHeight = img.naturalHeight || img.height
  }

  try {
    if (origWidth <= 0 || origHeight <= 0) {
      throw new Error('Dimensiones de imagen no válidas')
    }

    const scale = Math.min(1, maxDimension / Math.max(origWidth, origHeight))
    const targetWidth = Math.max(1, Math.round(origWidth * scale))
    const targetHeight = Math.max(1, Math.round(origHeight * scale))

    const canvas = document.createElement('canvas')
    canvas.width = targetWidth
    canvas.height = targetHeight

    const ctx = canvas.getContext('2d')
    if (!ctx) {
      throw new Error('No se pudo inicializar el lienzo para procesar la foto')
    }

    ctx.fillStyle = '#09090b'
    ctx.fillRect(0, 0, targetWidth, targetHeight)
    ctx.drawImage(source, 0, 0, targetWidth, targetHeight)

    const contentType = 'image/jpeg'
    const blob = await canvasToBlob(canvas, contentType, quality)

    return {
      blob,
      width: targetWidth,
      height: targetHeight,
      contentType,
      extension: 'jpg',
    }
  } finally {
    if (bitmapToClose) {
      bitmapToClose.close()
    }
  }
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  const kb = bytes / 1024
  if (kb < 1024) return `${kb.toFixed(0)} KB`
  return `${(kb / 1024).toFixed(1)} MB`
}
````

## File: src/lib/pushNotifications.ts
````typescript
import { isSupabaseConfigured, supabase } from './supabase'

export type PushPromptState =
  | 'unsupported'
  | 'ios-install-required'
  | 'denied'
  | 'subscribed'
  | 'prompt'

export function isIosDevice(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return false
  }

  const ua = navigator.userAgent || ''
  const isClassicIos = /iPad|iPhone|iPod/i.test(ua)
  const isIpadOs =
    navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1

  return isClassicIos || isIpadOs
}

export function isStandaloneMode(): boolean {
  if (typeof window === 'undefined') {
    return false
  }

  const mediaStandalone = window.matchMedia(
    '(display-mode: standalone)'
  ).matches
  const iosStandalone =
    (navigator as Navigator & { standalone?: boolean }).standalone === true

  return mediaStandalone || iosStandalone
}

export function isPushSupported(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return false
  }

  return (
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  )
}

export function urlBase64ToUint8Array(
  base64String: string
): Uint8Array<ArrayBuffer> {
  const trimmed = base64String.trim()
  const padding = '='.repeat((4 - (trimmed.length % 4)) % 4)
  const base64 = (trimmed + padding).replace(/-/g, '+').replace(/_/g, '/')
  const rawData = window.atob(base64)
  const buffer = new ArrayBuffer(rawData.length)
  const outputArray = new Uint8Array(buffer)

  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i)
  }

  return outputArray
}

function arrayBufferToBase64Url(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer)
  let binary = ''
  for (let i = 0; i < bytes.byteLength; i += 1) {
    binary += String.fromCharCode(bytes[i])
  }
  return window
    .btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
}

function extractSubscriptionKeys(subscription: PushSubscription): {
  endpoint: string
  p256dh: string
  auth: string
} {
  const json = subscription.toJSON()
  const endpoint = json.endpoint || subscription.endpoint

  const p256dhKey = subscription.getKey('p256dh')
  const authKey = subscription.getKey('auth')

  const p256dh =
    json.keys?.p256dh || (p256dhKey ? arrayBufferToBase64Url(p256dhKey) : '')
  const auth =
    json.keys?.auth || (authKey ? arrayBufferToBase64Url(authKey) : '')

  if (!endpoint || !p256dh || !auth) {
    throw new Error('La suscripción Push generada por el navegador es inválida.')
  }

  return { endpoint, p256dh, auth }
}

async function getReadyServiceWorker(
  timeoutMs = 8000
): Promise<ServiceWorkerRegistration | null> {
  if (!('serviceWorker' in navigator)) {
    return null
  }

  const existing = await navigator.serviceWorker.getRegistration()
  if (existing?.active) {
    return existing
  }

  let timeoutId: number | undefined
  try {
    const timeoutPromise = new Promise<null>((resolve) => {
      timeoutId = window.setTimeout(() => resolve(null), timeoutMs)
    })

    return await Promise.race([
      navigator.serviceWorker.ready,
      timeoutPromise,
    ])
  } finally {
    if (timeoutId !== undefined) {
      window.clearTimeout(timeoutId)
    }
  }
}

export async function getPushPromptState(
  userId: string
): Promise<PushPromptState> {
  // En iOS fuera de modo standalone, Safari oculta PushManager hasta instalar la PWA
  if (isIosDevice() && !isStandaloneMode()) {
    return 'ios-install-required'
  }

  if (!isPushSupported()) {
    return 'unsupported'
  }

  if (Notification.permission === 'denied') {
    return 'denied'
  }

  const registration = await getReadyServiceWorker()
  if (!registration) {
    return 'prompt'
  }

  const existingSubscription = await registration.pushManager.getSubscription()
  if (!existingSubscription) {
    return 'prompt'
  }

  if (!isSupabaseConfigured) {
    return 'subscribed'
  }

  const { data, error } = await supabase
    .from('push_subscriptions')
    .select('id')
    .eq('user_id', userId)
    .eq('endpoint', existingSubscription.endpoint)
    .maybeSingle()

  if (error) {
    return 'prompt'
  }

  return data ? 'subscribed' : 'prompt'
}

export async function subscribeUserToPush(userId: string): Promise<void> {
  if (!isPushSupported()) {
    throw new Error('Este navegador no soporta notificaciones Web Push.')
  }

  const vapidPublicKey = import.meta.env.VITE_VAPID_PUBLIC_KEY?.trim()
  if (!vapidPublicKey) {
    throw new Error(
      'Falta configurar VITE_VAPID_PUBLIC_KEY en las variables de entorno.'
    )
  }

  // Pedimos permiso directamente en el gesto del usuario (requerido en iOS/WebKit)
  const permission =
    Notification.permission === 'granted'
      ? 'granted'
      : await Notification.requestPermission()

  if (permission !== 'granted') {
    throw new Error(
      permission === 'denied'
        ? 'Has bloqueado los avisos en los ajustes del navegador.'
        : 'No se concedió el permiso de notificaciones.'
    )
  }

  const registration = await getReadyServiceWorker()
  if (!registration) {
    throw new Error(
      'El Service Worker aún no está activo. Recarga la app e inténtalo de nuevo.'
    )
  }

  const applicationServerKey = urlBase64ToUint8Array(vapidPublicKey)
  let subscription = await registration.pushManager.getSubscription()

  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey,
    })
  }

  let keys = extractSubscriptionKeys(subscription)

  // Limpiamos posible fila previa del mismo usuario y endpoint antes de insertar
  await supabase
    .from('push_subscriptions')
    .delete()
    .eq('user_id', userId)
    .eq('endpoint', keys.endpoint)

  let { error: insertError } = await supabase
    .from('push_subscriptions')
    .insert({
      user_id: userId,
      endpoint: keys.endpoint,
      p256dh: keys.p256dh,
      auth: keys.auth,
    })

  // Si otro usuario usó este mismo navegador antes, renovamos la suscripción para obtener un endpoint único
  if (insertError?.code === '23505') {
    await subscription.unsubscribe()
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey,
    })
    keys = extractSubscriptionKeys(subscription)

    const retry = await supabase.from('push_subscriptions').insert({
      user_id: userId,
      endpoint: keys.endpoint,
      p256dh: keys.p256dh,
      auth: keys.auth,
    })
    insertError = retry.error
  }

  if (insertError) {
    throw new Error(insertError.message)
  }
}
````

## File: src/lib/shareUtils.ts
````typescript
import type { Group } from '../types/database'

export function getGroupInviteUrl(inviteCode: string): string {
  if (typeof window === 'undefined') {
    return `/?join=${inviteCode}`
  }
  return `${window.location.origin}/?join=${inviteCode}`
}

export function buildWhatsAppShareMessage(
  group: Pick<Group, 'name' | 'invite_code' | 'weekly_stake'>,
  leaderInfo?: { nickname: string; balance: number } | null
): string {
  const inviteUrl = getGroupInviteUrl(group.invite_code)
  const lines = [
    `🍺🔥 *¡Únete a "${group.name}" en Pirra!*`,
    leaderInfo
      ? `👑 Ahora mismo manda *${leaderInfo.nickname}* con ${leaderInfo.balance.toLocaleString('es-ES')} 🪙.`
      : `🎯 Demuestra quién manda en las apuestas del grupo.`,
    `🤝 *El Pacto Semanal:* ${group.weekly_stake}`,
    `👇 Entra aquí antes de que cierre la semana:\n${inviteUrl}`,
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
````

## File: src/lib/storyCardGenerator.ts
````typescript
import type { BetOption } from '../types/database'

export interface ResolvedBetStoryPayload {
  kind: 'resolved-bet'
  groupName: string
  title: string
  winnerLabel: string
  winnerOption: BetOption | null
  totalPot: number
  participantCount?: number
  winnerPercent?: number
  isDaily?: boolean
  creatorNickname?: string
}

export interface WeeklyPodiumStoryPayload {
  kind: 'weekly-podium'
  groupName: string
  weeklyStake: string
  leader: { nickname: string; balance: number } | null
  ruined: { nickname: string; balance: number } | null
  weekLabel?: string
  totalMembers?: number
}

export type StoryCardPayload =
  | ResolvedBetStoryPayload
  | WeeklyPodiumStoryPayload

export type ShareStoryResult = 'shared' | 'downloaded' | 'cancelled'

const STORY_WIDTH = 1080
const STORY_HEIGHT = 1920
const FONT_FAMILY =
  'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.arcTo(x + w, y, x + w, y + h, radius)
  ctx.arcTo(x + w, y + h, x, y + h, radius)
  ctx.arcTo(x, y + h, x, y, radius)
  ctx.arcTo(x, y, x + w, y, radius)
  ctx.closePath()
}

function truncateLine(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string {
  if (ctx.measureText(text).width <= maxWidth) return text
  const ellipsis = '…'
  let truncated = text
  while (
    truncated.length > 1 &&
    ctx.measureText(truncated + ellipsis).width > maxWidth
  ) {
    truncated = truncated.slice(0, -1)
  }
  return truncated.trimEnd() + ellipsis
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const cleaned = text.replace(/\s+/g, ' ').trim()
  if (!cleaned) return ['']

  const words = cleaned.split(' ')
  const lines: string[] = []
  let currentLine = ''

  for (let i = 0; i < words.length; i++) {
    const word = words[i]
    const candidate = currentLine ? `${currentLine} ${word}` : word

    if (ctx.measureText(candidate).width <= maxWidth) {
      currentLine = candidate
      continue
    }

    if (currentLine) {
      lines.push(currentLine)
      currentLine = word
      if (lines.length === maxLines - 1) {
        const remaining = words.slice(i).join(' ')
        lines.push(truncateLine(ctx, remaining, maxWidth))
        return lines
      }
    } else {
      // Single very long word
      if (lines.length === maxLines - 1) {
        lines.push(truncateLine(ctx, words.slice(i).join(' '), maxWidth))
        return lines
      }
      let slice = word
      while (slice.length > 1 && ctx.measureText(slice).width > maxWidth) {
        slice = slice.slice(0, -1)
      }
      lines.push(slice)
      currentLine = word.slice(slice.length)
    }
  }

  if (currentLine) {
    lines.push(truncateLine(ctx, currentLine, maxWidth))
  }

  return lines.slice(0, maxLines)
}

function drawPill(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  text: string,
  options: {
    font: string
    textColor: string
    bgColor: string
    borderColor: string
    paddingX?: number
    height?: number
    maxWidth?: number
  }
): number {
  const paddingX = options.paddingX ?? 30
  const height = options.height ?? 58

  ctx.save()
  ctx.font = options.font
  const displayText = options.maxWidth
    ? truncateLine(ctx, text, options.maxWidth - paddingX * 2)
    : text
  const textWidth = ctx.measureText(displayText).width
  const width = Math.ceil(textWidth + paddingX * 2)

  drawRoundedRect(ctx, x, y, width, height, height / 2)
  ctx.fillStyle = options.bgColor
  ctx.fill()
  ctx.lineWidth = 2
  ctx.strokeStyle = options.borderColor
  ctx.stroke()

  ctx.fillStyle = options.textColor
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'left'
  ctx.fillText(displayText, x + paddingX, y + height / 2 + 1)
  ctx.restore()

  return width
}

function drawStoryBackground(
  ctx: CanvasRenderingContext2D,
  bottomGlowColor: string
) {
  // Base dark zinc-950
  ctx.fillStyle = '#09090b'
  ctx.fillRect(0, 0, STORY_WIDTH, STORY_HEIGHT)

  // Top-right electric lime glow
  const topGlow = ctx.createRadialGradient(
    STORY_WIDTH * 0.85,
    220,
    40,
    STORY_WIDTH * 0.85,
    220,
    780
  )
  topGlow.addColorStop(0, 'rgba(163, 230, 53, 0.22)')
  topGlow.addColorStop(0.5, 'rgba(163, 230, 53, 0.06)')
  topGlow.addColorStop(1, 'rgba(9, 9, 11, 0)')
  ctx.fillStyle = topGlow
  ctx.fillRect(0, 0, STORY_WIDTH, STORY_HEIGHT)

  // Bottom-left secondary glow
  const bottomGlow = ctx.createRadialGradient(
    STORY_WIDTH * 0.16,
    STORY_HEIGHT * 0.82,
    40,
    STORY_WIDTH * 0.16,
    STORY_HEIGHT * 0.82,
    740
  )
  bottomGlow.addColorStop(0, bottomGlowColor)
  bottomGlow.addColorStop(1, 'rgba(9, 9, 11, 0)')
  ctx.fillStyle = bottomGlow
  ctx.fillRect(0, 0, STORY_WIDTH, STORY_HEIGHT)

  // Subtle dot grid texture
  ctx.save()
  ctx.fillStyle = 'rgba(255, 255, 255, 0.035)'
  for (let gx = 48; gx < STORY_WIDTH; gx += 48) {
    for (let gy = 48; gy < STORY_HEIGHT; gy += 48) {
      ctx.beginPath()
      ctx.arc(gx, gy, 1.5, 0, Math.PI * 2)
      ctx.fill()
    }
  }
  ctx.restore()

  // Clean outer inset border
  ctx.save()
  drawRoundedRect(ctx, 36, 36, STORY_WIDTH - 72, STORY_HEIGHT - 72, 48)
  ctx.lineWidth = 2
  ctx.strokeStyle = 'rgba(163, 230, 53, 0.16)'
  ctx.stroke()
  ctx.restore()
}

function drawStoryHeader(ctx: CanvasRenderingContext2D, groupName: string) {
  const topY = 96
  const leftX = 84

  // Logo badge
  ctx.save()
  ctx.shadowColor = 'rgba(163, 230, 53, 0.35)'
  ctx.shadowBlur = 28
  drawRoundedRect(ctx, leftX, topY, 84, 84, 24)
  ctx.fillStyle = '#a3e635'
  ctx.fill()
  ctx.restore()

  ctx.save()
  ctx.fillStyle = '#09090b'
  ctx.font = `900 50px ${FONT_FAMILY}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('P', leftX + 42, topY + 44)
  ctx.restore()

  // PIRRA wordmark + tagline
  ctx.save()
  ctx.textAlign = 'left'
  ctx.textBaseline = 'top'
  ctx.fillStyle = '#fafafa'
  ctx.font = `900 38px ${FONT_FAMILY}`
  ctx.fillText('PIRRA', leftX + 106, topY + 8)

  ctx.fillStyle = '#71717a'
  ctx.font = `700 20px ${FONT_FAMILY}`
  ctx.fillText('APUESTAS SOCIALES', leftX + 106, topY + 54)
  ctx.restore()

  // Group name pill on right
  const cleanGroup = groupName.trim() || 'Mi Grupo'
  ctx.save()
  const pillFont = `700 24px ${FONT_FAMILY}`
  ctx.font = pillFont
  const maxPillWidth = 420
  const padX = 26
  const label = truncateLine(ctx, cleanGroup, maxPillWidth - padX * 2)
  const pillWidth = Math.ceil(ctx.measureText(label).width + padX * 2)
  const pillX = STORY_WIDTH - 84 - pillWidth
  const pillY = topY + 14

  drawRoundedRect(ctx, pillX, pillY, pillWidth, 56, 28)
  ctx.fillStyle = 'rgba(24, 24, 27, 0.92)'
  ctx.fill()
  ctx.lineWidth = 2
  ctx.strokeStyle = 'rgba(63, 63, 70, 0.9)'
  ctx.stroke()

  ctx.fillStyle = '#e4e4e7'
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'left'
  ctx.fillText(label, pillX + padX, pillY + 29)
  ctx.restore()
}

function drawStoryFooterWatermark(ctx: CanvasRenderingContext2D) {
  const dividerY = 1690

  // Subtle gradient divider
  const lineGrad = ctx.createLinearGradient(84, dividerY, STORY_WIDTH - 84, dividerY)
  lineGrad.addColorStop(0, 'rgba(163, 230, 53, 0)')
  lineGrad.addColorStop(0.5, 'rgba(163, 230, 53, 0.45)')
  lineGrad.addColorStop(1, 'rgba(163, 230, 53, 0)')
  ctx.fillStyle = lineGrad
  ctx.fillRect(84, dividerY, STORY_WIDTH - 168, 2)

  // Watermark brand
  ctx.save()
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'

  // Large subtle watermark wordmark
  ctx.fillStyle = '#a3e635'
  ctx.font = `900 54px ${FONT_FAMILY}`
  ctx.fillText('PIRRA', STORY_WIDTH / 2, 1766)

  ctx.fillStyle = '#71717a'
  ctx.font = `600 24px ${FONT_FAMILY}`
  ctx.fillText(
    'Empirra con tu grupo · Apuestas entre amigos',
    STORY_WIDTH / 2,
    1822
  )
  ctx.restore()
}

function renderResolvedBetStory(
  ctx: CanvasRenderingContext2D,
  payload: ResolvedBetStoryPayload
) {
  drawStoryBackground(ctx, 'rgba(163, 230, 53, 0.14)')
  drawStoryHeader(ctx, payload.groupName)

  const contentX = 84
  const contentW = STORY_WIDTH - contentX * 2
  let cursorY = 264

  // Eyebrow badge
  const eyebrowText = payload.isDaily
    ? '✨  APUESTA DEL DÍA · RESUELTA'
    : '✓  APUESTA RESUELTA'
  drawPill(ctx, contentX, cursorY, eyebrowText, {
    font: `800 24px ${FONT_FAMILY}`,
    textColor: payload.isDaily ? '#fde68a' : '#bef264',
    bgColor: payload.isDaily
      ? 'rgba(251, 191, 36, 0.16)'
      : 'rgba(163, 230, 53, 0.14)',
    borderColor: payload.isDaily
      ? 'rgba(251, 191, 36, 0.42)'
      : 'rgba(163, 230, 53, 0.4)',
    height: 60,
    paddingX: 30,
  })
  cursorY += 102

  // Bet Title
  const titleFontSize =
    payload.title.length > 85 ? 48 : payload.title.length > 48 ? 56 : 66
  const titleLineHeight = Math.round(titleFontSize * 1.24)
  ctx.save()
  ctx.font = `900 ${titleFontSize}px ${FONT_FAMILY}`
  ctx.fillStyle = '#fafafa'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'top'

  const titleLines = wrapText(ctx, payload.title, contentW, 4)
  for (const line of titleLines) {
    ctx.fillText(line, contentX, cursorY)
    cursorY += titleLineHeight
  }
  ctx.restore()

  if (payload.creatorNickname) {
    cursorY += 12
    ctx.save()
    ctx.font = `600 26px ${FONT_FAMILY}`
    ctx.fillStyle = '#a1a1aa'
    ctx.textAlign = 'left'
    ctx.textBaseline = 'top'
    ctx.fillText(`Propuesta por @${payload.creatorNickname}`, contentX, cursorY)
    ctx.restore()
    cursorY += 54
  } else {
    cursorY += 28
  }

  // Hero Winner Card
  cursorY = Math.max(cursorY + 24, 690)
  const winnerFontSize = payload.winnerLabel.length > 36 ? 48 : 58
  const winnerLineHeight = Math.round(winnerFontSize * 1.22)

  ctx.save()
  ctx.font = `900 ${winnerFontSize}px ${FONT_FAMILY}`
  const winnerLines = wrapText(ctx, payload.winnerLabel, contentW - 104, 3)
  ctx.restore()

  const winnerCardH = 152 + winnerLines.length * winnerLineHeight + 52

  ctx.save()
  ctx.shadowColor = 'rgba(163, 230, 53, 0.22)'
  ctx.shadowBlur = 44
  drawRoundedRect(ctx, contentX, cursorY, contentW, winnerCardH, 40)
  const winnerGrad = ctx.createLinearGradient(
    contentX,
    cursorY,
    contentX + contentW,
    cursorY + winnerCardH
  )
  winnerGrad.addColorStop(0, 'rgba(163, 230, 53, 0.20)')
  winnerGrad.addColorStop(0.55, 'rgba(24, 24, 27, 0.96)')
  winnerGrad.addColorStop(1, 'rgba(16, 185, 129, 0.14)')
  ctx.fillStyle = winnerGrad
  ctx.fill()
  ctx.restore()

  ctx.save()
  drawRoundedRect(ctx, contentX, cursorY, contentW, winnerCardH, 40)
  ctx.lineWidth = 3
  ctx.strokeStyle = 'rgba(163, 230, 53, 0.6)'
  ctx.stroke()
  ctx.restore()

  // Winner card header row
  const winnerLabelText = payload.winnerOption
    ? `🏆  OPCIÓN GANADORA (${payload.winnerOption})`
    : '🏆  OPCIÓN GANADORA'
  ctx.save()
  ctx.font = `900 26px ${FONT_FAMILY}`
  ctx.fillStyle = '#a3e635'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'top'
  ctx.fillText(winnerLabelText, contentX + 52, cursorY + 48)
  ctx.restore()

  if (
    typeof payload.winnerPercent === 'number' &&
    payload.winnerPercent > 0
  ) {
    const pctText = `${payload.winnerPercent}% del bote`
    ctx.save()
    ctx.font = `800 24px ${FONT_FAMILY}`
    const pctW = Math.ceil(ctx.measureText(pctText).width + 44)
    ctx.restore()
    drawPill(
      ctx,
      contentX + contentW - 52 - pctW,
      cursorY + 34,
      pctText,
      {
        font: `800 24px ${FONT_FAMILY}`,
        textColor: '#09090b',
        bgColor: '#a3e635',
        borderColor: '#a3e635',
        height: 50,
        paddingX: 22,
      }
    )
  }

  // Winner text lines
  ctx.save()
  ctx.font = `900 ${winnerFontSize}px ${FONT_FAMILY}`
  ctx.fillStyle = '#ecfccb'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'top'
  let winnerTextY = cursorY + 118
  for (const line of winnerLines) {
    ctx.fillText(line, contentX + 52, winnerTextY)
    winnerTextY += winnerLineHeight
  }
  ctx.restore()

  cursorY += winnerCardH + 40

  // Total Pot Card
  const potCardH = 264
  ctx.save()
  drawRoundedRect(ctx, contentX, cursorY, contentW, potCardH, 36)
  ctx.fillStyle = 'rgba(24, 24, 27, 0.92)'
  ctx.fill()
  ctx.lineWidth = 2
  ctx.strokeStyle = 'rgba(63, 63, 70, 0.85)'
  ctx.stroke()

  // Left lime accent bar
  drawRoundedRect(ctx, contentX + 28, cursorY + 44, 10, potCardH - 88, 5)
  ctx.fillStyle = '#a3e635'
  ctx.fill()

  ctx.textAlign = 'left'
  ctx.textBaseline = 'top'
  ctx.fillStyle = '#a1a1aa'
  ctx.font = `800 26px ${FONT_FAMILY}`
  ctx.fillText('BOTE TOTAL EN JUEGO', contentX + 68, cursorY + 48)

  ctx.fillStyle = '#a3e635'
  ctx.font = `900 84px ${FONT_FAMILY}`
  ctx.fillText(
    `${payload.totalPot.toLocaleString('es-ES')} 🪙`,
    contentX + 68,
    cursorY + 100
  )

  if (typeof payload.participantCount === 'number' && payload.participantCount > 0) {
    const label =
      payload.participantCount === 1
        ? '1 colega se empirró'
        : `${payload.participantCount} colegas se empirraron`
    ctx.fillStyle = '#d4d4d8'
    ctx.font = `600 26px ${FONT_FAMILY}`
    ctx.fillText(`👥  ${label}`, contentX + 68, cursorY + 204)
  }
  ctx.restore()

  drawStoryFooterWatermark(ctx)
}

function renderWeeklyPodiumStory(
  ctx: CanvasRenderingContext2D,
  payload: WeeklyPodiumStoryPayload
) {
  drawStoryBackground(ctx, 'rgba(244, 63, 94, 0.16)')
  drawStoryHeader(ctx, payload.groupName)

  const contentX = 84
  const contentW = STORY_WIDTH - contentX * 2
  let cursorY = 248

  // Eyebrow badge
  const eyebrow = payload.weekLabel
    ? `🏆  ${payload.weekLabel.toUpperCase()}`
    : '🏆  PODIO SEMANAL'
  drawPill(ctx, contentX, cursorY, eyebrow, {
    font: `800 24px ${FONT_FAMILY}`,
    textColor: '#bef264',
    bgColor: 'rgba(163, 230, 53, 0.14)',
    borderColor: 'rgba(163, 230, 53, 0.4)',
    height: 58,
    paddingX: 28,
  })
  cursorY += 88

  // Headline
  ctx.save()
  ctx.font = `900 60px ${FONT_FAMILY}`
  ctx.fillStyle = '#fafafa'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'top'
  const headlineLines = wrapText(ctx, payload.groupName, contentW, 2)
  for (const line of headlineLines) {
    ctx.fillText(line, contentX, cursorY)
    cursorY += 72
  }
  ctx.restore()

  cursorY += 28

  // 1. 👑 LÍDER Card
  const leaderCardH = 310
  ctx.save()
  ctx.shadowColor = 'rgba(163, 230, 53, 0.22)'
  ctx.shadowBlur = 40
  drawRoundedRect(ctx, contentX, cursorY, contentW, leaderCardH, 38)
  const leaderGrad = ctx.createLinearGradient(
    contentX,
    cursorY,
    contentX + contentW,
    cursorY + leaderCardH
  )
  leaderGrad.addColorStop(0, 'rgba(163, 230, 53, 0.20)')
  leaderGrad.addColorStop(0.55, 'rgba(24, 24, 27, 0.96)')
  leaderGrad.addColorStop(1, 'rgba(251, 191, 36, 0.14)')
  ctx.fillStyle = leaderGrad
  ctx.fill()
  ctx.restore()

  ctx.save()
  drawRoundedRect(ctx, contentX, cursorY, contentW, leaderCardH, 38)
  ctx.lineWidth = 3
  ctx.strokeStyle = 'rgba(163, 230, 53, 0.6)'
  ctx.stroke()
  ctx.restore()

  drawPill(ctx, contentX + 46, cursorY + 40, '👑  LÍDER', {
    font: `900 24px ${FONT_FAMILY}`,
    textColor: '#09090b',
    bgColor: '#a3e635',
    borderColor: '#a3e635',
    height: 50,
    paddingX: 24,
  })

  ctx.save()
  ctx.textAlign = 'left'
  ctx.textBaseline = 'top'
  if (payload.leader) {
    ctx.font = `900 62px ${FONT_FAMILY}`
    ctx.fillStyle = '#fafafa'
    ctx.fillText(
      truncateLine(ctx, `@${payload.leader.nickname}`, contentW - 92),
      contentX + 46,
      cursorY + 114
    )

    ctx.font = `900 54px ${FONT_FAMILY}`
    ctx.fillStyle = '#a3e635'
    ctx.fillText(
      `${payload.leader.balance.toLocaleString('es-ES')} 🪙`,
      contentX + 46,
      cursorY + 206
    )
  } else {
    ctx.font = `700 38px ${FONT_FAMILY}`
    ctx.fillStyle = '#a1a1aa'
    ctx.fillText('Sin líder todavía', contentX + 46, cursorY + 144)
  }
  ctx.restore()

  cursorY += leaderCardH + 34

  // 2. 💀 ARRUINADO Card
  const ruinedCardH = 310
  ctx.save()
  ctx.shadowColor = 'rgba(244, 63, 94, 0.18)'
  ctx.shadowBlur = 36
  drawRoundedRect(ctx, contentX, cursorY, contentW, ruinedCardH, 38)
  const ruinedGrad = ctx.createLinearGradient(
    contentX,
    cursorY,
    contentX + contentW,
    cursorY + ruinedCardH
  )
  ruinedGrad.addColorStop(0, 'rgba(244, 63, 94, 0.18)')
  ruinedGrad.addColorStop(0.65, 'rgba(24, 24, 27, 0.96)')
  ruinedGrad.addColorStop(1, 'rgba(24, 24, 27, 0.98)')
  ctx.fillStyle = ruinedGrad
  ctx.fill()
  ctx.restore()

  ctx.save()
  drawRoundedRect(ctx, contentX, cursorY, contentW, ruinedCardH, 38)
  ctx.lineWidth = 3
  ctx.strokeStyle = 'rgba(244, 63, 94, 0.5)'
  ctx.stroke()
  ctx.restore()

  drawPill(ctx, contentX + 46, cursorY + 40, '💀  ARRUINADO', {
    font: `900 24px ${FONT_FAMILY}`,
    textColor: '#ffe4e6',
    bgColor: 'rgba(244, 63, 94, 0.25)',
    borderColor: 'rgba(244, 63, 94, 0.6)',
    height: 50,
    paddingX: 24,
  })

  ctx.save()
  ctx.textAlign = 'left'
  ctx.textBaseline = 'top'
  if (payload.ruined) {
    ctx.font = `900 60px ${FONT_FAMILY}`
    ctx.fillStyle = '#fafafa'
    ctx.fillText(
      truncateLine(ctx, `@${payload.ruined.nickname}`, contentW - 92),
      contentX + 46,
      cursorY + 114
    )

    ctx.font = `900 52px ${FONT_FAMILY}`
    ctx.fillStyle = '#fb7185'
    ctx.fillText(
      `${payload.ruined.balance.toLocaleString('es-ES')} 🪙`,
      contentX + 46,
      cursorY + 206
    )
  } else {
    ctx.font = `700 36px ${FONT_FAMILY}`
    ctx.fillStyle = '#a1a1aa'
    ctx.fillText(
      'Falta otro colega para el duelo',
      contentX + 46,
      cursorY + 144
    )
  }
  ctx.restore()

  cursorY += ruinedCardH + 38

  // 3. 🤝 EL PACTO SEMANAL Card
  const stakeFontSize = payload.weeklyStake.length > 62 ? 36 : 42
  const stakeLineHeight = Math.round(stakeFontSize * 1.28)
  ctx.save()
  ctx.font = `800 ${stakeFontSize}px ${FONT_FAMILY}`
  const stakeLines = wrapText(ctx, payload.weeklyStake, contentW - 116, 3)
  ctx.restore()

  const stakeCardH = Math.max(
    230,
    134 + stakeLines.length * stakeLineHeight + 48
  )

  ctx.save()
  drawRoundedRect(ctx, contentX, cursorY, contentW, stakeCardH, 36)
  ctx.fillStyle = 'rgba(24, 24, 27, 0.94)'
  ctx.fill()
  ctx.lineWidth = 2
  ctx.strokeStyle = 'rgba(163, 230, 53, 0.3)'
  ctx.stroke()

  // Left lime accent bar
  drawRoundedRect(ctx, contentX + 28, cursorY + 40, 10, stakeCardH - 80, 5)
  ctx.fillStyle = '#a3e635'
  ctx.fill()

  ctx.textAlign = 'left'
  ctx.textBaseline = 'top'
  ctx.font = `900 24px ${FONT_FAMILY}`
  ctx.fillStyle = '#a3e635'
  ctx.fillText('🤝  EL PACTO SEMANAL', contentX + 68, cursorY + 46)

  ctx.font = `800 ${stakeFontSize}px ${FONT_FAMILY}`
  ctx.fillStyle = '#f4f4f5'
  let stakeY = cursorY + 102
  for (const line of stakeLines) {
    ctx.fillText(line, contentX + 68, stakeY)
    stakeY += stakeLineHeight
  }
  ctx.restore()

  drawStoryFooterWatermark(ctx)
}

function slugify(value: string): string {
  const cleaned = value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32)
  return cleaned || 'story'
}

export async function generateStoryCardPng(payload: StoryCardPayload): Promise<{
  blob: Blob
  fileName: string
  title: string
  text: string
}> {
  const canvas = document.createElement('canvas')
  canvas.width = STORY_WIDTH
  canvas.height = STORY_HEIGHT

  const ctx = canvas.getContext('2d')
  if (!ctx) {
    throw new Error('No se pudo inicializar el lienzo para generar la imagen')
  }

  if (payload.kind === 'resolved-bet') {
    renderResolvedBetStory(ctx, payload)
  } else {
    renderWeeklyPodiumStory(ctx, payload)
  }

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (result) => {
        if (result) {
          resolve(result)
        } else {
          reject(new Error('No se pudo exportar la tarjeta en formato PNG'))
        }
      },
      'image/png',
      1
    )
  })

  if (payload.kind === 'resolved-bet') {
    return {
      blob,
      fileName: `pirra-apuesta-${slugify(payload.title)}.png`,
      title: `Pirra · ${payload.title}`,
      text: `🏆 Ganó "${payload.winnerLabel}" con un bote de ${payload.totalPot.toLocaleString('es-ES')} 🪙 en Pirra`,
    }
  }

  return {
    blob,
    fileName: `pirra-podio-${slugify(payload.groupName)}.png`,
    title: `Pirra · Podio semanal de ${payload.groupName}`,
    text: `🏆 Podio semanal de ${payload.groupName} en Pirra · Pacto: ${payload.weeklyStake}`,
  }
}

function triggerPngDownload(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  link.rel = 'noopener'
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export async function shareOrDownloadStoryCard(
  payload: StoryCardPayload
): Promise<ShareStoryResult> {
  const { blob, fileName, title, text } = await generateStoryCardPng(payload)
  const file = new File([blob], fileName, { type: 'image/png' })

  if (
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function'
  ) {
    const canShareFiles =
      typeof navigator.canShare === 'function'
        ? navigator.canShare({ files: [file] })
        : false

    if (canShareFiles) {
      try {
        await navigator.share({
          files: [file],
          title,
          text,
        })
        return 'shared'
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return 'cancelled'
        }
        // Fallback to PNG download if native share fails unexpectedly
      }
    }
  }

  triggerPngDownload(blob, fileName)
  return 'downloaded'
}
````

## File: src/App.css
````css
.counter {
  font-size: 16px;
  padding: 5px 10px;
  border-radius: 5px;
  color: var(--accent);
  background: var(--accent-bg);
  border: 2px solid transparent;
  transition: border-color 0.3s;
  margin-bottom: 24px;

  &:hover {
    border-color: var(--accent-border);
  }
  &:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
}

.hero {
  position: relative;

  .base,
  .framework,
  .vite {
    inset-inline: 0;
    margin: 0 auto;
  }

  .base {
    width: 170px;
    position: relative;
    z-index: 0;
  }

  .framework,
  .vite {
    position: absolute;
  }

  .framework {
    z-index: 1;
    top: 34px;
    height: 28px;
    transform: perspective(2000px) rotateZ(300deg) rotateX(44deg) rotateY(39deg)
      scale(1.4);
  }

  .vite {
    z-index: 0;
    top: 107px;
    height: 26px;
    width: auto;
    transform: perspective(2000px) rotateZ(300deg) rotateX(40deg) rotateY(39deg)
      scale(0.8);
  }
}

#center {
  display: flex;
  flex-direction: column;
  gap: 25px;
  place-content: center;
  place-items: center;
  flex-grow: 1;

  @media (max-width: 1024px) {
    padding: 32px 20px 24px;
    gap: 18px;
  }
}

#next-steps {
  display: flex;
  border-top: 1px solid var(--border);
  text-align: left;

  & > div {
    flex: 1 1 0;
    padding: 32px;
    @media (max-width: 1024px) {
      padding: 24px 20px;
    }
  }

  .icon {
    margin-bottom: 16px;
    width: 22px;
    height: 22px;
  }

  @media (max-width: 1024px) {
    flex-direction: column;
    text-align: center;
  }
}

#docs {
  border-right: 1px solid var(--border);

  @media (max-width: 1024px) {
    border-right: none;
    border-bottom: 1px solid var(--border);
  }
}

#next-steps ul {
  list-style: none;
  padding: 0;
  display: flex;
  gap: 8px;
  margin: 32px 0 0;

  .logo {
    height: 18px;
  }

  a {
    color: var(--text-h);
    font-size: 16px;
    border-radius: 6px;
    background: var(--social-bg);
    display: flex;
    padding: 6px 12px;
    align-items: center;
    gap: 8px;
    text-decoration: none;
    transition: box-shadow 0.3s;

    &:hover {
      box-shadow: var(--shadow);
    }
    .button-icon {
      height: 18px;
      width: 18px;
    }
  }

  @media (max-width: 1024px) {
    margin-top: 20px;
    flex-wrap: wrap;
    justify-content: center;

    li {
      flex: 1 1 calc(50% - 8px);
    }

    a {
      width: 100%;
      justify-content: center;
      box-sizing: border-box;
    }
  }
}

#spacer {
  height: 88px;
  border-top: 1px solid var(--border);
  @media (max-width: 1024px) {
    height: 48px;
  }
}

.ticks {
  position: relative;
  width: 100%;

  &::before,
  &::after {
    content: '';
    position: absolute;
    top: -4.5px;
    border: 5px solid transparent;
  }

  &::before {
    left: 0;
    border-left-color: var(--border);
  }
  &::after {
    right: 0;
    border-right-color: var(--border);
  }
}
````

## File: src/index.css
````css
@import "tailwindcss";

@layer base {
  html {
    color-scheme: dark;
    background-color: #09090b;
    color: #f4f4f5;
    -webkit-tap-highlight-color: transparent;
  }

  body {
    margin: 0;
    min-height: 100dvh;
    background-color: #09090b;
    font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  }
}
````

## File: src/main.tsx
````typescript
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
````

## File: src/sw.ts
````typescript
/// <reference lib="webworker" />

import { clientsClaim } from 'workbox-core'
import { cleanupOutdatedCaches, precacheAndRoute } from 'workbox-precaching'

declare let self: ServiceWorkerGlobalScope

self.skipWaiting()
clientsClaim()
cleanupOutdatedCaches()
precacheAndRoute(self.__WB_MANIFEST)

interface PushPayload {
  title?: string
  body?: string
  url?: string
}

self.addEventListener('push', (event: PushEvent) => {
  let payload: PushPayload = {}

  if (event.data) {
    try {
      payload = event.data.json() as PushPayload
    } catch {
      payload = { body: event.data.text() }
    }
  }

  const title = payload.title?.trim() || 'Pirra'
  const body =
    payload.body?.trim() || 'Tienes novedades en tu grupo de apuestas'
  const targetUrl = payload.url?.trim() || '/'

  const options: NotificationOptions = {
    body,
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    data: { url: targetUrl },
  }

  event.waitUntil(self.registration.showNotification(title, options))
})

self.addEventListener('notificationclick', (event: NotificationEvent) => {
  event.notification.close()

  const rawUrl =
    typeof event.notification.data?.url === 'string' &&
    event.notification.data.url.trim().length > 0
      ? event.notification.data.url.trim()
      : '/'

  const targetUrl = new URL(rawUrl, self.location.origin).href

  event.waitUntil(
    (async () => {
      const windowClients = await self.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      })

      const sameOriginClient =
        windowClients.find((client) => client.url === targetUrl) ??
        windowClients.find((client) =>
          client.url.startsWith(self.location.origin)
        )

      if (sameOriginClient) {
        if (sameOriginClient.url !== targetUrl && 'navigate' in sameOriginClient) {
          try {
            await sameOriginClient.navigate(targetUrl)
          } catch {
            // Si la navegación falla en algún WebKit antiguo, al menos enfocamos la ventana
          }
        }
        await sameOriginClient.focus()
        return
      }

      if (self.clients.openWindow) {
        await self.clients.openWindow(targetUrl)
      }
    })()
  )
})
````

## File: src/vite-env.d.ts
````typescript
/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL?: string
  readonly VITE_SUPABASE_ANON_KEY?: string
  readonly VITE_VAPID_PUBLIC_KEY?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
````

## File: supabase/migrations/001_initial_schema.sql
````sql
-- ============================================================================
-- Pirra - Esquema Inicial (001_initial_schema.sql)
-- Apuestas sociales entre amigos
-- ============================================================================

create extension if not exists "pgcrypto";

-- ============================================================================
-- 1. TABLAS
-- ============================================================================

-- Grupos de amigos
create table public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) > 0),
  invite_code text not null unique default upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6))
    check (char_length(invite_code) = 6),
  created_by uuid not null references auth.users(id) on delete cascade,
  current_week_start timestamptz not null default date_trunc('week', now()),
  created_at timestamptz not null default now()
);

-- Miembros de cada grupo
create table public.group_members (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  nickname text not null check (char_length(btrim(nickname)) > 0),
  balance integer not null default 1000 check (balance >= 0),
  last_rescue_at timestamptz,
  unique (group_id, user_id)
);

-- Apuestas dentro de un grupo
create table public.bets (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  creator_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(btrim(title)) > 0),
  option_a text not null check (char_length(btrim(option_a)) > 0),
  option_b text not null check (char_length(btrim(option_b)) > 0),
  is_daily boolean not null default false,
  bonus_pot integer not null default 0 check (bonus_pot >= 0),
  closes_at timestamptz not null,
  status text not null default 'open' check (status in ('open', 'closed', 'resolved')),
  winner_option text check (winner_option in ('A', 'B')),
  proof_image_url text,
  created_at timestamptz not null default now()
);

-- Posturas / apuestas individuales de cada usuario (wagers)
create table public.wagers (
  id uuid primary key default gen_random_uuid(),
  bet_id uuid not null references public.bets(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  chosen_option text not null check (chosen_option in ('A', 'B')),
  amount integer not null check (amount > 0),
  created_at timestamptz not null default now(),
  unique (bet_id, user_id)
);

-- Historial semanal del grupo (1.º y último de cada semana)
create table public.weekly_history (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  week_start timestamptz not null,
  winner_nickname text not null,
  winner_balance integer not null,
  loser_nickname text not null,
  loser_balance integer not null,
  created_at timestamptz not null default now()
);

-- Índices de rendimiento
create index idx_group_members_group_id on public.group_members(group_id);
create index idx_group_members_user_id on public.group_members(user_id);
create index idx_bets_group_id_status on public.bets(group_id, status);
create index idx_bets_creator_id on public.bets(creator_id);
create index idx_wagers_bet_id on public.wagers(bet_id);
create index idx_wagers_user_id on public.wagers(user_id);
create index idx_weekly_history_group_week on public.weekly_history(group_id, week_start desc);

-- ============================================================================
-- 2. FUNCIONES AUXILIARES PARA RLS (evitan recursión infinita en políticas)
-- ============================================================================

create or replace function public.is_group_member(p_group_id uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1
    from public.group_members
    where group_id = p_group_id
      and user_id = auth.uid()
  );
$$;

create or replace function public.user_has_wager_on_bet(p_bet_id uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1
    from public.wagers
    where bet_id = p_bet_id
      and user_id = auth.uid()
  );
$$;

grant execute on function public.is_group_member(uuid) to authenticated;
grant execute on function public.user_has_wager_on_bet(uuid) to authenticated;

-- ============================================================================
-- 3. ROW LEVEL SECURITY (RLS)
-- ============================================================================

alter table public.groups enable row level security;
alter table public.group_members enable row level security;
alter table public.bets enable row level security;
alter table public.wagers enable row level security;
alter table public.weekly_history enable row level security;

-- Políticas de `groups`
create policy "groups_select_member"
  on public.groups
  for select
  to authenticated
  using (
    public.is_group_member(id)
    or created_by = auth.uid()
  );

create policy "groups_insert_authenticated"
  on public.groups
  for insert
  to authenticated
  with check (created_by = auth.uid());

-- Políticas de `group_members`
create policy "group_members_select_member"
  on public.group_members
  for select
  to authenticated
  using (public.is_group_member(group_id));

create policy "group_members_insert_self"
  on public.group_members
  for insert
  to authenticated
  with check (
    user_id = auth.uid()
    and balance = 1000
    and last_rescue_at is null
  );

-- Políticas de `bets`
create policy "bets_select_member"
  on public.bets
  for select
  to authenticated
  using (public.is_group_member(group_id));

-- Políticas de `wagers` (con REGLA ANTI-SPOILER)
-- Un usuario siempre puede ver su propio wager.
-- Solo puede ver los wagers de otros miembros en un bet_id si:
--   1) Es miembro del grupo de la apuesta, Y
--   2) La apuesta ya está 'resolved' O el usuario ya tiene su propio wager en ese bet_id.
create policy "wagers_select_anti_spoiler"
  on public.wagers
  for select
  to authenticated
  using (
    user_id = auth.uid()
    or exists (
      select 1
      from public.bets b
      where b.id = wagers.bet_id
        and public.is_group_member(b.group_id)
        and (
          b.status = 'resolved'
          or public.user_has_wager_on_bet(wagers.bet_id)
        )
    )
  );

-- Políticas de `weekly_history`
create policy "weekly_history_select_member"
  on public.weekly_history
  for select
  to authenticated
  using (public.is_group_member(group_id));

-- ============================================================================
-- 4. FUNCIONES RPC (SECURITY DEFINER)
-- ============================================================================

-- 4.1 Crear apuesta
create or replace function public.create_bet(
  p_group_id uuid,
  p_title text,
  p_option_a text,
  p_option_b text,
  p_closes_at timestamptz,
  p_is_daily boolean default false
)
returns public.bets
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_is_daily boolean := coalesce(p_is_daily, false);
  v_open_bets_count integer;
  v_bonus_pot integer;
  v_bet public.bets;
begin
  if v_user_id is null then
    raise exception 'Usuario no autenticado';
  end if;

  if not public.is_group_member(p_group_id) then
    raise exception 'No eres miembro de este grupo';
  end if;

  if char_length(btrim(coalesce(p_title, ''))) = 0 then
    raise exception 'El título de la apuesta es obligatorio';
  end if;

  if char_length(btrim(coalesce(p_option_a, ''))) = 0
     or char_length(btrim(coalesce(p_option_b, ''))) = 0 then
    raise exception 'Ambas opciones son obligatorias';
  end if;

  if p_closes_at <= now() then
    raise exception 'La fecha de cierre debe estar en el futuro';
  end if;

  if not v_is_daily then
    select count(*)
      into v_open_bets_count
      from public.bets
     where group_id = p_group_id
       and creator_id = v_user_id
       and status = 'open'
       and is_daily = false;

    if v_open_bets_count >= 2 then
      raise exception 'No puedes tener más de 2 apuestas abiertas simultáneamente en este grupo';
    end if;
  end if;

  v_bonus_pot := case when v_is_daily then 200 else 0 end;

  insert into public.bets (
    group_id,
    creator_id,
    title,
    option_a,
    option_b,
    is_daily,
    bonus_pot,
    closes_at,
    status
  )
  values (
    p_group_id,
    v_user_id,
    btrim(p_title),
    btrim(p_option_a),
    btrim(p_option_b),
    v_is_daily,
    v_bonus_pot,
    p_closes_at,
    'open'
  )
  returning * into v_bet;

  return v_bet;
end;
$$;

-- 4.2 Realizar apuesta (wager)
create or replace function public.place_wager(
  p_bet_id uuid,
  p_option text,
  p_amount integer
)
returns public.wagers
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_bet public.bets;
  v_member public.group_members;
  v_wager public.wagers;
begin
  if v_user_id is null then
    raise exception 'Usuario no autenticado';
  end if;

  if p_option not in ('A', 'B') then
    raise exception 'La opción elegida debe ser A o B';
  end if;

  if p_amount is null or p_amount <= 0 then
    raise exception 'El importe apostado debe ser mayor que 0';
  end if;

  select *
    into v_bet
    from public.bets
   where id = p_bet_id
   for share;

  if not found then
    raise exception 'La apuesta no existe';
  end if;

  if v_bet.status <> 'open' or now() >= v_bet.closes_at then
    raise exception 'La apuesta está cerrada y ya no admite participaciones';
  end if;

  select *
    into v_member
    from public.group_members
   where group_id = v_bet.group_id
     and user_id = v_user_id
   for update;

  if not found then
    raise exception 'No eres miembro del grupo de esta apuesta';
  end if;

  if exists (
    select 1
    from public.wagers
    where bet_id = p_bet_id
      and user_id = v_user_id
  ) then
    raise exception 'Ya has apostado en esta apuesta';
  end if;

  if v_member.balance < p_amount then
    raise exception 'Saldo insuficiente para realizar esta apuesta';
  end if;

  update public.group_members
     set balance = balance - p_amount
   where id = v_member.id;

  insert into public.wagers (
    bet_id,
    user_id,
    chosen_option,
    amount
  )
  values (
    p_bet_id,
    v_user_id,
    p_option,
    p_amount
  )
  returning * into v_wager;

  return v_wager;
end;
$$;

-- 4.3 Resolver apuesta (reparto parimutuel o devolución sin bonus)
create or replace function public.resolve_bet(
  p_bet_id uuid,
  p_winner_option text,
  p_proof_url text default null
)
returns public.bets
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_bet public.bets;
  v_total_wagered bigint;
  v_winning_pool bigint;
  v_total_pot bigint;
begin
  if v_user_id is null then
    raise exception 'Usuario no autenticado';
  end if;

  if p_winner_option not in ('A', 'B') then
    raise exception 'La opción ganadora debe ser A o B';
  end if;

  select *
    into v_bet
    from public.bets
   where id = p_bet_id
   for update;

  if not found then
    raise exception 'La apuesta no existe';
  end if;

  if v_bet.status = 'resolved' then
    raise exception 'Esta apuesta ya ha sido resuelta';
  end if;

  if not (public.is_group_member(v_bet.group_id) or v_bet.creator_id = v_user_id) then
    raise exception 'No tienes permiso para resolver esta apuesta';
  end if;

  select coalesce(sum(amount), 0)
    into v_total_wagered
    from public.wagers
   where bet_id = p_bet_id;

  select coalesce(sum(amount), 0)
    into v_winning_pool
    from public.wagers
   where bet_id = p_bet_id
     and chosen_option = p_winner_option;

  if v_total_wagered > 0 then
    if v_winning_pool > 0 then
      -- Reparto proporcional parimutuel incluyendo bonus_pot (redondeo hacia abajo)
      v_total_pot := v_total_wagered + coalesce(v_bet.bonus_pot, 0);

      update public.group_members gm
         set balance = gm.balance + floor((w.amount::numeric * v_total_pot::numeric) / v_winning_pool::numeric)::integer
        from public.wagers w
       where w.bet_id = p_bet_id
         and w.chosen_option = p_winner_option
         and gm.group_id = v_bet.group_id
         and gm.user_id = w.user_id;
    else
      -- Nadie acertó: se devuelve el importe apostado a cada participante (sin repartir el bonus)
      update public.group_members gm
         set balance = gm.balance + w.amount
        from public.wagers w
       where w.bet_id = p_bet_id
         and gm.group_id = v_bet.group_id
         and gm.user_id = w.user_id;
    end if;
  end if;

  update public.bets
     set status = 'resolved',
         winner_option = p_winner_option,
         proof_image_url = p_proof_url
   where id = p_bet_id
  returning * into v_bet;

  return v_bet;
end;
$$;

-- 4.4 Reclamar rescate diario (+150 monedas si balance = 0 y > 24h desde last_rescue_at)
create or replace function public.claim_daily_rescue(
  p_group_id uuid
)
returns public.group_members
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_member public.group_members;
begin
  if v_user_id is null then
    raise exception 'Usuario no autenticado';
  end if;

  select *
    into v_member
    from public.group_members
   where group_id = p_group_id
     and user_id = v_user_id
   for update;

  if not found then
    raise exception 'No eres miembro de este grupo';
  end if;

  if v_member.balance <> 0 then
    raise exception 'Solo puedes reclamar el rescate diario cuando tu saldo es 0';
  end if;

  if v_member.last_rescue_at is not null
     and now() - v_member.last_rescue_at <= interval '24 hours' then
    raise exception 'Debes esperar 24 horas desde tu último rescate diario';
  end if;

  update public.group_members
     set balance = balance + 150,
         last_rescue_at = now()
   where id = v_member.id
  returning * into v_member;

  return v_member;
end;
$$;

-- 4.5 Comprobar cambio de semana, guardar historial y resetear saldos a 1000
create or replace function public.check_and_reset_week(
  p_group_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_group public.groups;
  v_this_week_start timestamptz := date_trunc('week', now());
  v_winner_nickname text;
  v_winner_balance integer;
  v_loser_nickname text;
  v_loser_balance integer;
begin
  if v_user_id is null then
    raise exception 'Usuario no autenticado';
  end if;

  if not public.is_group_member(p_group_id) then
    raise exception 'No eres miembro de este grupo';
  end if;

  select *
    into v_group
    from public.groups
   where id = p_group_id
   for update;

  if not found then
    raise exception 'El grupo no existe';
  end if;

  if v_this_week_start <= v_group.current_week_start then
    return false;
  end if;

  select nickname, balance
    into v_winner_nickname, v_winner_balance
    from public.group_members
   where group_id = p_group_id
   order by balance desc, nickname asc, id asc
   limit 1;

  select nickname, balance
    into v_loser_nickname, v_loser_balance
    from public.group_members
   where group_id = p_group_id
   order by balance asc, nickname desc, id desc
   limit 1;

  if v_winner_nickname is not null and v_loser_nickname is not null then
    insert into public.weekly_history (
      group_id,
      week_start,
      winner_nickname,
      winner_balance,
      loser_nickname,
      loser_balance
    )
    values (
      p_group_id,
      v_group.current_week_start,
      v_winner_nickname,
      v_winner_balance,
      v_loser_nickname,
      v_loser_balance
    );
  end if;

  update public.groups
     set current_week_start = v_this_week_start
   where id = p_group_id;

  update public.group_members
     set balance = 1000
   where group_id = p_group_id;

  return true;
end;
$$;

-- 4.6 Funciones auxiliares de grupo (crear y unirse mediante código de invitación respetando RLS)
create or replace function public.create_group_with_member(
  p_name text,
  p_nickname text
)
returns public.groups
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_code text;
  v_group public.groups;
  v_attempts integer := 0;
begin
  if v_user_id is null then
    raise exception 'Usuario no autenticado';
  end if;

  if char_length(btrim(coalesce(p_name, ''))) = 0 then
    raise exception 'El nombre del grupo es obligatorio';
  end if;

  if char_length(btrim(coalesce(p_nickname, ''))) = 0 then
    raise exception 'El apodo es obligatorio';
  end if;

  loop
    v_attempts := v_attempts + 1;
    v_code := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));

    begin
      insert into public.groups (name, invite_code, created_by)
      values (btrim(p_name), v_code, v_user_id)
      returning * into v_group;
      exit;
    exception
      when unique_violation then
        if v_attempts >= 10 then
          raise exception 'No se pudo generar un código de invitación único';
        end if;
    end;
  end loop;

  insert into public.group_members (group_id, user_id, nickname, balance)
  values (v_group.id, v_user_id, btrim(p_nickname), 1000);

  return v_group;
end;
$$;

create or replace function public.join_group_by_code(
  p_invite_code text,
  p_nickname text
)
returns public.groups
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_group public.groups;
begin
  if v_user_id is null then
    raise exception 'Usuario no autenticado';
  end if;

  if char_length(btrim(coalesce(p_nickname, ''))) = 0 then
    raise exception 'El apodo es obligatorio';
  end if;

  select *
    into v_group
    from public.groups
   where upper(invite_code) = upper(btrim(coalesce(p_invite_code, '')));

  if not found then
    raise exception 'Código de invitación inválido';
  end if;

  insert into public.group_members (group_id, user_id, nickname, balance)
  values (v_group.id, v_user_id, btrim(p_nickname), 1000)
  on conflict (group_id, user_id) do nothing;

  return v_group;
end;
$$;

grant execute on function public.create_bet(uuid, text, text, text, timestamptz, boolean) to authenticated;
grant execute on function public.place_wager(uuid, text, integer) to authenticated;
grant execute on function public.resolve_bet(uuid, text, text) to authenticated;
grant execute on function public.claim_daily_rescue(uuid) to authenticated;
grant execute on function public.check_and_reset_week(uuid) to authenticated;
grant execute on function public.create_group_with_member(text, text) to authenticated;
grant execute on function public.join_group_by_code(text, text) to authenticated;

-- ============================================================================
-- 5. STORAGE: BUCKET PÚBLICO `bet-proofs` Y POLÍTICAS
-- ============================================================================

insert into storage.buckets (id, name, public)
values ('bet-proofs', 'bet-proofs', true)
on conflict (id) do update
  set public = true;

-- Lectura pública de las fotos de prueba
create policy "bet_proofs_public_read"
  on storage.objects
  for select
  to public
  using (bucket_id = 'bet-proofs');

-- Usuarios autenticados pueden subir fotos al bucket `bet-proofs`
create policy "bet_proofs_authenticated_insert"
  on storage.objects
  for insert
  to authenticated
  with check (bucket_id = 'bet-proofs');

-- El propietario puede actualizar o borrar sus propias fotos
create policy "bet_proofs_owner_update"
  on storage.objects
  for update
  to authenticated
  using (bucket_id = 'bet-proofs' and owner = auth.uid())
  with check (bucket_id = 'bet-proofs' and owner = auth.uid());

create policy "bet_proofs_owner_delete"
  on storage.objects
  for delete
  to authenticated
  using (bucket_id = 'bet-proofs' and owner = auth.uid());
````

## File: supabase/migrations/002_bet_participant_counts.sql
````sql
-- ============================================================================
-- Pirra - Conteo de participantes sin spoiler (002_bet_participant_counts.sql)
-- Devuelve el número total de participantes por apuesta de un grupo sin revelar
-- qué opción eligió cada usuario ni cuánto apostó.
-- ============================================================================

create or replace function public.get_group_bet_participant_counts(
  p_group_id uuid
)
returns table (
  bet_id uuid,
  participant_count integer
)
language sql
security definer
stable
set search_path = public
as $$
  select
    b.id as bet_id,
    count(w.id)::integer as participant_count
  from public.bets b
  left join public.wagers w on w.bet_id = b.id
  where b.group_id = p_group_id
    and public.is_group_member(p_group_id)
  group by b.id;
$$;

grant execute on function public.get_group_bet_participant_counts(uuid) to authenticated;
````

## File: supabase/migrations/003_weekly_stake_and_fixes.sql
````sql
-- ============================================================================
-- Pirra - Pacto semanal editable y mejoras en apuestas (003_weekly_stake_and_fixes.sql)
-- 1. Columna `weekly_stake` en `public.groups`
-- 2. RPC `update_group_stake` para miembros del grupo
-- 3. Validación de 1 Apuesta del Día por día natural en `create_bet`
-- 4. Control de resolución anticipada solo por creador en `resolve_bet`
-- ============================================================================

-- 1. Añadir pacto semanal a `public.groups`
alter table public.groups
  add column if not exists weekly_stake text not null default 'El último paga la ronda 🍻'
  check (char_length(btrim(weekly_stake)) between 1 and 100);

-- 2. RPC para actualizar el pacto semanal del grupo
create or replace function public.update_group_stake(
  p_group_id uuid,
  p_stake text
)
returns public.groups
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_clean_stake text := btrim(coalesce(p_stake, ''));
  v_group public.groups;
begin
  if v_user_id is null then
    raise exception 'Usuario no autenticado';
  end if;

  if not public.is_group_member(p_group_id) then
    raise exception 'No eres miembro de este grupo';
  end if;

  if char_length(v_clean_stake) = 0 then
    raise exception 'El pacto semanal no puede estar vacío';
  end if;

  if char_length(v_clean_stake) > 100 then
    raise exception 'El pacto semanal no puede superar los 100 caracteres';
  end if;

  update public.groups
     set weekly_stake = v_clean_stake
   where id = p_group_id
  returning * into v_group;

  if not found then
    raise exception 'El grupo no existe';
  end if;

  return v_group;
end;
$$;

-- 3. Actualizar `create_bet` con límite de 1 Apuesta del Día por día natural
create or replace function public.create_bet(
  p_group_id uuid,
  p_title text,
  p_option_a text,
  p_option_b text,
  p_closes_at timestamptz,
  p_is_daily boolean default false
)
returns public.bets
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_is_daily boolean := coalesce(p_is_daily, false);
  v_open_bets_count integer;
  v_bonus_pot integer;
  v_bet public.bets;
begin
  if v_user_id is null then
    raise exception 'Usuario no autenticado';
  end if;

  if not public.is_group_member(p_group_id) then
    raise exception 'No eres miembro de este grupo';
  end if;

  if char_length(btrim(coalesce(p_title, ''))) = 0 then
    raise exception 'El título de la apuesta es obligatorio';
  end if;

  if char_length(btrim(coalesce(p_option_a, ''))) = 0
     or char_length(btrim(coalesce(p_option_b, ''))) = 0 then
    raise exception 'Ambas opciones son obligatorias';
  end if;

  if p_closes_at <= now() then
    raise exception 'La fecha de cierre debe estar en el futuro';
  end if;

  if v_is_daily then
    -- Bloqueamos la fila del grupo para evitar condiciones de carrera simultáneas
    perform 1
      from public.groups
     where id = p_group_id
     for update;

    if exists (
      select 1
        from public.bets
       where group_id = p_group_id
         and is_daily = true
         and date_trunc('day', created_at) = date_trunc('day', now())
    ) then
      raise exception 'Ya existe una Apuesta del Día hoy en este grupo';
    end if;
  else
    select count(*)
      into v_open_bets_count
      from public.bets
     where group_id = p_group_id
       and creator_id = v_user_id
       and status = 'open'
       and is_daily = false;

    if v_open_bets_count >= 2 then
      raise exception 'No puedes tener más de 2 apuestas abiertas simultáneamente en este grupo';
    end if;
  end if;

  v_bonus_pot := case when v_is_daily then 200 else 0 end;

  insert into public.bets (
    group_id,
    creator_id,
    title,
    option_a,
    option_b,
    is_daily,
    bonus_pot,
    closes_at,
    status
  )
  values (
    p_group_id,
    v_user_id,
    btrim(p_title),
    btrim(p_option_a),
    btrim(p_option_b),
    v_is_daily,
    v_bonus_pot,
    p_closes_at,
    'open'
  )
  returning * into v_bet;

  return v_bet;
end;
$$;

-- 4. Actualizar `resolve_bet`: antes de `closes_at` solo resuelve el creador; después, cualquier miembro
create or replace function public.resolve_bet(
  p_bet_id uuid,
  p_winner_option text,
  p_proof_url text default null
)
returns public.bets
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_bet public.bets;
  v_total_wagered bigint;
  v_winning_pool bigint;
  v_total_pot bigint;
begin
  if v_user_id is null then
    raise exception 'Usuario no autenticado';
  end if;

  if p_winner_option not in ('A', 'B') then
    raise exception 'La opción ganadora debe ser A o B';
  end if;

  select *
    into v_bet
    from public.bets
   where id = p_bet_id
   for update;

  if not found then
    raise exception 'La apuesta no existe';
  end if;

  if v_bet.status = 'resolved' then
    raise exception 'Esta apuesta ya ha sido resuelta';
  end if;

  if not public.is_group_member(v_bet.group_id) then
    raise exception 'No eres miembro del grupo de esta apuesta';
  end if;

  if now() < v_bet.closes_at and v_bet.creator_id <> v_user_id then
    raise exception 'Solo el creador puede resolver la apuesta antes de su fecha de cierre';
  end if;

  select coalesce(sum(amount), 0)
    into v_total_wagered
    from public.wagers
   where bet_id = p_bet_id;

  select coalesce(sum(amount), 0)
    into v_winning_pool
    from public.wagers
   where bet_id = p_bet_id
     and chosen_option = p_winner_option;

  if v_total_wagered > 0 then
    if v_winning_pool > 0 then
      -- Reparto proporcional parimutuel incluyendo bonus_pot (redondeo hacia abajo)
      v_total_pot := v_total_wagered + coalesce(v_bet.bonus_pot, 0);

      update public.group_members gm
         set balance = gm.balance + floor((w.amount::numeric * v_total_pot::numeric) / v_winning_pool::numeric)::integer
        from public.wagers w
       where w.bet_id = p_bet_id
         and w.chosen_option = p_winner_option
         and gm.group_id = v_bet.group_id
         and gm.user_id = w.user_id;
    else
      -- Nadie acertó: se devuelve el importe apostado a cada participante (sin repartir el bonus)
      update public.group_members gm
         set balance = gm.balance + w.amount
        from public.wagers w
       where w.bet_id = p_bet_id
         and gm.group_id = v_bet.group_id
         and gm.user_id = w.user_id;
    end if;
  end if;

  update public.bets
     set status = 'resolved',
         winner_option = p_winner_option,
         proof_image_url = p_proof_url
   where id = p_bet_id
  returning * into v_bet;

  return v_bet;
end;
$$;

-- 5. Permisos de ejecución para usuarios autenticados
grant execute on function public.update_group_stake(uuid, text) to authenticated;
grant execute on function public.create_bet(uuid, text, text, text, timestamptz, boolean) to authenticated;
grant execute on function public.resolve_bet(uuid, text, text) to authenticated;
````

## File: supabase/migrations/004_bet_reactions.sql
````sql
-- ============================================================================
-- Pirra - Reacciones rápidas en apuestas (004_bet_reactions.sql)
-- 1. Tabla `public.bet_reactions` con unicidad por (bet_id, user_id, emoji)
-- 2. Índices de consulta
-- 3. Políticas RLS para lectura, inserción y borrado por miembros del grupo
-- ============================================================================

-- 1. Tabla de reacciones
create table public.bet_reactions (
  id uuid primary key default gen_random_uuid(),
  bet_id uuid not null references public.bets(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  emoji text not null check (emoji in ('🔥', '😂', '💀', '🤡')),
  created_at timestamptz not null default now(),
  unique (bet_id, user_id, emoji)
);

-- 2. Índices de rendimiento
create index idx_bet_reactions_bet_id on public.bet_reactions(bet_id);
create index idx_bet_reactions_user_id on public.bet_reactions(user_id);

-- 3. Row Level Security (RLS)
alter table public.bet_reactions enable row level security;

-- Miembros del grupo pueden leer las reacciones de las apuestas de su grupo
create policy "bet_reactions_select_member"
  on public.bet_reactions
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.bets b
      where b.id = bet_reactions.bet_id
        and public.is_group_member(b.group_id)
    )
  );

-- Miembros del grupo pueden insertar sus propias reacciones
create policy "bet_reactions_insert_self_member"
  on public.bet_reactions
  for insert
  to authenticated
  with check (
    user_id = auth.uid()
    and exists (
      select 1
      from public.bets b
      where b.id = bet_reactions.bet_id
        and public.is_group_member(b.group_id)
    )
  );

-- Miembros del grupo pueden borrar sus propias reacciones
create policy "bet_reactions_delete_self_member"
  on public.bet_reactions
  for delete
  to authenticated
  using (
    user_id = auth.uid()
    and exists (
      select 1
      from public.bets b
      where b.id = bet_reactions.bet_id
        and public.is_group_member(b.group_id)
    )
  );
````

## File: supabase/migrations/005_push_subscriptions.sql
````sql
-- ============================================================================
-- Pirra - Suscripciones Web Push (005_push_subscriptions.sql)
-- 1. Tabla `public.push_subscriptions` para almacenar endpoints VAPID por usuario
-- 2. Índice por `user_id`
-- 3. Políticas RLS: cada usuario autenticado solo puede leer, insertar y borrar
--    sus propias suscripciones
-- ============================================================================

-- 1. Tabla de suscripciones Push
create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text unique not null,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);

-- 2. Índice de rendimiento
create index idx_push_subscriptions_user_id on public.push_subscriptions(user_id);

-- 3. Row Level Security (RLS)
alter table public.push_subscriptions enable row level security;

-- Cada usuario autenticado solo puede leer sus propias suscripciones
create policy "push_subscriptions_select_own"
  on public.push_subscriptions
  for select
  to authenticated
  using (user_id = auth.uid());

-- Cada usuario autenticado solo puede insertar sus propias suscripciones
create policy "push_subscriptions_insert_own"
  on public.push_subscriptions
  for insert
  to authenticated
  with check (user_id = auth.uid());

-- Cada usuario autenticado solo puede borrar sus propias suscripciones
create policy "push_subscriptions_delete_own"
  on public.push_subscriptions
  for delete
  to authenticated
  using (user_id = auth.uid());
````

## File: .gitignore
````
# Logs
logs
*.log
npm-debug.log*
yarn-debug.log*
yarn-error.log*
pnpm-debug.log*
lerna-debug.log*

node_modules
dist
dist-ssr
*.local
.env
.env.*.local

# Editor directories and files
.vscode/*
!.vscode/extensions.json
.idea
.DS_Store
*.suo
*.ntvs*
*.njsproj
*.sln
*.sw?
````

## File: .oxlintrc.json
````json
{
  "$schema": "./node_modules/oxlint/configuration_schema.json",
  "plugins": ["react", "typescript", "oxc"],
  "rules": {
    "react/rules-of-hooks": "error",
    "react/only-export-components": ["warn", { "allowConstantExport": true }]
  }
}
````

## File: index.html
````html
<!doctype html>
<html lang="es" class="dark">
  <head>
    <meta charset="UTF-8" />
    <meta
      name="viewport"
      content="width=device-width, initial-scale=1.0, viewport-fit=cover"
    />
    <title>Pirra — Apuestas sociales entre colegas</title>
    <meta name="description" content="Apuestas sociales entre colegas" />
    <meta name="theme-color" content="#09090b" />

    <!-- iOS PWA support -->
    <meta name="apple-mobile-web-app-capable" content="yes" />
    <meta
      name="apple-mobile-web-app-status-bar-style"
      content="black-translucent"
    />
    <meta name="apple-mobile-web-app-title" content="Pirra" />

    <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
    <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
  </head>
  <body class="bg-zinc-950 text-zinc-100 antialiased selection:bg-lime-400/30 selection:text-lime-200">
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
````

## File: package.json
````json
{
  "name": "pirra",
  "private": true,
  "version": "0.0.0",
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "tsc -b && vite build",
    "lint": "oxlint",
    "preview": "vite preview"
  },
  "dependencies": {
    "@supabase/supabase-js": "^2.120.0",
    "lucide-react": "^1.86.0",
    "react": "^19.3.1",
    "react-dom": "^19.3.1"
  },
  "devDependencies": {
    "@tailwindcss/vite": "^4.3.5",
    "@types/node": "^26.6.6",
    "@types/react": "^19.3.0",
    "@types/react-dom": "^19.3.0",
    "@vitejs/plugin-react": "^6.3.0",
    "oxlint": "^1.94.0",
    "tailwindcss": "^4.3.5",
    "typescript": "~7.0.2",
    "vite": "^8.4.0",
    "vite-plugin-pwa": "^2.0.0"
  }
}
````

## File: README.md
````markdown
# React + TypeScript + Vite

This template provides a minimal setup to get React working in Vite with HMR and some Oxlint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the Oxlint configuration

If you are developing a production application, we recommend enabling type-aware lint rules by installing `tsrs` and editing `.oxlintrc.json`:

```json
{
  "$schema": "./node_modules/oxlint/configuration_schema.json",
  "plugins": ["react", "typescript", "oxc"],
  "options": {
    "typeAware": true
  },
  "rules": {
    "react/rules-of-hooks": "error",
    "react/only-export-components": ["warn", { "allowConstantExport": true }]
  }
}
```

See the [Oxlint rules documentation](https://oxc.rs/docs/guide/usage/linter/rules) for the full list of rules and categories.
````

## File: tsconfig.node.json
````json
{
  "compilerOptions": {
    "tsBuildInfoFile": "./node_modules/.tmp/tsconfig.node.tsbuildinfo",
    "target": "es2023",
    "lib": ["ES2023"],
    "types": ["node"],
    "skipLibCheck": true,

    /* Bundler mode */
    "module": "nodenext",
    "allowImportingTsExtensions": true,
    "verbatimModuleSyntax": true,
    "moduleDetection": "force",
    "noEmit": true,

    /* Linting */
    "noUnusedLocals": true,
    "noUnusedParameters": true,
    "erasableSyntaxOnly": true,
    "noFallthroughCasesInSwitch": true
  },
  "include": ["vite.config.ts"]
}
````

## File: tsconfig.sw.json
````json
{
  "compilerOptions": {
    "tsBuildInfoFile": "./node_modules/.tmp/tsconfig.sw.tsbuildinfo",
    "target": "es2023",
    "lib": ["ES2023", "WebWorker"],
    "module": "esnext",
    "skipLibCheck": true,

    /* Bundler mode */
    "moduleResolution": "bundler",
    "allowImportingTsExtensions": true,
    "verbatimModuleSyntax": true,
    "moduleDetection": "force",
    "noEmit": true,

    /* Linting */
    "noUnusedLocals": true,
    "noUnusedParameters": true,
    "erasableSyntaxOnly": true,
    "noFallthroughCasesInSwitch": true
  },
  "include": ["src/sw.ts"]
}
````

## File: src/components/AuthScreen.tsx
````typescript
import { useState, type FormEvent } from 'react'
import { Loader2, Mail, Lock, Sparkles, ArrowRight } from 'lucide-react'
import { isSupabaseConfigured, supabase } from '../lib/supabase'
import { PENDING_JOIN_CODE_STORAGE_KEY } from '../hooks/usePirraSession'

type AuthMode = 'login' | 'signup'

interface AuthScreenProps {
  pendingJoinCode: string | null
}

function mapAuthError(message: string): string {
  const lower = message.toLowerCase()
  if (lower.includes('invalid login credentials')) {
    return 'Email o contraseña incorrectos.'
  }
  if (lower.includes('user already registered')) {
    return 'Ya existe una cuenta con este email. Prueba a entrar.'
  }
  if (lower.includes('password should be at least')) {
    return 'La contraseña debe tener al menos 6 caracteres.'
  }
  if (lower.includes('email not confirmed')) {
    return 'Confirma tu email antes de entrar.'
  }
  if (lower.includes('unable to validate email')) {
    return 'Introduce un email válido.'
  }
  if (lower.includes('provider is not enabled')) {
    return 'El inicio de sesión con Google no está habilitado.'
  }
  if (lower.includes('access_denied')) {
    return 'Acceso cancelado. Inténtalo de nuevo.'
  }
  return message
}

function GoogleIcon() {
  return (
    <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
      />
    </svg>
  )
}

export function AuthScreen({ pendingJoinCode }: AuthScreenProps) {
  const [mode, setMode] = useState<AuthMode>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [googleLoading, setGoogleLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [infoMessage, setInfoMessage] = useState<string | null>(null)

  const isBusy = loading || googleLoading

  const handleGoogleSignIn = async () => {
    setError(null)
    setInfoMessage(null)

    if (pendingJoinCode) {
      try {
        sessionStorage.setItem(PENDING_JOIN_CODE_STORAGE_KEY, pendingJoinCode)
      } catch {
        // Ignore storage errors (e.g. private browsing)
      }
    }

    setGoogleLoading(true)
    try {
      const { error: oauthError } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: window.location.href,
        },
      })
      if (oauthError) {
        const mapped = mapAuthError(oauthError.message)
        setError(
          mapped === oauthError.message
            ? 'No se pudo iniciar sesión con Google. Inténtalo de nuevo.'
            : mapped
        )
        setGoogleLoading(false)
      }
    } catch {
      setError('No se pudo conectar con Google. Inténtalo de nuevo.')
      setGoogleLoading(false)
    }
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    setInfoMessage(null)

    const trimmedEmail = email.trim()
    if (!trimmedEmail || !password) {
      setError('Introduce tu email y contraseña.')
      return
    }

    setLoading(true)
    try {
      if (mode === 'login') {
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email: trimmedEmail,
          password,
        })
        if (signInError) {
          setError(mapAuthError(signInError.message))
        }
      } else {
        const { data, error: signUpError } = await supabase.auth.signUp({
          email: trimmedEmail,
          password,
        })
        if (signUpError) {
          setError(mapAuthError(signUpError.message))
        } else if (data.user && !data.session) {
          setInfoMessage(
            'Cuenta creada. Revisa tu correo para confirmar tu cuenta y luego entra.'
          )
          setMode('login')
        }
      }
    } catch {
      setError('Ha ocurrido un error inesperado. Inténtalo de nuevo.')
    } finally {
      setLoading(false)
    }
  }

  const toggleMode = (nextMode: AuthMode) => {
    setMode(nextMode)
    setError(null)
    setInfoMessage(null)
  }

  return (
    <div className="min-h-dvh bg-zinc-950 text-zinc-100 flex items-center justify-center px-4 py-8">
      <div className="w-full max-w-md space-y-6">
        {/* Branding */}
        <div className="flex flex-col items-center text-center space-y-3">
          <div className="w-14 h-14 rounded-2xl bg-lime-400 text-zinc-950 font-black text-3xl flex items-center justify-center shadow-[0_0_32px_rgba(163,230,53,0.4)]">
            P
          </div>
          <div className="flex items-baseline gap-2">
            <h1 className="text-3xl font-black tracking-wider text-zinc-50">
              PIRRA
            </h1>
            <span className="w-2.5 h-2.5 rounded-full bg-rose-500 shadow-[0_0_12px_rgba(244,63,94,0.85)]" />
          </div>
          <p className="text-sm text-zinc-400">
            Apuestas sociales entre colegas. Sin dinero real, solo pique sano.
          </p>
        </div>

        {pendingJoinCode && (
          <div className="rounded-2xl bg-lime-400/10 border border-lime-400/30 px-4 py-3 flex items-center gap-3">
            <Sparkles className="w-4 h-4 text-lime-400 shrink-0" />
            <p className="text-xs text-lime-200 leading-relaxed">
              Tienes una invitación al grupo{' '}
              <span className="font-mono font-bold text-lime-300 tracking-wider">
                {pendingJoinCode}
              </span>
              . Entra o crea cuenta para unirte.
            </p>
          </div>
        )}

        {!isSupabaseConfigured && (
          <div className="rounded-2xl bg-rose-500/10 border border-rose-500/30 px-4 py-3 text-xs text-rose-300">
            Faltan las variables <code className="font-mono">VITE_SUPABASE_URL</code>{' '}
            y <code className="font-mono">VITE_SUPABASE_ANON_KEY</code> en{' '}
            <code className="font-mono">.env</code>.
          </div>
        )}

        {/* Card */}
        <div className="bg-zinc-900/90 border border-zinc-800/80 rounded-2xl p-5 shadow-xl shadow-black/40 space-y-5">
          {/* Google OAuth primary button */}
          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={isBusy}
            className="w-full py-3 px-4 rounded-xl bg-white hover:bg-zinc-100 disabled:opacity-60 disabled:cursor-not-allowed text-zinc-950 font-bold text-sm transition-colors shadow-sm flex items-center justify-center gap-3"
          >
            {googleLoading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin text-zinc-700" />
                <span>Conectando con Google...</span>
              </>
            ) : (
              <>
                <GoogleIcon />
                <span>Continuar con Google</span>
              </>
            )}
          </button>

          {/* Divider */}
          <div className="relative flex items-center">
            <div className="flex-grow border-t border-zinc-800" />
            <span className="mx-3 shrink-0 text-xs font-medium text-zinc-500">
              o con tu email
            </span>
            <div className="flex-grow border-t border-zinc-800" />
          </div>

          {/* Toggle Entrar / Crear cuenta */}
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-zinc-950 border border-zinc-800/80">
            <button
              type="button"
              onClick={() => toggleMode('login')}
              className={`py-2 rounded-lg text-xs font-bold transition-colors ${
                mode === 'login'
                  ? 'bg-lime-400 text-zinc-950 shadow-sm'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Entrar
            </button>
            <button
              type="button"
              onClick={() => toggleMode('signup')}
              className={`py-2 rounded-lg text-xs font-bold transition-colors ${
                mode === 'signup'
                  ? 'bg-lime-400 text-zinc-950 shadow-sm'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Crear cuenta
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label
                htmlFor="auth-email"
                className="block text-xs font-semibold text-zinc-300"
              >
                Email
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="auth-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="tu@email.com"
                  className="w-full rounded-xl bg-zinc-950 border border-zinc-800 pl-10 pr-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-lime-400/60"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="auth-password"
                className="block text-xs font-semibold text-zinc-300"
              >
                Contraseña
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="auth-password"
                  type="password"
                  autoComplete={
                    mode === 'login' ? 'current-password' : 'new-password'
                  }
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Mínimo 6 caracteres"
                  className="w-full rounded-xl bg-zinc-950 border border-zinc-800 pl-10 pr-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-lime-400/60"
                />
              </div>
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-3.5 py-2.5 text-xs text-rose-300"
              >
                {error}
              </div>
            )}

            {infoMessage && (
              <div
                role="status"
                className="rounded-xl bg-lime-400/10 border border-lime-400/30 px-3.5 py-2.5 text-xs text-lime-300"
              >
                {infoMessage}
              </div>
            )}

            <button
              type="submit"
              disabled={isBusy}
              className="w-full py-3 rounded-xl bg-lime-400 hover:bg-lime-300 disabled:opacity-60 disabled:cursor-not-allowed text-zinc-950 font-black text-sm tracking-wide transition-colors shadow-[0_0_24px_rgba(163,230,53,0.25)] flex items-center justify-center gap-2"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{mode === 'login' ? 'Entrando...' : 'Creando cuenta...'}</span>
                </>
              ) : (
                <>
                  <span>{mode === 'login' ? 'Entrar a Pirra' : 'Crear cuenta'}</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>
        </div>
      </div>
    </div>
  )
}
````

## File: src/components/CreateBetForm.tsx
````typescript
import { useMemo, useState } from 'react'
import {
  AlertCircle,
  Clock,
  Info,
  Loader2,
  Rocket,
  ShieldAlert,
  Sparkles,
  Zap,
} from 'lucide-react'
import type { CreateBetInput } from '../hooks/useGroupBets'
import { useNow } from '../hooks/useGroupBets'
import {
  computeClosesAtForDuration,
  formatClosesAtLabel,
} from '../lib/betUtils'

interface BetTemplate {
  id: string
  title: string
  optionA: string
  optionB: string
}

const QUICK_BET_TEMPLATES: readonly BetTemplate[] = [
  {
    id: 'late',
    title: '¿Llega tarde hoy?',
    optionA: 'Sí',
    optionB: 'No',
  },
  {
    id: 'party',
    title: '¿Se lía esta noche?',
    optionA: 'Se lía',
    optionB: 'A casa',
  },
  {
    id: 'round',
    title: '¿Quién paga la ronda?',
    optionA: 'Él/Ella',
    optionB: 'Otro',
  },
  {
    id: 'promise',
    title: '¿Cumple lo que dijo?',
    optionA: 'Cumple',
    optionB: 'Humo',
  },
  {
    id: 'asleep',
    title: '¿Se queda dormido?',
    optionA: 'Sí',
    optionB: 'No',
  },
  {
    id: 'flake',
    title: '¿Cancela a última hora?',
    optionA: 'Bomba de humo',
    optionB: 'Aparece',
  },
  {
    id: 'last-drink',
    title: '¿Pide la penúltima?',
    optionA: 'Cae fijo',
    optionB: 'Se retira',
  },
] as const

const DURATION_OPTIONS = [
  { hours: 1, label: '1h' },
  { hours: 3, label: '3h' },
  { hours: 12, label: '12h' },
  { hours: 24, label: '24h' },
] as const

const MAX_FREE_ACTIVE_BETS = 2

interface CreateBetFormProps {
  activeFreeBetsCount: number
  onCreateBet: (input: CreateBetInput) => Promise<unknown>
  onSuccessRedirect: () => void
}

export function CreateBetForm({
  activeFreeBetsCount,
  onCreateBet,
  onSuccessRedirect,
}: CreateBetFormProps) {
  const [title, setTitle] = useState('')
  const [optionA, setOptionA] = useState('Sí')
  const [optionB, setOptionB] = useState('No')
  const [durationHours, setDurationHours] = useState<number>(3)
  const [isDaily, setIsDaily] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Refresca cada 30s para que la hora estimada y el ajuste al domingo 23:59 estén siempre al día
  const nowMs = useNow(30_000)

  const closePreview = useMemo(
    () => computeClosesAtForDuration(durationHours, nowMs),
    [durationHours, nowMs]
  )

  const isFreeLimitReached = activeFreeBetsCount >= MAX_FREE_ACTIVE_BETS
  const isBlockedByLimit = isFreeLimitReached && !isDaily

  const hasValidFields =
    title.trim().length > 0 &&
    optionA.trim().length > 0 &&
    optionB.trim().length > 0

  const canSubmit =
    !submitting &&
    !isBlockedByLimit &&
    !closePreview.isWeekClosed &&
    hasValidFields

  const applyTemplate = (template: BetTemplate) => {
    setTitle(template.title)
    setOptionA(template.optionA)
    setOptionB(template.optionB)
    setError(null)
  }

  const handleRandomTemplate = () => {
    const candidates = QUICK_BET_TEMPLATES.filter(
      (tpl) =>
        tpl.title !== title ||
        tpl.optionA !== optionA ||
        tpl.optionB !== optionB
    )
    const pool = candidates.length > 0 ? candidates : QUICK_BET_TEMPLATES
    const randomIndex = Math.floor(Math.random() * pool.length)
    applyTemplate(pool[randomIndex])
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!canSubmit) return

    const freshClose = computeClosesAtForDuration(durationHours, Date.now())
    if (freshClose.isWeekClosed) {
      setError(
        'La semana actual ya está cerrando (domingo 23:59). Inténtalo en la nueva semana.'
      )
      return
    }

    setSubmitting(true)
    setError(null)
    try {
      await onCreateBet({
        title: title.trim(),
        optionA: optionA.trim(),
        optionB: optionB.trim(),
        closesAt: freshClose.closesAt.toISOString(),
        isDaily,
      })

      setTitle('')
      setOptionA('Sí')
      setOptionB('No')
      setDurationHours(3)
      setIsDaily(false)
      onSuccessRedirect()
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'No se pudo crear la apuesta'
      )
      setSubmitting(false)
    }
  }

  return (
    <section className="space-y-4">
      {/* Cabecera + indicador discreto anti-spam */}
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold uppercase tracking-wider text-zinc-400">
            Nueva apuesta
          </h2>
          <p className="text-xs text-zinc-500 mt-1">
            Lanza un reto rápido al grupo para que tus colegas se empirren.
          </p>
        </div>

        <span
          className={`shrink-0 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold border ${
            isFreeLimitReached
              ? 'bg-amber-400/10 border-amber-400/35 text-amber-300'
              : 'bg-zinc-900 border-zinc-800 text-zinc-400'
          }`}
        >
          Tus apuestas libres activas: {activeFreeBetsCount}/{MAX_FREE_ACTIVE_BETS}
        </span>
      </div>

      {/* Aviso claro si alcanzó el límite de 2 apuestas libres activas */}
      {isBlockedByLimit && (
        <div className="rounded-2xl bg-amber-400/10 border border-amber-400/30 px-3.5 py-3 flex items-start gap-2.5 text-amber-200">
          <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <div className="space-y-0.5 text-xs">
            <p className="font-bold text-amber-200">
              Límite de apuestas libres alcanzado ({activeFreeBetsCount}/{MAX_FREE_ACTIVE_BETS})
            </p>
            <p className="text-amber-200/80 leading-relaxed">
              Resuelve alguna de tus apuestas activas para lanzar otra apuesta libre, o activa el switch de{' '}
              <span className="font-semibold text-amber-100">Apuesta del Día</span>{' '}
              más abajo.
            </p>
          </div>
        </div>
      )}

      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="bg-zinc-900/90 border border-zinc-800/80 rounded-2xl p-4 space-y-4 shadow-lg shadow-black/30"
      >
        {/* Ideas rápidas */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-300">
              <Zap className="w-3.5 h-3.5 text-lime-400" />
              Ideas rápidas
            </span>
            <button
              type="button"
              disabled={submitting}
              onClick={handleRandomTemplate}
              className="shrink-0 inline-flex items-center gap-1 rounded-full bg-zinc-950 border border-lime-400/35 px-2.5 py-1 text-[11px] font-bold text-lime-300 hover:bg-lime-400/10 hover:border-lime-400/60 active:scale-95 transition-all disabled:opacity-50"
            >
              🎲 Aleatoria
            </button>
          </div>

          <div
            className="flex items-center gap-2 overflow-x-auto pb-1 -mx-1 px-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            role="group"
            aria-label="Plantillas rápidas de apuesta"
          >
            {QUICK_BET_TEMPLATES.map((tpl) => {
              const isSelected =
                title === tpl.title &&
                optionA === tpl.optionA &&
                optionB === tpl.optionB

              return (
                <button
                  key={tpl.id}
                  type="button"
                  disabled={submitting}
                  onClick={() => applyTemplate(tpl)}
                  className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold border transition-all active:scale-95 disabled:opacity-50 ${
                    isSelected
                      ? 'bg-lime-400/15 border-lime-400 text-lime-300 shadow-[0_0_12px_rgba(163,230,53,0.16)]'
                      : 'bg-zinc-950 border-zinc-800 text-zinc-300 hover:border-zinc-700 hover:text-zinc-100'
                  }`}
                >
                  {tpl.title}
                </button>
              )
            })}
          </div>
        </div>

        {/* Título */}
        <div className="space-y-1.5">
          <label
            htmlFor="bet-title"
            className="block text-xs font-semibold text-zinc-300"
          >
            Título de la apuesta
          </label>
          <textarea
            id="bet-title"
            rows={2}
            maxLength={160}
            required
            disabled={submitting}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="¿Llega Carlos tarde hoy?"
            className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-lime-400/60 resize-none disabled:opacity-50"
          />
        </div>

        {/* Opciones A y B */}
        <div className="grid grid-cols-2 gap-2.5">
          <div className="space-y-1.5">
            <label
              htmlFor="bet-option-a"
              className="block text-xs font-semibold text-lime-400"
            >
              Opción A
            </label>
            <input
              id="bet-option-a"
              type="text"
              maxLength={60}
              required
              disabled={submitting}
              value={optionA}
              onChange={(e) => setOptionA(e.target.value)}
              placeholder="Sí"
              className="w-full rounded-xl bg-zinc-950 border border-lime-400/30 px-3 py-2.5 text-sm font-semibold text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-lime-400 disabled:opacity-50"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="bet-option-b"
              className="block text-xs font-semibold text-rose-400"
            >
              Opción B
            </label>
            <input
              id="bet-option-b"
              type="text"
              maxLength={60}
              required
              disabled={submitting}
              value={optionB}
              onChange={(e) => setOptionB(e.target.value)}
              placeholder="No"
              className="w-full rounded-xl bg-zinc-950 border border-rose-500/30 px-3 py-2.5 text-sm font-semibold text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-rose-500 disabled:opacity-50"
            />
          </div>
        </div>

        {/* Duración hasta el cierre */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-zinc-300">
              Duración hasta el cierre
            </span>
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-400">
              <Clock className="w-3 h-3 text-lime-400" />
              Cierra {formatClosesAtLabel(closePreview.closesAt, nowMs)}
            </span>
          </div>

          <div className="grid grid-cols-4 gap-2">
            {DURATION_OPTIONS.map((opt) => {
              const selected = durationHours === opt.hours
              return (
                <button
                  key={opt.hours}
                  type="button"
                  disabled={submitting}
                  onClick={() => setDurationHours(opt.hours)}
                  className={`py-2.5 rounded-xl text-xs font-extrabold border transition-all ${
                    selected
                      ? 'bg-lime-400/15 border-lime-400 text-lime-300 shadow-[0_0_16px_rgba(163,230,53,0.15)]'
                      : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
                  } disabled:opacity-50`}
                >
                  {opt.label}
                </button>
              )
            })}
          </div>

          {/* Aviso de ajuste automático por regla de cierre semanal (domingo 23:59) */}
          {closePreview.wasClamped && (
            <div className="rounded-xl bg-amber-400/10 border border-amber-400/25 px-3 py-2 flex items-start gap-2 text-[11px] text-amber-200">
              <Info className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
              <span>
                La duración seleccionada supera el fin de semana. Se ha ajustado automáticamente al cierre semanal:{' '}
                <strong className="text-amber-100">domingo a las 23:59</strong>.
              </span>
            </div>
          )}

          {closePreview.isWeekClosed && (
            <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-3 py-2 flex items-start gap-2 text-[11px] text-rose-300">
              <AlertCircle className="w-3.5 h-3.5 text-rose-400 shrink-0 mt-0.5" />
              <span>
                El cierre semanal (domingo 23:59) acaba de alcanzarse. Espera unos instantes al inicio de la nueva semana.
              </span>
            </div>
          )}
        </div>

        {/* Switch Apuesta del Día */}
        <div
          className={`rounded-2xl border p-3.5 transition-all ${
            isDaily
              ? 'bg-amber-400/10 border-amber-400/40 shadow-[0_0_20px_rgba(251,191,36,0.1)]'
              : 'bg-zinc-950/80 border-zinc-800/90'
          }`}
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0">
              <span
                className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${
                  isDaily
                    ? 'bg-amber-400 text-zinc-950'
                    : 'bg-zinc-900 border border-zinc-800 text-amber-400'
                }`}
              >
                <Sparkles className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <p className="text-xs font-bold text-zinc-100 leading-snug">
                  Marcar como Apuesta del Día (+200 🪙 bote extra)
                </p>
                <p className="text-[11px] text-zinc-400 mt-0.5">
                  Aparecerá destacada arriba del Feed y no consume tu límite de apuestas libres.
                </p>
              </div>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={isDaily}
              aria-label="Marcar como Apuesta del Día (+200 bote extra)"
              disabled={submitting}
              onClick={() => setIsDaily((prev) => !prev)}
              className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 focus:outline-none disabled:opacity-50 ${
                isDaily ? 'bg-amber-400' : 'bg-zinc-700'
              }`}
            >
              <span
                aria-hidden="true"
                className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-zinc-950 shadow transition duration-200 ${
                  isDaily ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>
        </div>

        {error && (
          <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-3.5 py-2.5 text-xs text-rose-300 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
            <span>{error}</span>
          </div>
        )}

        {/* Botón Lanzar apuesta */}
        <button
          type="submit"
          disabled={!canSubmit}
          className={`w-full py-3.5 rounded-2xl font-black text-sm tracking-wide transition-all flex items-center justify-center gap-2 disabled:opacity-45 disabled:shadow-none disabled:cursor-not-allowed ${
            isDaily
              ? 'bg-amber-400 hover:bg-amber-300 text-zinc-950 shadow-[0_0_24px_rgba(251,191,36,0.28)]'
              : 'bg-lime-400 hover:bg-lime-300 text-zinc-950 shadow-[0_0_24px_rgba(163,230,53,0.28)]'
          }`}
        >
          {submitting ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Lanzando apuesta...</span>
            </>
          ) : (
            <>
              <Rocket className="w-4 h-4" />
              <span>Lanzar apuesta</span>
            </>
          )}
        </button>
      </form>
    </section>
  )
}
````

## File: src/components/Header.tsx
````typescript
import { useEffect, useRef, useState } from 'react'
import {
  Check,
  ChevronDown,
  Coins,
  Copy,
  LogOut,
  MessageCircle,
  Plus,
} from 'lucide-react'
import type { GroupMembership } from '../hooks/usePirraSession'
import {
  buildWhatsAppShareMessage,
  copyTextToClipboard,
  getGroupInviteUrl,
  shareOnWhatsApp,
} from '../lib/shareUtils'

interface HeaderProps {
  activeMembership: GroupMembership
  memberships: GroupMembership[]
  onSelectGroup: (groupId: string) => void
  onOpenGroupModal: () => void
  onSignOut: () => Promise<void>
}

export function Header({
  activeMembership,
  memberships,
  onSelectGroup,
  onOpenGroupModal,
  onSignOut,
}: HeaderProps) {
  const [copied, setCopied] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  const copyTimeoutRef = useRef<number | null>(null)

  const { group, member } = activeMembership

  useEffect(() => {
    if (!menuOpen) return
    const handleOutsideClick = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', handleOutsideClick)
    return () => document.removeEventListener('mousedown', handleOutsideClick)
  }, [menuOpen])

  useEffect(() => {
    return () => {
      if (copyTimeoutRef.current !== null) {
        window.clearTimeout(copyTimeoutRef.current)
      }
    }
  }, [])

  const showCopiedFeedback = () => {
    setCopied(true)
    if (copyTimeoutRef.current !== null) {
      window.clearTimeout(copyTimeoutRef.current)
    }
    copyTimeoutRef.current = window.setTimeout(() => {
      setCopied(false)
    }, 2000)
  }

  const handleCopyInvite = async () => {
    const inviteUrl = getGroupInviteUrl(group.invite_code)
    await copyTextToClipboard(inviteUrl)
    showCopiedFeedback()
  }

  const handleWhatsAppInvite = async () => {
    const message = buildWhatsAppShareMessage(group)
    const result = await shareOnWhatsApp(message)
    if (result === 'copied') {
      showCopiedFeedback()
    }
  }

  return (
    <header className="sticky top-0 z-20 backdrop-blur-xl bg-zinc-950/85 border-b border-zinc-800/80 px-4 py-3 flex items-center justify-between gap-2">
      {/* Izquierda: Logo + selector de grupo */}
      <div className="relative min-w-0" ref={menuRef}>
        <button
          type="button"
          onClick={() => setMenuOpen((prev) => !prev)}
          aria-expanded={menuOpen}
          className="flex items-center gap-2.5 min-w-0 rounded-xl pr-2 py-0.5 hover:bg-zinc-900/80 transition-colors"
        >
          <div className="w-8 h-8 rounded-xl bg-lime-400 text-zinc-950 font-black text-lg flex items-center justify-center shrink-0 shadow-[0_0_20px_rgba(163,230,53,0.35)]">
            P
          </div>
          <div className="min-w-0 text-left">
            <div className="flex items-center gap-1">
              <span className="text-sm font-black tracking-tight text-zinc-50 truncate max-w-[130px]">
                {group.name}
              </span>
              <ChevronDown
                className={`w-3.5 h-3.5 text-zinc-400 shrink-0 transition-transform ${
                  menuOpen ? 'rotate-180' : ''
                }`}
              />
            </div>
            <p className="text-[11px] text-zinc-500 truncate leading-none mt-0.5">
              @{member.nickname}
            </p>
          </div>
        </button>

        {menuOpen && (
          <div className="absolute left-0 mt-2 w-64 rounded-2xl bg-zinc-900 border border-zinc-800 shadow-2xl shadow-black/70 p-2 space-y-1 z-40">
            <p className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-zinc-500">
              Tus grupos ({memberships.length})
            </p>

            <div className="max-h-56 overflow-y-auto space-y-0.5">
              {memberships.map((m) => {
                const isActive = m.group.id === group.id
                return (
                  <button
                    key={m.group.id}
                    type="button"
                    onClick={() => {
                      onSelectGroup(m.group.id)
                      setMenuOpen(false)
                    }}
                    className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-left transition-colors ${
                      isActive
                        ? 'bg-lime-400/15 text-lime-300'
                        : 'text-zinc-200 hover:bg-zinc-800/80'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold truncate">
                        {m.group.name}
                      </p>
                      <p className="text-[11px] text-zinc-500 truncate">
                        @{m.member.nickname} ·{' '}
                        {m.member.balance.toLocaleString('es-ES')} monedas
                      </p>
                    </div>
                    {isActive && (
                      <Check className="w-4 h-4 text-lime-400 shrink-0" />
                    )}
                  </button>
                )
              })}
            </div>

            <div className="border-t border-zinc-800 pt-1 mt-1 space-y-0.5">
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false)
                  onOpenGroupModal()
                }}
                className="w-full flex items-center gap-2 px-2.5 py-2 rounded-xl text-xs font-semibold text-zinc-200 hover:bg-zinc-800/80 transition-colors"
              >
                <Plus className="w-3.5 h-3.5 text-lime-400" />
                <span>Crear o unirse a grupo</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false)
                  void onSignOut()
                }}
                className="w-full flex items-center gap-2 px-2.5 py-2 rounded-xl text-xs font-semibold text-rose-400 hover:bg-rose-500/10 transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Cerrar sesión</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Derecha: Compartir en WhatsApp + copiar invitación + saldo */}
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={() => void handleWhatsAppInvite()}
          title={`Compartir invitación de ${group.name} en WhatsApp`}
          className="inline-flex items-center gap-1.5 rounded-full border border-[#25D366]/40 bg-[#25D366]/15 hover:bg-[#25D366]/25 px-2.5 py-1 text-xs font-semibold text-[#25D366] transition-all"
        >
          <MessageCircle className="w-3.5 h-3.5" />
          <span>Invitar</span>
        </button>

        <button
          type="button"
          onClick={() => void handleCopyInvite()}
          aria-label="Copiar enlace de invitación"
          title={`Copiar enlace de invitación (${group.invite_code})`}
          className={`inline-flex items-center justify-center rounded-full border p-1.5 text-xs font-semibold transition-all ${
            copied
              ? 'bg-lime-400/15 border-lime-400/50 text-lime-300'
              : 'bg-zinc-900 hover:bg-zinc-800 border-zinc-800 text-zinc-400 hover:text-zinc-200'
          }`}
        >
          {copied ? (
            <Check className="w-3.5 h-3.5 text-lime-400" />
          ) : (
            <Copy className="w-3.5 h-3.5" />
          )}
        </button>

        <div
          title="Tu saldo actual"
          className="flex items-center gap-1.5 rounded-full bg-zinc-900 border border-zinc-800 px-3 py-1 text-xs font-bold"
        >
          <Coins className="w-3.5 h-3.5 text-lime-400" />
          <span className="text-lime-400">
            {member.balance.toLocaleString('es-ES')}
          </span>
        </div>
      </div>
    </header>
  )
}
````

## File: src/hooks/usePirraSession.ts
````typescript
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Session, User } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'
import type { Group, GroupMember } from '../types/database'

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

function readPendingJoinCode(): string | null {
  return readJoinCodeFromUrl() ?? readJoinCodeFromStorage()
}

function clearJoinCodeFromUrl(): void {
  if (typeof window === 'undefined') return
  const url = new URL(window.location.href)
  if (!url.searchParams.has('join')) return
  url.searchParams.delete('join')
  const next = `${url.pathname}${url.search}${url.hash}`
  window.history.replaceState({}, '', next)
}

function clearPendingJoinCode(): void {
  clearJoinCodeFromUrl()
  try {
    sessionStorage.removeItem(PENDING_JOIN_CODE_STORAGE_KEY)
  } catch {
    // Ignore storage errors (e.g. private browsing)
  }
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
  const [memberships, setMemberships] = useState<GroupMembership[]>([])
  const [activeGroupId, setActiveGroupId] = useState<string | null>(() =>
    readStoredActiveGroupId()
  )
  const [pendingJoinCode, setPendingJoinCode] = useState<string | null>(() =>
    readPendingJoinCode()
  )

  const checkedWeekForGroupRef = useRef<string | null>(null)

  const user: User | null = session?.user ?? null

  const fetchMemberships = useCallback(async (userId: string) => {
    setGroupsLoading(true)
    try {
      const { data, error } = await supabase
        .from('group_members')
        .select('*, groups(*)')
        .eq('user_id', userId)

      if (error) {
        console.error('Error cargando grupos:', error.message)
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
            balance: row.balance,
            last_rescue_at: row.last_rescue_at,
          },
          group: row.groups,
        }))

      setMemberships(valid)

      const currentJoinCode = readPendingJoinCode()
      const invitedMatch = currentJoinCode
        ? valid.find((m) => m.group.invite_code.toUpperCase() === currentJoinCode)
        : undefined

      if (invitedMatch) {
        writeStoredActiveGroupId(invitedMatch.group.id)
        setActiveGroupId(invitedMatch.group.id)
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
    } finally {
      setGroupsLoading(false)
    }
  }, [])

  // Bootstrap auth session and subscribe to auth changes
  useEffect(() => {
    let mounted = true

    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return
      setSession(data.session)
      setAuthLoading(false)
      if (data.session?.user) {
        void fetchMemberships(data.session.user.id)
      }
    })

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!mounted) return
      setSession(nextSession)
      setAuthLoading(false)

      if (nextSession?.user) {
        void fetchMemberships(nextSession.user.id)
      } else {
        setMemberships([])
        setActiveGroupId(null)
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
    checkedWeekForGroupRef.current = activeGroupId

    let cancelled = false
    supabase
      .rpc('check_and_reset_week', { p_group_id: activeGroupId })
      .then(({ data: didReset, error }) => {
        if (cancelled) return
        if (error) {
          console.warn('No se pudo comprobar el reinicio semanal:', error.message)
          return
        }
        if (didReset) {
          void fetchMemberships(user.id)
        }
      })

    return () => {
      cancelled = true
    }
  }, [activeGroupId, user, fetchMemberships])

  const selectGroup = useCallback((groupId: string) => {
    checkedWeekForGroupRef.current = null
    setActiveGroupId(groupId)
    writeStoredActiveGroupId(groupId)
  }, [])

  const createGroup = useCallback(
    async (name: string, nickname: string): Promise<Group> => {
      if (!user) throw new Error('Debes iniciar sesión primero')

      const { data, error } = await supabase.rpc('create_group_with_member', {
        p_name: name.trim(),
        p_nickname: nickname.trim(),
      })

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
      setPendingJoinCode(null)
      clearPendingJoinCode()
      await fetchMemberships(user.id)
      return joinedGroup
    },
    [user, fetchMemberships]
  )

  const dismissPendingJoin = useCallback(() => {
    setPendingJoinCode(null)
    clearPendingJoinCode()
  }, [])

  const signOut = useCallback(async () => {
    await supabase.auth.signOut()
    writeStoredActiveGroupId(null)
    setActiveGroupId(null)
    setMemberships([])
    checkedWeekForGroupRef.current = null
  }, [])

  const refreshMemberships = useCallback(async () => {
    if (!user) return
    await fetchMemberships(user.id)
  }, [user, fetchMemberships])

  const activeMembership = useMemo(
    () => memberships.find((m) => m.group.id === activeGroupId) ?? memberships[0] ?? null,
    [memberships, activeGroupId]
  )

  return {
    session,
    user,
    authLoading,
    groupsLoading,
    memberships,
    activeMembership,
    pendingJoinCode,
    selectGroup,
    createGroup,
    joinGroup,
    dismissPendingJoin,
    signOut,
    refreshMemberships,
  }
}
````

## File: src/lib/betUtils.ts
````typescript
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
````

## File: src/lib/supabase.ts
````typescript
import { createClient } from '@supabase/supabase-js'
import type { Database } from '../types/database'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey)

if (!isSupabaseConfigured) {
  console.warn(
    'Pirra: VITE_SUPABASE_URL o VITE_SUPABASE_ANON_KEY no están configuradas en .env'
  )
}

export const supabase = createClient<Database>(
  supabaseUrl || 'https://placeholder.supabase.co',
  supabaseAnonKey || 'placeholder-anon-key'
)
````

## File: .env.example
````
VITE_SUPABASE_URL=https://tu-proyecto.supabase.co
VITE_SUPABASE_ANON_KEY=tu-anon-key-aqui
VITE_VAPID_PUBLIC_KEY=tu-vapid-public-key-aqui
````

## File: tsconfig.app.json
````json
{
  "compilerOptions": {
    "tsBuildInfoFile": "./node_modules/.tmp/tsconfig.app.tsbuildinfo",
    "target": "es2023",
    "lib": ["ES2023", "DOM"],
    "module": "esnext",
    "types": ["vite/client"],
    "allowArbitraryExtensions": true,
    "skipLibCheck": true,

    /* Bundler mode */
    "moduleResolution": "bundler",
    "allowImportingTsExtensions": true,
    "verbatimModuleSyntax": true,
    "moduleDetection": "force",
    "noEmit": true,
    "jsx": "react-jsx",

    /* Linting */
    "noUnusedLocals": true,
    "noUnusedParameters": true,
    "erasableSyntaxOnly": true,
    "noFallthroughCasesInSwitch": true
  },
  "include": ["src"],
  "exclude": ["src/sw.ts"]
}
````

## File: tsconfig.json
````json
{
  "files": [],
  "references": [
    { "path": "./tsconfig.app.json" },
    { "path": "./tsconfig.sw.json" },
    { "path": "./tsconfig.node.json" }
  ]
}
````

## File: vite.config.ts
````typescript
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      registerType: 'autoUpdate',
      devOptions: {
        enabled: true,
        type: 'module',
      },
      includeAssets: ['favicon.svg', 'apple-touch-icon.png', 'pwa-192x192.png', 'pwa-512x512.png'],
      manifest: {
        name: 'Pirra',
        short_name: 'Pirra',
        description: 'Apuestas sociales entre colegas',
        theme_color: '#09090b',
        background_color: '#09090b',
        display: 'standalone',
        orientation: 'portrait',
        start_url: '/',
        scope: '/',
        icons: [
          {
            src: 'pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png',
          },
          {
            src: 'pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
          },
          {
            src: 'pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable',
          },
        ],
      },
    }),
  ],
})
````

## File: src/components/BetCard.tsx
````typescript
import { useState } from 'react'
import {
  Camera,
  CheckCircle2,
  ChevronDown,
  Clock,
  Coins,
  Flame,
  Gavel,
  Lock,
  Sparkles,
  TrendingDown,
  TrendingUp,
  Trophy,
  Users,
} from 'lucide-react'
import type { EnrichedBet } from '../hooks/useGroupBets'
import {
  computeBetStats,
  formatCountdown,
  formatMultiplier,
  formatRelativeDate,
  getOptionLabel,
} from '../lib/betUtils'
import {
  REACTION_EMOJIS,
  type Bet,
  type BetOption,
  type ReactionEmoji,
} from '../types/database'
import { ShareCardButton } from './ShareCardButton'

interface BetCardProps {
  item: EnrichedBet
  groupName: string
  currentUserId: string
  nowMs: number
  isFeaturedDaily?: boolean
  onEmpirrar: (bet: Bet, initialOption?: BetOption) => void
  onResolve: (bet: Bet) => void
  onViewProof: (bet: Bet) => void
  onToggleReaction: (betId: string, emoji: ReactionEmoji) => void
}

export function BetCard({
  item,
  groupName,
  currentUserId,
  nowMs,
  isFeaturedDaily = false,
  onEmpirrar,
  onResolve,
  onViewProof,
  onToggleReaction,
}: BetCardProps) {
  const {
    bet,
    creatorNickname,
    wagers,
    myWager,
    participantCount,
    reactions,
  } = item
  const [showResolvedWagers, setShowResolvedWagers] = useState(false)

  const stats = computeBetStats(bet, wagers, currentUserId)
  const countdown = formatCountdown(bet.closes_at, nowMs)
  const isResolved = bet.status === 'resolved'
  const isOpenForWagering = bet.status === 'open' && !countdown.expired
  const isUnlocked = Boolean(myWager) || isResolved
  const canResolve =
    !isResolved &&
    (bet.creator_id === currentUserId ||
      bet.status === 'closed' ||
      countdown.expired)

  if (isResolved) {
    const winnerOption = bet.winner_option
    const winnerLabel = winnerOption
      ? getOptionLabel(bet, winnerOption)
      : 'Sin definir'

    return (
      <article className="bg-zinc-900/90 border border-zinc-800/80 rounded-2xl p-4 space-y-3.5 shadow-lg shadow-black/30">
        {/* Cabecera resuelta */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 rounded-full bg-zinc-800 border border-zinc-700 flex items-center justify-center text-xs font-bold text-zinc-200 shrink-0">
              {creatorNickname[0]?.toUpperCase() ?? 'P'}
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-zinc-300 truncate">
                @{creatorNickname}
                <span className="text-zinc-500 font-normal">
                  {' '}
                  · {formatRelativeDate(bet.created_at)}
                </span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {bet.is_daily && (
              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-300 bg-amber-400/10 border border-amber-400/25 px-2 py-0.5 rounded-full">
                <Sparkles className="w-2.5 h-2.5" />
                Diaria
              </span>
            )}
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-zinc-400 bg-zinc-800/90 border border-zinc-700/80 px-2 py-0.5 rounded-full">
              <CheckCircle2 className="w-3 h-3 text-lime-400" />
              Resuelta
            </span>
          </div>
        </div>

        {/* Título */}
        <h3 className="text-base font-bold text-zinc-50 leading-snug">
          {bet.title}
        </h3>

        {/* Opción ganadora */}
        <div className="rounded-xl bg-lime-400/10 border border-lime-400/35 px-3.5 py-2.5 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wider text-lime-400">
              <Trophy className="w-3 h-3" />
              Opción ganadora {winnerOption ? `(${winnerOption})` : ''}
            </span>
            <p className="text-sm font-black text-lime-200 mt-0.5 break-words">
              {winnerLabel}
            </p>
          </div>

          {winnerOption && (
            <span className="text-xs font-bold text-lime-300/80 bg-lime-400/15 px-2 py-1 rounded-lg shrink-0">
              {winnerOption === 'A' ? stats.percentA : stats.percentB}%
            </span>
          )}
        </div>

        {/* Balance del usuario en esta apuesta */}
        {stats.resolution && (
          <div>
            {stats.resolution.status === 'won' && (
              <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-3.5 py-2.5 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <TrendingUp className="w-4 h-4 text-emerald-400 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs font-black text-emerald-300">
                      Ganaste +{stats.resolution.net.toLocaleString('es-ES')} 🪙
                    </p>
                    <p className="text-[11px] text-emerald-300/75">
                      Apostaste {stats.resolution.staked.toLocaleString('es-ES')}{' '}
                      🪙 → Cobraste{' '}
                      {stats.resolution.payout.toLocaleString('es-ES')} 🪙
                    </p>
                  </div>
                </div>
              </div>
            )}

            {stats.resolution.status === 'lost' && (
              <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-3.5 py-2.5 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <TrendingDown className="w-4 h-4 text-rose-400 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs font-black text-rose-300">
                      Perdiste{' '}
                      {stats.resolution.net.toLocaleString('es-ES')} 🪙
                    </p>
                    {myWager && (
                      <p className="text-[11px] text-rose-300/75 truncate">
                        Elegiste: {getOptionLabel(bet, myWager.chosen_option)}
                      </p>
                    )}
                  </div>
                </div>
              </div>
            )}

            {stats.resolution.status === 'refunded' && (
              <div className="rounded-xl bg-zinc-800/70 border border-zinc-700/80 px-3.5 py-2.5">
                <p className="text-xs font-bold text-zinc-200">
                  Devuelto (+0 🪙)
                </p>
                <p className="text-[11px] text-zinc-400">
                  Nadie acertó · Recuperaste tus{' '}
                  {stats.resolution.staked.toLocaleString('es-ES')} 🪙
                </p>
              </div>
            )}

            {stats.resolution.status === 'did_not_participate' && (
              <div className="rounded-xl bg-zinc-950/70 border border-zinc-800/80 px-3.5 py-2 text-xs text-zinc-500">
                No participaste en esta apuesta
              </div>
            )}
          </div>
        )}

        {/* Reacciones rápidas */}
        <div
          className="grid grid-cols-4 gap-2"
          role="group"
          aria-label="Reacciones a la apuesta"
        >
          {REACTION_EMOJIS.map((emoji) => {
            let count = 0
            let hasReacted = false
            for (const reaction of reactions) {
              if (reaction.emoji === emoji) {
                count += 1
                if (reaction.user_id === currentUserId) {
                  hasReacted = true
                }
              }
            }

            return (
              <button
                key={emoji}
                type="button"
                aria-pressed={hasReacted}
                aria-label={`Reaccionar con ${emoji} (${count})`}
                onClick={() => onToggleReaction(bet.id, emoji)}
                className={`flex items-center justify-center gap-1.5 rounded-xl py-2 px-2 border text-xs font-bold tabular-nums active:scale-95 transition-all ${
                  hasReacted
                    ? 'bg-lime-400/15 border-lime-400/50 text-lime-200 shadow-[0_0_12px_rgba(163,230,53,0.16)]'
                    : 'bg-zinc-950/75 border-zinc-800/90 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
                }`}
              >
                <span className="text-sm leading-none">{emoji}</span>
                <span
                  className={
                    hasReacted
                      ? 'text-lime-300 font-extrabold'
                      : count > 0
                        ? 'text-zinc-200'
                        : 'text-zinc-500'
                  }
                >
                  {count}
                </span>
              </button>
            )
          })}
        </div>

        {/* Acciones resuelta: foto de prueba + compartir Story */}
        <div
          className={
            bet.proof_image_url ? 'grid grid-cols-2 gap-2' : 'block'
          }
        >
          {bet.proof_image_url && (
            <button
              type="button"
              onClick={() => onViewProof(bet)}
              className="w-full py-2.5 px-3 rounded-xl bg-zinc-800/90 hover:bg-zinc-800 border border-zinc-700/80 text-xs font-bold text-zinc-100 flex items-center justify-center gap-1.5 transition-colors"
            >
              <Camera className="w-3.5 h-3.5 text-lime-400 shrink-0" />
              <span className="truncate">Ver prueba</span>
            </button>
          )}

          <ShareCardButton
            variant="secondary"
            label="Compartir Story"
            payload={{
              kind: 'resolved-bet',
              groupName,
              title: bet.title,
              winnerLabel,
              winnerOption,
              totalPot: stats.totalPot,
              participantCount: wagers.length,
              winnerPercent: winnerOption
                ? winnerOption === 'A'
                  ? stats.percentA
                  : stats.percentB
                : undefined,
              isDaily: bet.is_daily,
              creatorNickname,
            }}
          />
        </div>

        {/* Footer resuelta + desplegable de participantes */}
        <div className="pt-2 border-t border-zinc-800/70 space-y-2">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span className="inline-flex items-center gap-1.5">
              <Coins className="w-3.5 h-3.5 text-lime-400" />
              Bote:{' '}
              <span className="font-bold text-zinc-200">
                {stats.totalPot.toLocaleString('es-ES')} 🪙
              </span>
            </span>

            {wagers.length > 0 ? (
              <button
                type="button"
                onClick={() => setShowResolvedWagers((prev) => !prev)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-zinc-400 hover:text-zinc-200 transition-colors"
              >
                <Users className="w-3.5 h-3.5" />
                <span>
                  {wagers.length}{' '}
                  {wagers.length === 1 ? 'colega' : 'colegas'}
                </span>
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform ${
                    showResolvedWagers ? 'rotate-180' : ''
                  }`}
                />
              </button>
            ) : (
              <span className="text-zinc-500">Sin participantes</span>
            )}
          </div>

          {showResolvedWagers && wagers.length > 0 && (
            <div className="space-y-1.5 pt-1">
              {wagers.map((w) => {
                const isWinner = w.chosen_option === bet.winner_option
                const isMe = w.user_id === currentUserId
                return (
                  <div
                    key={w.id}
                    className={`flex items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-xs border ${
                      isWinner
                        ? 'bg-lime-400/5 border-lime-400/20'
                        : 'bg-zinc-950/60 border-zinc-800/70'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-semibold text-zinc-200 truncate">
                        {w.nickname}
                        {isMe && (
                          <span className="ml-1 text-[10px] font-bold text-lime-400">
                            (Tú)
                          </span>
                        )}
                      </span>
                      <span
                        className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md truncate max-w-[115px] ${
                          w.chosen_option === 'A'
                            ? 'bg-lime-400/15 text-lime-300'
                            : 'bg-rose-500/15 text-rose-300'
                        }`}
                      >
                        {w.chosen_option} · {getOptionLabel(bet, w.chosen_option)}
                      </span>
                    </div>
                    <span className="font-bold tabular-nums text-zinc-300 shrink-0">
                      {w.amount.toLocaleString('es-ES')} 🪙
                    </span>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </article>
    )
  }

  // Tarjeta de apuesta ACTIVA (incluyendo la Diaria destacada)
  const bonusLabel = `+${bet.bonus_pot > 0 ? bet.bonus_pot : 200} 🪙 Bote Extra`

  return (
    <article
      className={
        isFeaturedDaily
          ? 'relative overflow-hidden rounded-3xl p-4 space-y-3.5 bg-gradient-to-br from-amber-500/15 via-zinc-900/95 to-lime-500/10 border border-amber-400/40 shadow-[0_0_32px_rgba(251,191,36,0.12)]'
          : 'bg-zinc-900/90 border border-zinc-800/80 rounded-2xl p-4 space-y-3.5 shadow-lg shadow-black/30'
      }
    >
      {/* Cabecera destacada para Apuesta Diaria */}
      {isFeaturedDaily && (
        <div className="flex items-center justify-between gap-2 pb-1 border-b border-amber-400/20">
          <div className="flex items-center gap-1.5">
            <span className="inline-flex items-center justify-center w-6 h-6 rounded-lg bg-amber-400 text-zinc-950">
              <Sparkles className="w-3.5 h-3.5" />
            </span>
            <span className="text-xs font-black uppercase tracking-wider text-amber-300">
              Apuesta del Día
            </span>
          </div>

          <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/20 border border-amber-300/40 px-2.5 py-1 text-[11px] font-black text-amber-200 shadow-[0_0_16px_rgba(251,191,36,0.2)]">
            {bonusLabel}
          </span>
        </div>
      )}

      {/* Meta superior: creador + cuenta atrás */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-full bg-zinc-800 border border-zinc-700 flex items-center justify-center text-xs font-bold text-zinc-200 shrink-0">
            {creatorNickname[0]?.toUpperCase() ?? 'P'}
          </div>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-zinc-300 truncate">
              @{creatorNickname}
              <span className="text-zinc-500 font-normal">
                {' '}
                · {formatRelativeDate(bet.created_at)}
              </span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {bet.is_daily && !isFeaturedDaily && (
            <span className="inline-flex items-center gap-1 text-[10px] font-black text-amber-300 bg-amber-400/15 border border-amber-400/30 px-2 py-0.5 rounded-full">
              +{bet.bonus_pot || 200} 🪙
            </span>
          )}
          <span
            className={`inline-flex items-center gap-1 text-[11px] font-bold tabular-nums px-2.5 py-0.5 rounded-full border ${
              countdown.expired || bet.status !== 'open'
                ? 'bg-zinc-800/90 border-zinc-700 text-zinc-400'
                : countdown.isUrgent
                  ? 'bg-rose-500/15 border-rose-500/35 text-rose-300'
                  : isFeaturedDaily
                    ? 'bg-amber-400/15 border-amber-400/35 text-amber-200'
                    : 'bg-zinc-950/90 border-zinc-800 text-zinc-300'
            }`}
          >
            <Clock className="w-3 h-3" />
            <span>{countdown.label}</span>
          </span>
        </div>
      </div>

      {/* Título de la apuesta */}
      <h3
        className={`font-bold text-zinc-50 leading-snug ${
          isFeaturedDaily ? 'text-lg font-black tracking-tight' : 'text-base'
        }`}
      >
        {bet.title}
      </h3>

      {/* ESTADO BLOQUEADO (EFECTO BEREAL) */}
      {!isUnlocked ? (
        <div className="space-y-3">
          {/* Opciones A y B sin revelar elecciones */}
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={!isOpenForWagering}
              onClick={() => onEmpirrar(bet, 'A')}
              className="rounded-xl bg-lime-400/10 hover:bg-lime-400/15 border border-lime-400/30 px-3 py-2.5 text-left transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
            >
              <span className="block text-[10px] font-black uppercase tracking-wider text-lime-400">
                Opción A
              </span>
              <span className="block text-sm font-bold text-lime-200 mt-0.5 leading-snug break-words">
                {bet.option_a}
              </span>
            </button>

            <button
              type="button"
              disabled={!isOpenForWagering}
              onClick={() => onEmpirrar(bet, 'B')}
              className="rounded-xl bg-rose-500/10 hover:bg-rose-500/15 border border-rose-500/30 px-3 py-2.5 text-left transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
            >
              <span className="block text-[10px] font-black uppercase tracking-wider text-rose-400">
                Opción B
              </span>
              <span className="block text-sm font-bold text-rose-200 mt-0.5 leading-snug break-words">
                {bet.option_b}
              </span>
            </button>
          </div>

          {/* Bloque difuminado estilo BeReal */}
          <div className="relative rounded-2xl border border-zinc-800/80 bg-zinc-950/75 overflow-hidden px-3.5 py-3">
            {/* Contenido señuelo difuminado */}
            <div
              aria-hidden="true"
              className="blur-md select-none pointer-events-none space-y-2.5 opacity-60"
            >
              <div className="flex items-center justify-between text-xs font-bold">
                <span className="text-lime-400">62% · x1.61</span>
                <span className="text-zinc-300">Bote: 840 🪙</span>
                <span className="text-rose-400">38% · x2.63</span>
              </div>
              <div className="h-2 rounded-full bg-zinc-800 overflow-hidden flex">
                <div className="w-3/5 bg-lime-400" />
                <div className="w-2/5 bg-rose-500" />
              </div>
              <div className="space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-zinc-300">@marcos · Opción A</span>
                  <span className="text-lime-300">250 🪙</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-zinc-300">@lucia · Opción B</span>
                  <span className="text-rose-300">150 🪙</span>
                </div>
              </div>
            </div>

            {/* Mensaje visible sobre el blur */}
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-4 bg-zinc-950/35">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-zinc-900/95 border border-zinc-700/90 px-3 py-1.5 shadow-lg">
                <Lock className="w-3.5 h-3.5 text-lime-400 shrink-0" />
                <span className="text-xs font-bold text-zinc-100">
                  Empirra para ver qué han elegido tus amigos
                </span>
              </div>
            </div>
          </div>

          {/* Pie + botón Empirrar */}
          <div className="flex items-center justify-between gap-3 pt-1">
            <span className="inline-flex items-center gap-1.5 text-xs text-zinc-400">
              <Users className="w-3.5 h-3.5 text-zinc-500" />
              <span>
                {participantCount}{' '}
                {participantCount === 1 ? 'participante' : 'participantes'}
              </span>
            </span>

            {isOpenForWagering ? (
              <button
                type="button"
                onClick={() => onEmpirrar(bet)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-lime-400 hover:bg-lime-300 active:scale-[0.98] text-zinc-950 font-black text-xs px-4 py-2.5 transition-all shadow-[0_0_20px_rgba(163,230,53,0.3)]"
              >
                <Flame className="w-3.5 h-3.5" />
                <span>Empirrar</span>
              </button>
            ) : (
              <span className="text-xs font-semibold text-zinc-500">
                Esperando resultado
              </span>
            )}
          </div>
        </div>
      ) : (
        /* ESTADO DESBLOQUEADO (el usuario ya empirró) */
        <div className="space-y-3">
          {/* Bote total + participantes */}
          <div className="flex items-center justify-between gap-2 rounded-xl bg-zinc-950/80 border border-zinc-800/80 px-3 py-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <Coins className="w-4 h-4 text-lime-400 shrink-0" />
              <span className="text-xs text-zinc-400">Bote total:</span>
              <span className="text-sm font-black tabular-nums text-lime-400">
                {stats.totalPot.toLocaleString('es-ES')} 🪙
              </span>
              {stats.bonusPot > 0 && (
                <span className="text-[10px] font-bold text-amber-300 bg-amber-400/15 px-1.5 py-0.5 rounded-md shrink-0">
                  +{stats.bonusPot} extra
                </span>
              )}
            </div>

            <span className="inline-flex items-center gap-1 text-xs text-zinc-400 shrink-0">
              <Users className="w-3.5 h-3.5 text-zinc-500" />
              {participantCount}
            </span>
          </div>

          {/* Opciones con % y multiplicador estimado */}
          <div className="grid grid-cols-2 gap-2.5">
            <div
              className={`rounded-xl border p-3 space-y-1.5 ${
                myWager?.chosen_option === 'A'
                  ? 'bg-lime-400/15 border-lime-400 shadow-[0_0_16px_rgba(163,230,53,0.14)]'
                  : 'bg-lime-400/5 border-lime-400/25'
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-[10px] font-black uppercase tracking-wider text-lime-400">
                  Opción A
                </span>
                {myWager?.chosen_option === 'A' && (
                  <span className="text-[10px] font-black bg-lime-400 text-zinc-950 px-1.5 py-0.5 rounded-md">
                    Tú
                  </span>
                )}
              </div>
              <p className="text-sm font-bold text-lime-100 leading-snug break-words">
                {bet.option_a}
              </p>
              <div className="flex items-baseline justify-between pt-1 border-t border-lime-400/15">
                <span className="text-xs font-extrabold tabular-nums text-lime-300">
                  {stats.percentA}%
                </span>
                <span
                  title="Multiplicador estimado actual"
                  className="text-sm font-black tabular-nums text-lime-400"
                >
                  {formatMultiplier(stats.multiplierA)}
                </span>
              </div>
            </div>

            <div
              className={`rounded-xl border p-3 space-y-1.5 ${
                myWager?.chosen_option === 'B'
                  ? 'bg-rose-500/15 border-rose-500 shadow-[0_0_16px_rgba(244,63,94,0.14)]'
                  : 'bg-rose-500/5 border-rose-500/25'
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-[10px] font-black uppercase tracking-wider text-rose-400">
                  Opción B
                </span>
                {myWager?.chosen_option === 'B' && (
                  <span className="text-[10px] font-black bg-rose-500 text-zinc-50 px-1.5 py-0.5 rounded-md">
                    Tú
                  </span>
                )}
              </div>
              <p className="text-sm font-bold text-rose-100 leading-snug break-words">
                {bet.option_b}
              </p>
              <div className="flex items-baseline justify-between pt-1 border-t border-rose-500/15">
                <span className="text-xs font-extrabold tabular-nums text-rose-300">
                  {stats.percentB}%
                </span>
                <span
                  title="Multiplicador estimado actual"
                  className="text-sm font-black tabular-nums text-rose-400"
                >
                  {formatMultiplier(stats.multiplierB)}
                </span>
              </div>
            </div>
          </div>

          {/* Barra de proporción A vs B */}
          <div className="h-2 rounded-full bg-zinc-800 overflow-hidden flex">
            <div
              className="bg-lime-400 transition-all duration-300"
              style={{ width: `${stats.percentA}%` }}
            />
            <div
              className="bg-rose-500 transition-all duration-300"
              style={{ width: `${stats.percentB}%` }}
            />
          </div>

          {/* Resumen rápido de tu apuesta */}
          {myWager && (
            <div className="flex items-center justify-between text-xs text-zinc-400 px-0.5">
              <span>
                Tu apuesta:{' '}
                <strong className="text-zinc-100">
                  {myWager.amount.toLocaleString('es-ES')} 🪙
                </strong>
              </span>
              {stats.estimatedMyPayout !== null && (
                <span>
                  Premio est.:{' '}
                  <strong className="text-lime-400">
                    ~{stats.estimatedMyPayout.toLocaleString('es-ES')} 🪙
                  </strong>
                </span>
              )}
            </div>
          )}

          {/* Lista de amigos con su elección y cantidad */}
          <div className="space-y-1.5 pt-2 border-t border-zinc-800/70">
            <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">
              Qué han elegido tus amigos ({wagers.length})
            </p>
            <div className="space-y-1.5 max-h-48 overflow-y-auto pr-0.5">
              {wagers.map((w) => {
                const isMe = w.user_id === currentUserId
                return (
                  <div
                    key={w.id}
                    className={`flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-xs border ${
                      isMe
                        ? 'bg-zinc-800/80 border-zinc-700'
                        : 'bg-zinc-950/60 border-zinc-800/70'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-6 h-6 rounded-full bg-zinc-800 border border-zinc-700 flex items-center justify-center text-[10px] font-bold text-zinc-200 shrink-0">
                        {w.nickname[0]?.toUpperCase() ?? 'C'}
                      </span>
                      <span className="font-semibold text-zinc-100 truncate">
                        {w.nickname}
                        {isMe && (
                          <span className="ml-1 text-[10px] font-bold text-lime-400">
                            (Tú)
                          </span>
                        )}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-md max-w-[115px] truncate ${
                          w.chosen_option === 'A'
                            ? 'bg-lime-400/15 text-lime-300'
                            : 'bg-rose-500/15 text-rose-300'
                        }`}
                        title={getOptionLabel(bet, w.chosen_option)}
                      >
                        {w.chosen_option} · {getOptionLabel(bet, w.chosen_option)}
                      </span>
                      <span className="font-extrabold tabular-nums text-zinc-100">
                        {w.amount.toLocaleString('es-ES')} 🪙
                      </span>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      )}

      {/* Botón Resolver apuesta (visible si el usuario es el creador o la apuesta ya cerró) */}
      {canResolve && (
        <div className="pt-2 border-t border-zinc-800/70">
          <button
            type="button"
            onClick={() => onResolve(bet)}
            className="w-full py-2.5 px-3.5 rounded-xl bg-amber-400/15 hover:bg-amber-400/20 active:scale-[0.99] border border-amber-400/35 text-xs font-extrabold text-amber-200 flex items-center justify-center gap-2 transition-all"
          >
            <Gavel className="w-3.5 h-3.5 text-amber-400" />
            <span>Resolver apuesta</span>
          </button>
        </div>
      )}
    </article>
  )
}
````

## File: src/components/BetsFeed.tsx
````typescript
import { useMemo, useState } from 'react'
import {
  AlertCircle,
  Flame,
  Loader2,
  Plus,
  RefreshCw,
  Trophy,
} from 'lucide-react'
import { type EnrichedBet, useNow } from '../hooks/useGroupBets'
import { getOptionLabel } from '../lib/betUtils'
import type { Bet, BetOption, ReactionEmoji, Wager } from '../types/database'
import { BetCard } from './BetCard'
import { EmpirrarModal } from './EmpirrarModal'
import { ProofImageModal } from './ProofImageModal'
import { PushPromptBanner } from './PushPromptBanner'
import { ResolveBetModal } from './ResolveBetModal'

type FeedSubTab = 'activas' | 'resueltas'

interface BetsFeedProps {
  bets: EnrichedBet[]
  groupName: string
  loading: boolean
  refreshing: boolean
  error: string | null
  userId: string
  userBalance: number
  onRefetch: () => Promise<void>
  onPlaceWager: (
    betId: string,
    option: BetOption,
    amount: number
  ) => Promise<Wager>
  onResolveBet: (
    betId: string,
    winnerOption: BetOption,
    proofFile?: File | null
  ) => Promise<Bet>
  onToggleReaction: (betId: string, emoji: ReactionEmoji) => Promise<void>
  onBalanceChanged: () => Promise<void>
  onGoToCreate?: () => void
}

export function BetsFeed({
  bets,
  groupName,
  loading,
  refreshing,
  error,
  userId,
  userBalance,
  onRefetch,
  onPlaceWager,
  onResolveBet,
  onToggleReaction,
  onBalanceChanged,
  onGoToCreate,
}: BetsFeedProps) {
  const nowMs = useNow(1000)

  const [subTab, setSubTab] = useState<FeedSubTab>('activas')
  const [modalState, setModalState] = useState<{
    bet: Bet
    initialOption: BetOption
  } | null>(null)
  const [resolveTargetBet, setResolveTargetBet] = useState<Bet | null>(null)
  const [proofBet, setProofBet] = useState<Bet | null>(null)

  // 1. Apuesta diaria más reciente que esté abierta (status = 'open' y no expirada)
  const featuredDailyBet = useMemo(() => {
    return (
      bets.find(
        (item) =>
          item.bet.is_daily &&
          item.bet.status === 'open' &&
          new Date(item.bet.closes_at).getTime() > nowMs
      ) ?? null
    )
  }, [bets, nowMs])

  // 2. Resto de apuestas separadas en Activas y Resueltas
  const { activeBets, resolvedBets } = useMemo(() => {
    const active = []
    const resolved = []

    for (const item of bets) {
      if (featuredDailyBet && item.bet.id === featuredDailyBet.bet.id) {
        continue
      }
      if (item.bet.status === 'resolved') {
        resolved.push(item)
      } else {
        active.push(item)
      }
    }

    return { activeBets: active, resolvedBets: resolved }
  }, [bets, featuredDailyBet])

  const handleOpenEmpirrar = (bet: Bet, initialOption: BetOption = 'A') => {
    setModalState({ bet, initialOption })
  }

  const handleConfirmWager = async (
    betId: string,
    option: BetOption,
    amount: number
  ) => {
    await onPlaceWager(betId, option, amount)
    await onBalanceChanged()
  }

  const handleConfirmResolve = async (
    betId: string,
    winnerOption: BetOption,
    proofFile: File | null
  ) => {
    await onResolveBet(betId, winnerOption, proofFile)
    await onBalanceChanged()
  }

  if (loading) {
    return (
      <section className="space-y-4">
        <div className="flex flex-col items-center justify-center py-16 gap-3 text-zinc-400">
          <Loader2 className="w-6 h-6 text-lime-400 animate-spin" />
          <p className="text-xs font-medium">Cargando apuestas del grupo...</p>
        </div>
      </section>
    )
  }

  if (error) {
    return (
      <section className="rounded-2xl bg-rose-500/10 border border-rose-500/25 p-4 space-y-3">
        <div className="flex items-start gap-2.5 text-rose-300">
          <AlertCircle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="text-sm font-bold">Error al cargar las apuestas</p>
            <p className="text-xs text-rose-300/80">{error}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void onRefetch()}
          className="inline-flex items-center gap-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 px-3.5 py-2 text-xs font-bold text-zinc-100 transition-colors"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Reintentar</span>
        </button>
      </section>
    )
  }

  const displayedBets = subTab === 'activas' ? activeBets : resolvedBets

  return (
    <section className="space-y-4">
      {/* Banner discreto para activar avisos Web Push */}
      <PushPromptBanner userId={userId} />

      {/* 1. Apuesta Diaria destacada arriba de todo */}
      {featuredDailyBet && (
        <BetCard
          item={featuredDailyBet}
          groupName={groupName}
          currentUserId={userId}
          nowMs={nowMs}
          isFeaturedDaily
          onEmpirrar={handleOpenEmpirrar}
          onResolve={setResolveTargetBet}
          onViewProof={setProofBet}
          onToggleReaction={(betId, emoji) => {
            void onToggleReaction(betId, emoji)
          }}
        />
      )}

      {/* 2. Sub-pestañas Activas / Resueltas + botón recargar */}
      <div className="flex items-center justify-between gap-2">
        <div
          role="tablist"
          aria-label="Filtrar apuestas"
          className="inline-flex items-center rounded-xl bg-zinc-900 border border-zinc-800/90 p-1 gap-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'activas'}
            onClick={() => setSubTab('activas')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${
              subTab === 'activas'
                ? 'bg-lime-400 text-zinc-950 shadow-sm'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <span>Activas</span>
            <span
              className={`text-[10px] font-black px-1.5 py-0.2 rounded-full ${
                subTab === 'activas'
                  ? 'bg-zinc-950/15 text-zinc-950'
                  : 'bg-zinc-800 text-zinc-400'
              }`}
            >
              {activeBets.length}
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'resueltas'}
            onClick={() => setSubTab('resueltas')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${
              subTab === 'resueltas'
                ? 'bg-lime-400 text-zinc-950 shadow-sm'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <span>Resueltas</span>
            <span
              className={`text-[10px] font-black px-1.5 py-0.2 rounded-full ${
                subTab === 'resueltas'
                  ? 'bg-zinc-950/15 text-zinc-950'
                  : 'bg-zinc-800 text-zinc-400'
              }`}
            >
              {resolvedBets.length}
            </span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => void onRefetch()}
          disabled={refreshing}
          aria-label="Actualizar apuestas"
          title="Actualizar apuestas"
          className="w-8 h-8 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-400 hover:text-zinc-200 flex items-center justify-center transition-colors disabled:opacity-50"
        >
          <RefreshCw
            className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin text-lime-400' : ''}`}
          />
        </button>
      </div>

      {/* Lista de tarjetas o estado vacío */}
      {displayedBets.length === 0 ? (
        <div className="rounded-2xl bg-zinc-900/60 border border-zinc-800/70 px-5 py-10 text-center space-y-3">
          <div className="w-11 h-11 rounded-2xl bg-zinc-800/90 border border-zinc-700/80 flex items-center justify-center mx-auto text-zinc-400">
            {subTab === 'activas' ? (
              <Flame className="w-5 h-5 text-lime-400" />
            ) : (
              <Trophy className="w-5 h-5 text-amber-400" />
            )}
          </div>
          <div className="space-y-1">
            <p className="text-sm font-bold text-zinc-200">
              {subTab === 'activas'
                ? featuredDailyBet
                  ? 'No hay más apuestas activas'
                  : 'No hay apuestas activas todavía'
                : 'Aún no hay apuestas resueltas'}
            </p>
            <p className="text-xs text-zinc-500 max-w-xs mx-auto">
              {subTab === 'activas'
                ? 'Lanza un reto rápido al grupo para que tus colegas se empirren.'
                : 'Cuando se resuelvan las apuestas del grupo aparecerán aquí con el ganador y la foto de prueba.'}
            </p>
          </div>

          {subTab === 'activas' && onGoToCreate && (
            <button
              type="button"
              onClick={onGoToCreate}
              className="inline-flex items-center gap-1.5 rounded-xl bg-lime-400 hover:bg-lime-300 text-zinc-950 font-black text-xs px-4 py-2.5 transition-colors"
            >
              <Plus className="w-4 h-4 stroke-[2.5]" />
              <span>Crear apuesta</span>
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {displayedBets.map((item) => (
            <BetCard
              key={item.bet.id}
              item={item}
              groupName={groupName}
              currentUserId={userId}
              nowMs={nowMs}
              onEmpirrar={handleOpenEmpirrar}
              onResolve={setResolveTargetBet}
              onViewProof={setProofBet}
              onToggleReaction={(betId, emoji) => {
                void onToggleReaction(betId, emoji)
              }}
            />
          ))}
        </div>
      )}

      {/* Modal / Bottom-sheet Empirrar */}
      {modalState && (
        <EmpirrarModal
          bet={modalState.bet}
          initialOption={modalState.initialOption}
          balance={userBalance}
          onClose={() => setModalState(null)}
          onConfirm={handleConfirmWager}
        />
      )}

      {/* Modal Resolver Apuesta */}
      {resolveTargetBet && (
        <ResolveBetModal
          bet={resolveTargetBet}
          onClose={() => setResolveTargetBet(null)}
          onConfirm={handleConfirmResolve}
        />
      )}

      {/* Lightbox Foto de Prueba */}
      {proofBet && proofBet.proof_image_url && (
        <ProofImageModal
          title={proofBet.title}
          winnerLabel={
            proofBet.winner_option
              ? getOptionLabel(proofBet, proofBet.winner_option)
              : 'Ganador'
          }
          imageUrl={proofBet.proof_image_url}
          onClose={() => setProofBet(null)}
        />
      )}
    </section>
  )
}
````

## File: src/hooks/useGroupBets.ts
````typescript
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { compressProofImage } from '../lib/imageUtils'
import { isSupabaseConfigured, supabase } from '../lib/supabase'
import type {
  Bet,
  BetOption,
  BetReaction,
  GroupMember,
  ReactionEmoji,
  Wager,
} from '../types/database'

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
  reactions: BetReaction[]
}

interface SendPushPayload {
  group_id: string
  exclude_user_id: string | null
  title: string
  body: string
  url: string
}

function notifyGroupPush(payload: SendPushPayload): void {
  if (!isSupabaseConfigured) return

  void supabase.functions
    .invoke('send-push', { body: payload })
    .then(({ error }) => {
      if (error) {
        console.warn('No se pudo enviar la notificación push:', error.message)
      }
    })
    .catch((err: unknown) => {
      console.warn('Error al invocar send-push:', err)
    })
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
  const resolvedBetIds = rawBets
    .filter((b) => b.status === 'resolved')
    .map((b) => b.id)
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
      resolvedBetIds.length > 0
        ? supabase
            .from('bet_reactions')
            .select('*')
            .in('bet_id', resolvedBetIds)
            .order('created_at', { ascending: true })
        : Promise.resolve({ data: [] as BetReaction[], error: null }),
    ])

    if (wagersResult.error) {
      throw new Error(wagersResult.error.message)
    }

    for (const w of (wagersResult.data ?? []) as Wager[]) {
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
      reactions: reactionsByBetId.get(bet.id) ?? [],
    }
  })
}

let realtimeChannelSeq = 0

export function useGroupBets(groupId: string | null, userId: string | null) {
  const [bets, setBets] = useState<EnrichedBet[]>([])
  const [loadedKey, setLoadedKey] = useState<string | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const betsRef = useRef<EnrichedBet[]>(bets)
  useEffect(() => {
    betsRef.current = bets
  }, [bets])
  const pendingReactionKeysRef = useRef<Set<string>>(new Set())

  const currentKey = groupId && userId ? `${groupId}:${userId}` : null
  const loading = Boolean(currentKey && loadedKey !== currentKey)

  useEffect(() => {
    if (!groupId || !userId || !currentKey) return

    let cancelled = false
    let latestRequestId = 0
    let refreshTimer: number | null = null

    const fetchBets = (silent: boolean) => {
      const requestId = ++latestRequestId

      queryGroupBets(groupId, userId)
        .then((data) => {
          if (cancelled || requestId !== latestRequestId) return
          setBets(data)
          setError(null)
          setLoadedKey(currentKey)
        })
        .catch((err: unknown) => {
          if (cancelled || requestId !== latestRequestId) return
          if (!silent) {
            setError(
              err instanceof Error
                ? err.message
                : 'No se pudieron cargar las apuestas'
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
      }, 150)
    }

    fetchBets(false)

    const channel = supabase
      .channel(`group-bets:${groupId}:${++realtimeChannelSeq}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'bets',
          filter: `group_id=eq.${groupId}`,
        },
        scheduleRealtimeRefresh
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
      .subscribe()

    return () => {
      cancelled = true
      if (refreshTimer !== null) {
        window.clearTimeout(refreshTimer)
      }
      void supabase.removeChannel(channel)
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

      const createdBet = data as Bet

      notifyGroupPush({
        group_id: createdBet.group_id,
        exclude_user_id: userId ?? createdBet.creator_id,
        title: createdBet.is_daily
          ? '🔥 ¡Nueva Apuesta del Día!'
          : '🎲 ¡Nueva apuesta en tu grupo!',
        body: `${createdBet.title} (${createdBet.option_a} vs ${createdBet.option_b})`,
        url: '/',
      })

      await refetch()
      return createdBet
    },
    [groupId, userId, refetch]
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

      const resolvedBet = data as Bet
      const winningLabel =
        winnerOption === 'A' ? resolvedBet.option_a : resolvedBet.option_b

      notifyGroupPush({
        group_id: resolvedBet.group_id,
        exclude_user_id: userId,
        title: '⚖️ ¡Apuesta resuelta!',
        body: `${resolvedBet.title} — Ganó: ${winningLabel}`,
        url: '/',
      })

      await refetch()
      return resolvedBet
    },
    [groupId, userId, refetch]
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
    [userId]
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
````

## File: src/types/database.ts
````typescript
export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type BetStatus = 'open' | 'closed' | 'resolved'
export type BetOption = 'A' | 'B'
export type ReactionEmoji = '🔥' | '😂' | '💀' | '🤡'

export const REACTION_EMOJIS: readonly ReactionEmoji[] = [
  '🔥',
  '😂',
  '💀',
  '🤡',
] as const

export type Database = {
  public: {
    Tables: {
      groups: {
        Row: {
          id: string
          name: string
          invite_code: string
          created_by: string
          current_week_start: string
          weekly_stake: string
          created_at: string
        }
        Insert: {
          id?: string
          name: string
          invite_code?: string
          created_by: string
          current_week_start?: string
          weekly_stake?: string
          created_at?: string
        }
        Update: {
          id?: string
          name?: string
          invite_code?: string
          created_by?: string
          current_week_start?: string
          weekly_stake?: string
          created_at?: string
        }
        Relationships: []
      }
      group_members: {
        Row: {
          id: string
          group_id: string
          user_id: string
          nickname: string
          balance: number
          last_rescue_at: string | null
        }
        Insert: {
          id?: string
          group_id: string
          user_id: string
          nickname: string
          balance?: number
          last_rescue_at?: string | null
        }
        Update: {
          id?: string
          group_id?: string
          user_id?: string
          nickname?: string
          balance?: number
          last_rescue_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'group_members_group_id_fkey'
            columns: ['group_id']
            isOneToOne: false
            referencedRelation: 'groups'
            referencedColumns: ['id']
          },
        ]
      }
      bets: {
        Row: {
          id: string
          group_id: string
          creator_id: string
          title: string
          option_a: string
          option_b: string
          is_daily: boolean
          bonus_pot: number
          closes_at: string
          status: BetStatus
          winner_option: BetOption | null
          proof_image_url: string | null
          created_at: string
        }
        Insert: {
          id?: string
          group_id: string
          creator_id: string
          title: string
          option_a: string
          option_b: string
          is_daily?: boolean
          bonus_pot?: number
          closes_at: string
          status?: BetStatus
          winner_option?: BetOption | null
          proof_image_url?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          group_id?: string
          creator_id?: string
          title?: string
          option_a?: string
          option_b?: string
          is_daily?: boolean
          bonus_pot?: number
          closes_at?: string
          status?: BetStatus
          winner_option?: BetOption | null
          proof_image_url?: string | null
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'bets_group_id_fkey'
            columns: ['group_id']
            isOneToOne: false
            referencedRelation: 'groups'
            referencedColumns: ['id']
          },
        ]
      }
      wagers: {
        Row: {
          id: string
          bet_id: string
          user_id: string
          chosen_option: BetOption
          amount: number
          created_at: string
        }
        Insert: {
          id?: string
          bet_id: string
          user_id: string
          chosen_option: BetOption
          amount: number
          created_at?: string
        }
        Update: {
          id?: string
          bet_id?: string
          user_id?: string
          chosen_option?: BetOption
          amount?: number
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'wagers_bet_id_fkey'
            columns: ['bet_id']
            isOneToOne: false
            referencedRelation: 'bets'
            referencedColumns: ['id']
          },
        ]
      }
      bet_reactions: {
        Row: {
          id: string
          bet_id: string
          user_id: string
          emoji: ReactionEmoji
          created_at: string
        }
        Insert: {
          id?: string
          bet_id: string
          user_id: string
          emoji: ReactionEmoji
          created_at?: string
        }
        Update: {
          id?: string
          bet_id?: string
          user_id?: string
          emoji?: ReactionEmoji
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'bet_reactions_bet_id_fkey'
            columns: ['bet_id']
            isOneToOne: false
            referencedRelation: 'bets'
            referencedColumns: ['id']
          },
        ]
      }
      weekly_history: {
        Row: {
          id: string
          group_id: string
          week_start: string
          winner_nickname: string
          winner_balance: number
          loser_nickname: string
          loser_balance: number
          created_at: string
        }
        Insert: {
          id?: string
          group_id: string
          week_start: string
          winner_nickname: string
          winner_balance: number
          loser_nickname: string
          loser_balance: number
          created_at?: string
        }
        Update: {
          id?: string
          group_id?: string
          week_start?: string
          winner_nickname?: string
          winner_balance?: number
          loser_nickname?: string
          loser_balance?: number
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'weekly_history_group_id_fkey'
            columns: ['group_id']
            isOneToOne: false
            referencedRelation: 'groups'
            referencedColumns: ['id']
          },
        ]
      }
      push_subscriptions: {
        Row: {
          id: string
          user_id: string
          endpoint: string
          p256dh: string
          auth: string
          created_at: string
        }
        Insert: {
          id?: string
          user_id: string
          endpoint: string
          p256dh: string
          auth: string
          created_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          endpoint?: string
          p256dh?: string
          auth?: string
          created_at?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      is_group_member: {
        Args: {
          p_group_id: string
        }
        Returns: boolean
      }
      user_has_wager_on_bet: {
        Args: {
          p_bet_id: string
        }
        Returns: boolean
      }
      create_bet: {
        Args: {
          p_group_id: string
          p_title: string
          p_option_a: string
          p_option_b: string
          p_closes_at: string
          p_is_daily?: boolean
        }
        Returns: Database['public']['Tables']['bets']['Row']
      }
      place_wager: {
        Args: {
          p_bet_id: string
          p_option: BetOption
          p_amount: number
        }
        Returns: Database['public']['Tables']['wagers']['Row']
      }
      resolve_bet: {
        Args: {
          p_bet_id: string
          p_winner_option: BetOption
          p_proof_url?: string | null
        }
        Returns: Database['public']['Tables']['bets']['Row']
      }
      claim_daily_rescue: {
        Args: {
          p_group_id: string
        }
        Returns: Database['public']['Tables']['group_members']['Row']
      }
      check_and_reset_week: {
        Args: {
          p_group_id: string
        }
        Returns: boolean
      }
      create_group_with_member: {
        Args: {
          p_name: string
          p_nickname: string
        }
        Returns: Database['public']['Tables']['groups']['Row']
      }
      join_group_by_code: {
        Args: {
          p_invite_code: string
          p_nickname: string
        }
        Returns: Database['public']['Tables']['groups']['Row']
      }
      update_group_stake: {
        Args: {
          p_group_id: string
          p_stake: string
        }
        Returns: Database['public']['Tables']['groups']['Row']
      }
      get_group_bet_participant_counts: {
        Args: {
          p_group_id: string
        }
        Returns: {
          bet_id: string
          participant_count: number
        }[]
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

export type Tables<T extends keyof Database['public']['Tables']> =
  Database['public']['Tables'][T]['Row']
export type TablesInsert<T extends keyof Database['public']['Tables']> =
  Database['public']['Tables'][T]['Insert']
export type TablesUpdate<T extends keyof Database['public']['Tables']> =
  Database['public']['Tables'][T]['Update']

export type Group = Tables<'groups'>
export type GroupMember = Tables<'group_members'>
export type Bet = Tables<'bets'>
export type Wager = Tables<'wagers'>
export type BetReaction = Tables<'bet_reactions'>
export type WeeklyHistory = Tables<'weekly_history'>
export type PushSubscriptionRow = Tables<'push_subscriptions'>
````

## File: src/App.tsx
````typescript
import { useCallback, useState } from 'react'
import { Flame, Plus, Trophy, Loader2 } from 'lucide-react'
import { usePirraSession } from './hooks/usePirraSession'
import { useGroupBets } from './hooks/useGroupBets'
import { useGroupRanking } from './hooks/useGroupRanking'
import { AuthScreen } from './components/AuthScreen'
import { GroupOnboarding } from './components/GroupOnboarding'
import { Header } from './components/Header'
import { BetsFeed } from './components/BetsFeed'
import { CreateBetForm } from './components/CreateBetForm'
import { RankingTab } from './components/RankingTab'

type Tab = 'apuestas' | 'crear' | 'ranking'

export function App() {
  const {
    user,
    authLoading,
    groupsLoading,
    memberships,
    activeMembership,
    pendingJoinCode,
    selectGroup,
    createGroup,
    joinGroup,
    dismissPendingJoin,
    signOut,
    refreshMemberships,
  } = usePirraSession()

  const [activeTab, setActiveTab] = useState<Tab>('apuestas')
  const [showGroupModal, setShowGroupModal] = useState(false)

  const {
    bets,
    activeFreeBetsCount,
    loading: betsLoading,
    refreshing: betsRefreshing,
    error: betsError,
    refetch: refetchBets,
    placeWager,
    createBet,
    resolveBet,
    toggleReaction,
  } = useGroupBets(activeMembership?.group.id ?? null, user?.id ?? null)

  const {
    members: rankingMembers,
    history: weeklyHistory,
    loading: rankingLoading,
    refreshing: rankingRefreshing,
    error: rankingError,
    refetch: refetchRanking,
    updateGroupStake,
    claimDailyRescue,
  } = useGroupRanking(activeMembership?.group.id ?? null)

  const handleBalanceChanged = useCallback(async () => {
    await Promise.all([refreshMemberships(), refetchRanking()])
  }, [refreshMemberships, refetchRanking])

  if (authLoading || (user && groupsLoading && memberships.length === 0)) {
    return (
      <div className="min-h-dvh bg-zinc-950 text-zinc-100 flex flex-col items-center justify-center gap-3">
        <div className="w-12 h-12 rounded-2xl bg-lime-400 text-zinc-950 font-black text-2xl flex items-center justify-center shadow-[0_0_24px_rgba(163,230,53,0.35)]">
          P
        </div>
        <Loader2 className="w-5 h-5 text-lime-400 animate-spin" />
      </div>
    )
  }

  if (!user) {
    return <AuthScreen pendingJoinCode={pendingJoinCode} />
  }

  if (!activeMembership) {
    return (
      <GroupOnboarding
        initialInviteCode={pendingJoinCode}
        userEmail={user.email}
        onCreateGroup={createGroup}
        onJoinGroup={joinGroup}
        onSignOut={signOut}
      />
    )
  }

  return (
    <div className="min-h-dvh bg-zinc-950 text-zinc-100">
      <div className="max-w-md mx-auto min-h-dvh flex flex-col relative border-x border-zinc-900/80 bg-zinc-950">
        {/* Cabecera */}
        <Header
          activeMembership={activeMembership}
          memberships={memberships}
          onSelectGroup={selectGroup}
          onOpenGroupModal={() => setShowGroupModal(true)}
          onSignOut={signOut}
        />

        {/* Contenido principal */}
        <main className="flex-1 px-4 pt-4 pb-28 space-y-4">
          {activeTab === 'apuestas' && (
            <BetsFeed
              bets={bets}
              groupName={activeMembership.group.name}
              loading={betsLoading}
              refreshing={betsRefreshing}
              error={betsError}
              userId={user.id}
              userBalance={activeMembership.member.balance}
              onRefetch={refetchBets}
              onPlaceWager={placeWager}
              onResolveBet={resolveBet}
              onToggleReaction={toggleReaction}
              onBalanceChanged={handleBalanceChanged}
              onGoToCreate={() => setActiveTab('crear')}
            />
          )}

          {activeTab === 'crear' && (
            <CreateBetForm
              activeFreeBetsCount={activeFreeBetsCount}
              onCreateBet={createBet}
              onSuccessRedirect={() => setActiveTab('apuestas')}
            />
          )}

          {activeTab === 'ranking' && (
            <RankingTab
              group={activeMembership.group}
              currentMember={activeMembership.member}
              members={rankingMembers}
              history={weeklyHistory}
              loading={rankingLoading}
              refreshing={rankingRefreshing}
              error={rankingError}
              onRefetch={refetchRanking}
              onUpdateStake={updateGroupStake}
              onClaimRescue={claimDailyRescue}
              onMembershipChanged={refreshMemberships}
            />
          )}
        </main>

        {/* Barra de navegación inferior fija */}
        <nav
          aria-label="Navegación principal"
          className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-md z-30 bg-zinc-950/90 backdrop-blur-xl border-t border-zinc-800/80 px-6 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
        >
          <div className="grid grid-cols-3 items-center">
            <button
              type="button"
              onClick={() => setActiveTab('apuestas')}
              className={`flex flex-col items-center gap-1 py-1 text-xs font-semibold transition-colors ${
                activeTab === 'apuestas'
                  ? 'text-lime-400'
                  : 'text-zinc-500 hover:text-zinc-300'
              }`}
            >
              <Flame className="w-5 h-5" />
              <span>Apuestas</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('crear')}
              className="flex flex-col items-center gap-1 py-0.5 text-xs font-semibold"
            >
              <span
                className={`w-11 h-11 rounded-2xl flex items-center justify-center transition-all ${
                  activeTab === 'crear'
                    ? 'bg-lime-400 text-zinc-950 shadow-[0_0_20px_rgba(163,230,53,0.45)]'
                    : 'bg-zinc-900 text-zinc-100 border border-zinc-700 hover:border-lime-400/50'
                }`}
              >
                <Plus className="w-5 h-5 stroke-[2.5]" />
              </span>
              <span
                className={
                  activeTab === 'crear' ? 'text-lime-400' : 'text-zinc-500'
                }
              >
                Crear
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab('ranking')
                void refetchRanking()
              }}
              className={`flex flex-col items-center gap-1 py-1 text-xs font-semibold transition-colors ${
                activeTab === 'ranking'
                  ? 'text-lime-400'
                  : 'text-zinc-500 hover:text-zinc-300'
              }`}
            >
              <Trophy className="w-5 h-5" />
              <span>Ranking</span>
            </button>
          </div>
        </nav>
      </div>

      {(showGroupModal || pendingJoinCode) && (
        <GroupOnboarding
          isModal
          initialInviteCode={pendingJoinCode}
          onCreateGroup={createGroup}
          onJoinGroup={joinGroup}
          onClose={() => {
            setShowGroupModal(false)
            dismissPendingJoin()
          }}
        />
      )}
    </div>
  )
}

export default App
````
