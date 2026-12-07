import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'

interface NavigatorUAData {
  getHighEntropyValues?: (
    hints: string[]
  ) => Promise<{ model?: string }>
}

function measureSafeAreaInsets(): { top: number; bottom: number } {
  const probe = document.createElement('div')
  probe.style.cssText =
    'position:fixed;top:0;left:0;width:0;height:0;visibility:hidden;pointer-events:none;padding-top:env(safe-area-inset-top, 0px);padding-bottom:env(safe-area-inset-bottom, 0px);'
  const host = document.body ?? document.documentElement
  host.appendChild(probe)
  const computed = window.getComputedStyle(probe)
  const top = Number.parseFloat(computed.paddingTop) || 0
  const bottom = Number.parseFloat(computed.paddingBottom) || 0
  probe.remove()
  return { top, bottom }
}

function syncSamsungSafeAreaFallback(): void {
  const { top, bottom } = measureSafeAreaInsets()
  const root = document.documentElement
  if (top === 0 || bottom === 0) {
    root.style.setProperty('--safe-top-fallback', top === 0 ? '28px' : '0px')
    root.style.setProperty(
      '--safe-bottom-fallback',
      bottom === 0 ? '48px' : '0px'
    )
  } else {
    root.style.setProperty('--safe-top-fallback', '0px')
    root.style.setProperty('--safe-bottom-fallback', '0px')
  }
}

function initSamsungSafeAreaFallback(): void {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return
  }

  const isStandalone = window.matchMedia('(display-mode: standalone)').matches
  if (!isStandalone) {
    return
  }

  const ua = navigator.userAgent || ''
  const isIOS =
    /iPad|iPhone|iPod/i.test(ua) ||
    (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1)
  if (isIOS) {
    return
  }

  // No aplicar nunca en Xiaomi, Pixel ni Nothing
  const excludedVendorRegex = /\b(Xiaomi|Redmi|POCO|Pixel|Nothing)\b/i
  if (excludedVendorRegex.test(ua)) {
    return
  }

  const isSamsungUa =
    ua.includes('SamsungBrowser') || /\bSM-[A-Z0-9]/i.test(ua)

  const runChecks = () => {
    syncSamsungSafeAreaFallback()
    window.requestAnimationFrame(() => {
      syncSamsungSafeAreaFallback()
    })
  }

  if (isSamsungUa) {
    runChecks()
    return
  }

  // Soporte para Chrome PWA en Samsung cuando el User-Agent está reducido ("Android 10; K")
  const uaData = (navigator as Navigator & { userAgentData?: NavigatorUAData })
    .userAgentData
  if (uaData?.getHighEntropyValues) {
    void uaData
      .getHighEntropyValues(['model'])
      .then(({ model }) => {
        const trimmedModel = (model ?? '').trim()
        if (
          trimmedModel &&
          !excludedVendorRegex.test(trimmedModel) &&
          /^SM-[A-Z0-9]/i.test(trimmedModel)
        ) {
          runChecks()
        }
      })
      .catch(() => undefined)
  }
}

initSamsungSafeAreaFallback()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
