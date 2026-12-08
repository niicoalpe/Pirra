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

export function isAndroidDevice(): boolean {
  if (typeof navigator === 'undefined') {
    return false
  }

  return /android/i.test(navigator.userAgent || '')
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

export type PushEventType =
  | 'bet_created'
  | 'wager_placed'
  | 'all_voted'
  | 'bet_resolved'
  | 'stake_updated'

export interface SendPushPayload {
  group_id: string
  title: string
  body: string
  url: string
  bet_id?: string
  sender_member_id?: string
  event_type?: PushEventType
}

export function notifyGroupPush(payload: SendPushPayload): void {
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
