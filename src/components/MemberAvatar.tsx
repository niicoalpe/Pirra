import { useState } from 'react'

type AvatarSize = 'xs' | 'sm' | 'md' | 'lg'

interface MemberAvatarProps {
  nickname: string
  avatarUrl?: string | null
  avatarEmoji?: string | null
  size?: AvatarSize
  className?: string
}

const SIZE_CLASSES: Record<
  AvatarSize,
  { container: string; emoji: string; initial: string }
> = {
  xs: {
    container: 'w-5 h-5',
    emoji: 'text-[11px]',
    initial: 'text-[10px]',
  },
  sm: {
    container: 'w-6 h-6',
    emoji: 'text-xs',
    initial: 'text-[10px]',
  },
  md: {
    container: 'w-7 h-7',
    emoji: 'text-sm',
    initial: 'text-xs',
  },
  lg: {
    container: 'w-12 h-12',
    emoji: 'text-2xl',
    initial: 'text-base',
  },
}

export function MemberAvatar({
  nickname,
  avatarUrl,
  avatarEmoji,
  size = 'md',
  className = '',
}: MemberAvatarProps) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null)
  const styles = SIZE_CLASSES[size]
  const cleanUrl = avatarUrl?.trim() || null
  const showImage = Boolean(cleanUrl && failedUrl !== cleanUrl)
  const initial = (nickname.trim()[0] ?? 'P').toUpperCase()

  return (
    <span
      className={`${styles.container} rounded-full overflow-hidden bg-zinc-800 border border-zinc-700 flex items-center justify-center shrink-0 select-none ${className}`}
    >
      {showImage && cleanUrl ? (
        <img
          src={cleanUrl}
          alt={nickname}
          loading="lazy"
          decoding="async"
          onError={() => setFailedUrl(cleanUrl)}
          className="w-full h-full object-cover"
        />
      ) : avatarEmoji ? (
        <span aria-hidden="true" className={`${styles.emoji} leading-none`}>
          {avatarEmoji}
        </span>
      ) : (
        <span className={`${styles.initial} font-bold text-zinc-200 leading-none`}>
          {initial}
        </span>
      )}
    </span>
  )
}
