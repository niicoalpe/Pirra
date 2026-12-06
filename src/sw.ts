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
