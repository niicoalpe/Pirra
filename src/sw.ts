/// <reference lib="webworker" />

import { clientsClaim } from 'workbox-core'
import { cleanupOutdatedCaches, precacheAndRoute } from 'workbox-precaching'

declare let self: ServiceWorkerGlobalScope

clientsClaim()
cleanupOutdatedCaches()
precacheAndRoute(self.__WB_MANIFEST)

self.addEventListener('message', (event: ExtendableMessageEvent) => {
  const data: unknown = event.data
  const isSkipWaiting =
    data === 'SKIP_WAITING' ||
    (typeof data === 'object' &&
      data !== null &&
      'type' in data &&
      (data as { type?: unknown }).type === 'SKIP_WAITING')

  if (isSkipWaiting) {
    void self.skipWaiting()
  }
})

interface PushPayload {
  title?: string
  body?: string
  url?: string
}

function sanitizeRelativePushUrl(rawUrl: unknown): string {
  if (typeof rawUrl !== 'string') return '/'
  const trimmed = rawUrl.trim()
  if (
    !trimmed ||
    trimmed.length > 200 ||
    !trimmed.startsWith('/') ||
    trimmed.startsWith('//') ||
    /[\s"'<>\\]/.test(trimmed)
  ) {
    return '/'
  }
  return trimmed
}

function resolveSameOriginTargetUrl(rawUrl: unknown, origin: string): string {
  const safePath = sanitizeRelativePushUrl(rawUrl)
  try {
    const parsed = new URL(safePath, origin)
    return parsed.origin === origin ? parsed.href : `${origin}/`
  } catch {
    return `${origin}/`
  }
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
  const targetUrl = sanitizeRelativePushUrl(payload.url)

  const options: NotificationOptions & {
    renotify?: boolean
    vibrate?: number[]
  } = {
    body,
    icon: '/pwa-192x192.png',
    badge: '/notification-badge.png',
    tag: 'pirra-push',
    renotify: true,
    vibrate: [200, 100, 200],
    data: { url: targetUrl },
  }

  event.waitUntil(self.registration.showNotification(title, options))
})

self.addEventListener('notificationclick', (event: NotificationEvent) => {
  event.notification.close()

  const targetUrl = resolveSameOriginTargetUrl(
    event.notification.data?.url,
    self.location.origin
  )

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
