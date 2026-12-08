import { useCallback, useEffect, useRef, useState } from 'react'
import { registerSW } from 'virtual:pwa-register'

const MIN_UPDATE_CHECK_INTERVAL_MS = 15_000

export function usePwaUpdate() {
  const [updateAvailable, setUpdateAvailable] = useState(false)
  const [updating, setUpdating] = useState(false)

  const registrationRef = useRef<ServiceWorkerRegistration | null>(null)
  const updateSwRef = useRef<((reloadPage?: boolean) => Promise<void>) | null>(
    null
  )
  const userRequestedReloadRef = useRef(false)
  const hasReloadedRef = useRef(false)
  const lastCheckAtRef = useRef(0)
  const fallbackTimerRef = useRef<number | null>(null)

  const reloadOnce = useCallback(() => {
    if (hasReloadedRef.current) return
    hasReloadedRef.current = true
    if (fallbackTimerRef.current !== null) {
      window.clearTimeout(fallbackTimerRef.current)
      fallbackTimerRef.current = null
    }
    window.location.reload()
  }, [])

  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
      return
    }

    let disposed = false

    const syncWaitingState = (reg: ServiceWorkerRegistration | null) => {
      if (disposed || !reg) return
      if (reg.waiting && navigator.serviceWorker.controller) {
        setUpdateAvailable(true)
      }
    }

    const checkForUpdate = (force = false) => {
      const reg = registrationRef.current
      if (!reg) return
      syncWaitingState(reg)

      const now = Date.now()
      if (!force && now - lastCheckAtRef.current < MIN_UPDATE_CHECK_INTERVAL_MS) {
        return
      }
      lastCheckAtRef.current = now
      void reg
        .update()
        .then(() => {
          syncWaitingState(registrationRef.current)
        })
        .catch(() => undefined)
    }

    const handleControllerChange = () => {
      if (userRequestedReloadRef.current) {
        reloadOnce()
      }
    }

    navigator.serviceWorker.addEventListener(
      'controllerchange',
      handleControllerChange
    )

    let cleanupUpdateFound: (() => void) | null = null

    const updateSW = registerSW({
      immediate: true,
      onNeedRefresh() {
        if (!disposed) {
          setUpdateAvailable(true)
        }
      },
      onNeedReload() {
        // Solo recargamos cuando el usuario ha pulsado explícitamente "Actualizar"
        if (userRequestedReloadRef.current) {
          reloadOnce()
        }
      },
      onRegisteredSW(_swUrl, registration) {
        if (disposed || !registration) return
        registrationRef.current = registration
        syncWaitingState(registration)

        const handleUpdateFound = () => {
          const installingWorker = registration.installing
          if (!installingWorker) return

          const handleStateChange = () => {
            if (
              installingWorker.state === 'installed' &&
              navigator.serviceWorker.controller &&
              !disposed
            ) {
              setUpdateAvailable(true)
            }
          }

          installingWorker.addEventListener('statechange', handleStateChange)
        }

        registration.addEventListener('updatefound', handleUpdateFound)
        cleanupUpdateFound = () => {
          registration.removeEventListener('updatefound', handleUpdateFound)
        }

        // Comprobar actualizaciones al abrir la app
        checkForUpdate(true)
      },
    })

    updateSwRef.current = updateSW

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        checkForUpdate(false)
      }
    }

    document.addEventListener('visibilitychange', handleVisibilityChange)

    return () => {
      disposed = true
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      navigator.serviceWorker.removeEventListener(
        'controllerchange',
        handleControllerChange
      )
      cleanupUpdateFound?.()
      if (fallbackTimerRef.current !== null) {
        window.clearTimeout(fallbackTimerRef.current)
        fallbackTimerRef.current = null
      }
    }
  }, [reloadOnce])

  const applyUpdate = useCallback(async () => {
    if (updating) return
    setUpdating(true)
    userRequestedReloadRef.current = true

    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
      reloadOnce()
      return
    }

    // Fallback de seguridad por si el nuevo SW ya había tomado control justo antes del clic
    fallbackTimerRef.current = window.setTimeout(() => {
      reloadOnce()
    }, 2000)

    try {
      const reg =
        registrationRef.current ??
        (await navigator.serviceWorker.getRegistration()) ??
        null

      if (reg?.waiting) {
        reg.waiting.postMessage({ type: 'SKIP_WAITING' })
      }

      if (updateSwRef.current) {
        await updateSwRef.current(true)
      } else if (!reg?.waiting) {
        reloadOnce()
      }
    } catch {
      reloadOnce()
    }
  }, [reloadOnce, updating])

  return {
    updateAvailable,
    updating,
    applyUpdate,
  }
}
