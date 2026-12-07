import { useEffect, useState } from 'react'
import { Bell, Loader2, X } from 'lucide-react'
import {
  type PushPromptState,
  getPushPromptState,
  isAndroidDevice,
  subscribeUserToPush,
} from '../lib/pushNotifications'
import { errorMessage as toErrorMessage } from '../lib/errors'

const DISMISS_STORAGE_KEY = 'pirra_push_banner_dismissed'

interface PushPromptBannerProps {
  userId: string
}

export function PushPromptBanner({ userId }: PushPromptBannerProps) {
  const [state, setState] = useState<PushPromptState | 'checking'>('checking')
  const [subscribing, setSubscribing] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [showAndroidTip, setShowAndroidTip] = useState(false)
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
      if (isAndroidDevice()) {
        setShowAndroidTip(true)
      }
    } catch (err) {
      const message =
        toErrorMessage(err, 'No se pudieron activar los avisos.')
      setErrorMessage(message)
      if (typeof Notification !== 'undefined' && Notification.permission === 'denied') {
        setState('denied')
      }
    } finally {
      setSubscribing(false)
    }
  }

  if (showAndroidTip) {
    return (
      <div className="rounded-xl bg-zinc-900/80 border border-lime-400/30 px-3 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <p className="text-[11px] leading-snug text-zinc-200">
          ✅ Avisos activados. Si en Android no te saltan en pantalla como WhatsApp, mantén pulsada una notificación de Pirra &gt; Más ajustes &gt; Notificaciones flotantes.
        </p>
        <button
          type="button"
          onClick={() => setShowAndroidTip(false)}
          className="self-end sm:self-center shrink-0 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 font-semibold text-xs px-2.5 py-1 transition-colors"
        >
          Entendido
        </button>
      </div>
    )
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
