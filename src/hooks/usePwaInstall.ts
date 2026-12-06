import { useCallback, useEffect, useState } from 'react'

export interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[]
  readonly userChoice: Promise<{
    outcome: 'accepted' | 'dismissed'
    platform: string
  }>
  prompt: () => Promise<void>
}

function detectStandalone(): boolean {
  if (typeof window === 'undefined') return false
  const nav = window.navigator as Navigator & { standalone?: boolean }
  const isIosStandalone = nav.standalone === true
  const isMediaStandalone =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(display-mode: standalone)').matches
  return isIosStandalone || isMediaStandalone
}

function detectIos(): boolean {
  if (typeof window === 'undefined') return false
  const ua = window.navigator.userAgent
  const isIosUa = /iphone|ipad|ipod/i.test(ua)
  const isIpadOs =
    window.navigator.platform === 'MacIntel' &&
    window.navigator.maxTouchPoints > 1
  return isIosUa || isIpadOs
}

export type PwaInstallOutcome =
  | 'accepted'
  | 'dismissed'
  | 'ios-instructions'
  | 'unavailable'

export function usePwaInstall() {
  const [isInstalled, setIsInstalled] = useState<boolean>(() =>
    detectStandalone()
  )
  const [isIos] = useState<boolean>(() => detectIos())
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null)
  const [showIosModal, setShowIosModal] = useState(false)

  useEffect(() => {
    if (typeof window === 'undefined') return

    const handleBeforeInstallPrompt = (event: Event) => {
      event.preventDefault()
      setDeferredPrompt(event as BeforeInstallPromptEvent)
    }

    const handleAppInstalled = () => {
      setIsInstalled(true)
      setDeferredPrompt(null)
      setShowIosModal(false)
    }

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt)
    window.addEventListener('appinstalled', handleAppInstalled)

    let mediaQuery: MediaQueryList | null = null
    const handleDisplayModeChange = (e: MediaQueryListEvent) => {
      if (e.matches) {
        setIsInstalled(true)
        setDeferredPrompt(null)
        setShowIosModal(false)
      }
    }

    if (typeof window.matchMedia === 'function') {
      mediaQuery = window.matchMedia('(display-mode: standalone)')
      if (typeof mediaQuery.addEventListener === 'function') {
        mediaQuery.addEventListener('change', handleDisplayModeChange)
      }
    }

    return () => {
      window.removeEventListener(
        'beforeinstallprompt',
        handleBeforeInstallPrompt
      )
      window.removeEventListener('appinstalled', handleAppInstalled)
      if (mediaQuery && typeof mediaQuery.removeEventListener === 'function') {
        mediaQuery.removeEventListener('change', handleDisplayModeChange)
      }
    }
  }, [])

  const canPromptNative = deferredPrompt !== null
  const canInstall = !isInstalled && (canPromptNative || isIos)

  const openIosModal = useCallback(() => {
    setShowIosModal(true)
  }, [])

  const closeIosModal = useCallback(() => {
    setShowIosModal(false)
  }, [])

  const promptInstall = useCallback(async (): Promise<PwaInstallOutcome> => {
    if (isInstalled) return 'unavailable'

    if (deferredPrompt) {
      await deferredPrompt.prompt()
      const choice = await deferredPrompt.userChoice
      if (choice.outcome === 'accepted') {
        setIsInstalled(true)
      }
      setDeferredPrompt(null)
      return choice.outcome
    }

    if (isIos) {
      setShowIosModal(true)
      return 'ios-instructions'
    }

    return 'unavailable'
  }, [deferredPrompt, isInstalled, isIos])

  return {
    isInstalled,
    isIos,
    canPromptNative,
    canInstall,
    showIosModal,
    openIosModal,
    closeIosModal,
    promptInstall,
  }
}
