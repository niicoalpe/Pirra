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
