import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertCircle,
  Check,
  Dices,
  Loader2,
  Lock,
  Sparkles,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react'
import type { SpinStakeChooserResult } from '../hooks/useGroupRanking'
import { launchConfetti } from '../lib/confetti'
import { useRouletteSpunThisWeek } from '../lib/rouletteStorage'
import type { Group, GroupMember } from '../types/database'
import { MemberAvatar } from './MemberAvatar'
import { errorMessage } from '../lib/errors'

interface WheelColorSpec {
  fill: string
  text: string
}

const WHEEL_PALETTE: readonly WheelColorSpec[] = [
  { fill: '#a3e635', text: '#09090b' }, // lime-400
  { fill: '#38bdf8', text: '#09090b' }, // sky-400
  { fill: '#fbbf24', text: '#09090b' }, // amber-400
  { fill: '#f43f5e', text: '#fafafa' }, // rose-500
  { fill: '#34d399', text: '#09090b' }, // emerald-400
  { fill: '#a855f7', text: '#fafafa' }, // purple-500
  { fill: '#fb923c', text: '#09090b' }, // orange-400
  { fill: '#22d3ee', text: '#09090b' }, // cyan-400
]

const PUNISHMENT_PRESETS: readonly string[] = [
  'El último paga la primera ronda 🍻',
  'El último invita a pizzas el domingo 🍕',
  'El último paga los cafés o churros ☕',
  'El último sube story cantando un temazo 🎤',
  'El último hace de recadero oficial el sábado 🫡',
  'El último invita a hamburguesas 🍔',
]

const RANDOM_EXTRA_IDEAS: readonly string[] = [
  ...PUNISHMENT_PRESETS,
  'El último organiza el próximo plan del grupo 📅',
  'El último lleva el picoteo en la próxima quedada 🥨',
  'El último se pone la foto de perfil que elija el grupo 🤡',
  'El último invita a chupitos (o postre) 🥃',
]

function buildPaletteForCount(count: number): WheelColorSpec[] {
  const result: WheelColorSpec[] = []
  for (let i = 0; i < count; i++) {
    let color = WHEEL_PALETTE[i % WHEEL_PALETTE.length]
    if (
      count > 1 &&
      i === count - 1 &&
      color.fill === result[0]?.fill
    ) {
      color = WHEEL_PALETTE[1]
    }
    result.push(color)
  }
  return result
}

function getUniformRandomFloat(): number {
  if (typeof window !== 'undefined' && window.crypto?.getRandomValues) {
    const arr = new Uint32Array(1)
    window.crypto.getRandomValues(arr)
    return arr[0] / 4294967296
  }
  return Math.random()
}

function polarFromTopClockwise(cx: number, cy: number, r: number, deg: number) {
  const rad = (deg * Math.PI) / 180
  return {
    x: cx + r * Math.sin(rad),
    y: cy - r * Math.cos(rad),
  }
}

function describeSlicePath(
  cx: number,
  cy: number,
  r: number,
  startDeg: number,
  endDeg: number
): string {
  const start = polarFromTopClockwise(cx, cy, r, startDeg)
  const end = polarFromTopClockwise(cx, cy, r, endDeg)
  const largeArc = endDeg - startDeg > 180 ? 1 : 0
  return [
    `M ${cx} ${cy}`,
    `L ${start.x.toFixed(2)} ${start.y.toFixed(2)}`,
    `A ${r} ${r} 0 ${largeArc} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`,
    'Z',
  ].join(' ')
}

function truncateSliceLabel(nickname: string, maxChars: number): string {
  const clean = nickname.trim()
  if (clean.length <= maxChars) return clean
  return `${clean.slice(0, Math.max(2, maxChars - 1))}…`
}

function buildWheelSlices(list: GroupMember[]): GroupMember[] {
  if (list.length === 1) {
    const m = list[0]
    return [m, m, m, m]
  }
  if (list.length === 2) {
    const [a, b] = list
    return [a, b, a, b]
  }
  return list
}

interface PunishmentRouletteModalProps {
  group: Group
  currentMember: GroupMember
  members: GroupMember[]
  membersLoading?: boolean
  initialChooserUserId?: string | null
  initialChooserNickname?: string | null
  stakeLocked?: boolean
  onSpinChooser: (candidate: GroupMember) => Promise<SpinStakeChooserResult>
  onSpinComplete?: () => Promise<void> | void
  onSaveStake: (stake: string) => Promise<void>
  onClose: () => void
}

export function PunishmentRouletteModal({
  group,
  currentMember,
  members,
  membersLoading = false,
  initialChooserUserId,
  initialChooserNickname,
  stakeLocked,
  onSpinChooser,
  onSpinComplete,
  onSaveStake,
  onClose,
}: PunishmentRouletteModalProps) {
  const [spinning, setSpinning] = useState(false)
  const [wheelRotation, setWheelRotation] = useState(0)
  const [liveSliceIndex, setLiveSliceIndex] = useState(0)
  const [pointerDeflected, setPointerDeflected] = useState(false)
  const [rimParity, setRimParity] = useState(false)
  const [soundEnabled, setSoundEnabled] = useState(true)

  const [spinResult, setSpinResult] = useState<SpinStakeChooserResult | null>(
    null
  )
  const [injectedChooserMember, setInjectedChooserMember] =
    useState<GroupMember | null>(null)
  const [hasSpunInSession, setHasSpunInSession] = useState(false)
  const [showConfirmMembers, setShowConfirmMembers] = useState(false)

  const [stakeDraft, setStakeDraft] = useState(group.weekly_stake)
  const [savingStake, setSavingStake] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const isTrip = group.mode === 'trip'

  const {
    hasSpunThisWeek: storedHasSpunThisWeek,
    markSpunThisWeek,
  } = useRouletteSpunThisWeek(
    group.id,
    group.current_week_start,
    currentMember.user_id,
    group.mode
  )
  const hasSpunThisWeek = hasSpunInSession || storedHasSpunThisWeek

  useEffect(() => {
    if (hasSpunInSession) {
      markSpunThisWeek()
    }
  }, [hasSpunInSession, markSpunThisWeek])

  const effectiveMembers = useMemo(() => {
    const base = members.length > 0 ? members : [currentMember]
    if (
      injectedChooserMember &&
      !base.some((m) => m.user_id === injectedChooserMember.user_id)
    ) {
      return [...base, injectedChooserMember]
    }
    return base
  }, [members, currentMember, injectedChooserMember])

  // Con 1 o 2 miembros repetimos segmentos de forma equitativa para que
  // la ruleta tenga siempre >= 3 gajos, ticks frecuentes y probabilidades idénticas.
  const wheelSlices = useMemo(
    () => buildWheelSlices(effectiveMembers),
    [effectiveMembers]
  )

  const sliceColors = useMemo(
    () => buildPaletteForCount(wheelSlices.length),
    [wheelSlices.length]
  )

  const isMountedRef = useRef(true)
  const rafRef = useRef<number | null>(null)
  const pointerTimerRef = useRef<number | null>(null)
  const audioCtxRef = useRef<AudioContext | null>(null)
  const rotationRef = useRef(0)
  const soundEnabledRef = useRef(soundEnabled)

  useEffect(() => {
    soundEnabledRef.current = soundEnabled
  }, [soundEnabled])

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !spinning && !savingStake) {
        if (showConfirmMembers) {
          setShowConfirmMembers(false)
          return
        }
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose, spinning, savingStake, showConfirmMembers])

  useEffect(() => {
    isMountedRef.current = true
    return () => {
      isMountedRef.current = false
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current)
      }
      if (pointerTimerRef.current !== null) {
        window.clearTimeout(pointerTimerRef.current)
      }
      if (audioCtxRef.current) {
        void audioCtxRef.current.close().catch(() => undefined)
        audioCtxRef.current = null
      }
    }
  }, [])

  const getOrCreateAudioContext = (): AudioContext | null => {
    if (!soundEnabledRef.current || typeof window === 'undefined') return null
    try {
      if (!audioCtxRef.current) {
        const AudioContextClass =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext })
            .webkitAudioContext
        if (!AudioContextClass) return null
        audioCtxRef.current = new AudioContextClass()
      }
      if (audioCtxRef.current.state === 'suspended') {
        void audioCtxRef.current.resume().catch(() => undefined)
      }
      return audioCtxRef.current
    } catch {
      return null
    }
  }

  const playPegTickSound = (progress: number) => {
    const ctx = getOrCreateAudioContext()
    if (!ctx) return
    try {
      const now = ctx.currentTime
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'triangle'
      const baseFreq = 680 - progress * 210
      osc.frequency.setValueAtTime(baseFreq, now)
      osc.frequency.exponentialRampToValueAtTime(220, now + 0.028)

      gain.gain.setValueAtTime(0.09, now)
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.03)

      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(now)
      osc.stop(now + 0.032)
    } catch {
      // Ignorar si el navegador bloquea el audio
    }
  }

  const playWinFanfare = () => {
    const ctx = getOrCreateAudioContext()
    if (!ctx) return
    try {
      const notes = [523.25, 659.25, 783.99, 1046.5] // C5 E5 G5 C6
      notes.forEach((freq, idx) => {
        const start = ctx.currentTime + idx * 0.075
        const osc = ctx.createOscillator()
        const gain = ctx.createGain()
        osc.type = 'sine'
        osc.frequency.setValueAtTime(freq, start)

        gain.gain.setValueAtTime(0.001, start)
        gain.gain.linearRampToValueAtTime(0.11, start + 0.015)
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.26)

        osc.connect(gain)
        gain.connect(ctx.destination)
        osc.start(start)
        osc.stop(start + 0.28)
      })
    } catch {
      // Ignorar errores de audio
    }
  }

  const triggerPointerKick = () => {
    setPointerDeflected(true)
    if (pointerTimerRef.current !== null) {
      window.clearTimeout(pointerTimerRef.current)
    }
    pointerTimerRef.current = window.setTimeout(() => {
      setPointerDeflected(false)
    }, 85)
  }

  const stakeChooserUserId =
    spinResult?.chooser_user_id ??
    initialChooserUserId ??
    group.stake_chooser_user_id ??
    null

  const executeSpin = async () => {
    if (spinning || savingStake || membersLoading || hasSpunThisWeek) return
    setError(null)

    // Pre-activamos contexto de audio dentro del gesto del usuario (clave en iOS)
    getOrCreateAudioContext()
    navigator.vibrate?.(18)
    setSpinning(true)

    // Elegimos un miembro aleatorio como candidato y consultamos el ganador oficial de la semana
    const candidateIndex = Math.min(
      effectiveMembers.length - 1,
      Math.floor(getUniformRandomFloat() * effectiveMembers.length)
    )
    const candidate = effectiveMembers[candidateIndex]

    let officialResult: SpinStakeChooserResult
    try {
      officialResult = await onSpinChooser(candidate)
    } catch (err) {
      if (!isMountedRef.current) return
      setSpinning(false)
      setError(
        errorMessage(err, 'No se pudo obtener el sorteo oficial del grupo')
      )
      return
    }

    if (!isMountedRef.current) return

    let nextEffectiveMembers = effectiveMembers
    const isWinnerInList = effectiveMembers.some(
      (m) =>
        m.user_id === officialResult.chooser_user_id ||
        (officialResult.chooser_nickname &&
          m.nickname.toLowerCase() ===
            officialResult.chooser_nickname.toLowerCase())
    )

    if (
      !isWinnerInList &&
      officialResult.chooser_user_id &&
      officialResult.chooser_nickname
    ) {
      const injected: GroupMember = {
        id: officialResult.chooser_user_id,
        group_id: group.id,
        user_id: officialResult.chooser_user_id,
        nickname: officialResult.chooser_nickname,
        avatar_emoji: null,
        avatar_url: null,
        balance: 1000,
        last_rescue_at: null,
      }
      setInjectedChooserMember(injected)
      nextEffectiveMembers = [...effectiveMembers, injected]
    }

    const activeSlices = buildWheelSlices(nextEffectiveMembers)
    const activeSliceCount = activeSlices.length
    const activeSliceAngle = 360 / activeSliceCount

    // Buscamos todos los segmentos que correspondan al ganador oficial de la semana
    let matchingIndices = activeSlices
      .map((m, idx) =>
        m.user_id === officialResult.chooser_user_id ? idx : -1
      )
      .filter((idx) => idx !== -1)

    if (matchingIndices.length === 0 && officialResult.chooser_nickname) {
      const targetLower = officialResult.chooser_nickname.toLowerCase()
      matchingIndices = activeSlices
        .map((m, idx) => (m.nickname.toLowerCase() === targetLower ? idx : -1))
        .filter((idx) => idx !== -1)
    }

    const winnerSliceIndex =
      matchingIndices.length > 0
        ? matchingIndices[
            Math.min(
              matchingIndices.length - 1,
              Math.floor(getUniformRandomFloat() * matchingIndices.length)
            )
          ]
        : 0

    // Apuntamos dentro del 64% central del segmento oficial para caer siempre exacto
    const offsetWithinSlice = 0.18 + getUniformRandomFloat() * 0.64
    const targetWheelAngle =
      (winnerSliceIndex + offsetWithinSlice) * activeSliceAngle
    const desiredMod = (((360 - targetWheelAngle) % 360) + 360) % 360

    const startRotation = rotationRef.current
    const currentMod = ((startRotation % 360) + 360) % 360
    const forwardDelta = (desiredMod - currentMod + 360) % 360

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)

    const extraTurns = prefersReducedMotion
      ? 2
      : 6 + Math.floor(getUniformRandomFloat() * 3) // 6 a 8 vueltas completas
    const finalRotation = startRotation + extraTurns * 360 + forwardDelta
    const durationMs = prefersReducedMotion ? 1100 : 4400

    const startTime = performance.now()
    let lastPegSlot = Math.floor(startRotation / activeSliceAngle)

    const animate = (now: number) => {
      if (!isMountedRef.current) return
      const elapsed = now - startTime
      const progress = Math.min(1, elapsed / durationMs)
      // Desaceleración progresiva suave (quartic ease-out)
      const eased = 1 - Math.pow(1 - progress, 4)
      const nextAngle = startRotation + (finalRotation - startRotation) * eased

      rotationRef.current = nextAngle
      setWheelRotation(nextAngle)

      const pointerWheelAngle =
        (((360 - (nextAngle % 360)) % 360) + 360) % 360
      const currentIdx = Math.min(
        activeSliceCount - 1,
        Math.floor(pointerWheelAngle / activeSliceAngle)
      )
      setLiveSliceIndex(currentIdx)

      const currentPegSlot = Math.floor(nextAngle / activeSliceAngle)
      if (currentPegSlot !== lastPegSlot) {
        lastPegSlot = currentPegSlot
        if (!prefersReducedMotion) {
          triggerPointerKick()
          setRimParity((prev) => !prev)
        }
        navigator.vibrate?.(8)
        playPegTickSound(progress)
      }

      if (progress < 1) {
        rafRef.current = window.requestAnimationFrame(animate)
      } else {
        rafRef.current = null
        rotationRef.current = finalRotation
        setWheelRotation(finalRotation)
        setLiveSliceIndex(winnerSliceIndex)
        setPointerDeflected(false)
        setSpinResult(officialResult)
        setSpinning(false)
        setHasSpunInSession(true)
        markSpunThisWeek()

        playWinFanfare()
        launchConfetti()
        void onSpinComplete?.()
      }
    }

    rafRef.current = window.requestAnimationFrame(animate)
  }

  const handleRequestSpin = () => {
    if (spinning || savingStake || membersLoading || hasSpunThisWeek) return
    setError(null)

    if (!stakeChooserUserId) {
      setShowConfirmMembers(true)
      return
    }

    void executeSpin()
  }

  const handlePickRandomIdea = () => {
    const candidates = RANDOM_EXTRA_IDEAS.filter(
      (idea) => idea !== stakeDraft.trim()
    )
    const pool = candidates.length > 0 ? candidates : RANDOM_EXTRA_IDEAS
    const idx = Math.floor(getUniformRandomFloat() * pool.length)
    setStakeDraft(pool[idx])
    if (error) setError(null)
  }

  const isStakeLocked = stakeLocked ?? Boolean(group.stake_locked)

  const handleSubmitStake = async (e: React.FormEvent) => {
    e.preventDefault()
    if (savingStake || spinning || isStakeLocked) return

    const trimmed = stakeDraft.trim()
    if (!trimmed) {
      setError('Escribe o elige un castigo antes de guardar')
      return
    }
    if (trimmed.length > 100) {
      setError(
        isTrip
          ? 'El pacto del viaje no puede superar los 100 caracteres'
          : 'El pacto semanal no puede superar los 100 caracteres'
      )
      return
    }

    setSavingStake(true)
    setError(null)
    try {
      await onSaveStake(trimmed)
      onClose()
    } catch (err) {
      setError(
        errorMessage(
          err,
          isTrip
            ? 'No se pudo guardar el pacto del viaje'
            : 'No se pudo guardar el pacto semanal'
        )
      )
    } finally {
      if (isMountedRef.current) setSavingStake(false)
    }
  }

  const sliceCount = wheelSlices.length
  const sliceAngle = 360 / sliceCount
  const labelMaxChars = sliceCount >= 9 ? 7 : sliceCount >= 6 ? 9 : 12
  const labelFontSize = sliceCount >= 9 ? 9.5 : sliceCount >= 6 ? 11 : 12.5

  const liveMember = wheelSlices[liveSliceIndex] ?? wheelSlices[0]

  const chooserUserId = stakeChooserUserId

  const chooserMember = useMemo(() => {
    if (chooserUserId) {
      const found = effectiveMembers.find((m) => m.user_id === chooserUserId)
      if (found) return found
    }
    const fallbackName = spinResult?.chooser_nickname ?? initialChooserNickname
    if (fallbackName) {
      const byName = effectiveMembers.find(
        (m) => m.nickname.toLowerCase() === fallbackName.toLowerCase()
      )
      if (byName) return byName
    }
    return null
  }, [
    effectiveMembers,
    chooserUserId,
    spinResult?.chooser_nickname,
    initialChooserNickname,
  ])

  const activeChooserName =
    chooserMember?.nickname ??
    spinResult?.chooser_nickname ??
    initialChooserNickname ??
    null
  const isCurrentUserChosen = Boolean(
    (chooserUserId && chooserUserId === currentMember.user_id) ||
      (!chooserUserId &&
        chooserMember &&
        chooserMember.user_id === currentMember.user_id)
  )
  const revealedChooserName = hasSpunThisWeek ? activeChooserName : null
  const revealedIsCurrentUserChosen = hasSpunThisWeek && isCurrentUserChosen

  const recoveredChooserRef = useRef(false)
  useEffect(() => {
    if (
      !hasSpunThisWeek ||
      activeChooserName ||
      membersLoading ||
      spinning ||
      recoveredChooserRef.current
    ) {
      return
    }
    const fallbackCandidate = effectiveMembers[0]
    if (!fallbackCandidate) return
    recoveredChooserRef.current = true
    void onSpinChooser(fallbackCandidate)
      .then((res) => {
        if (!isMountedRef.current) return
        setSpinResult(res)
        void onSpinComplete?.()
      })
      .catch(() => {
        recoveredChooserRef.current = false
      })
  }, [
    hasSpunThisWeek,
    activeChooserName,
    membersLoading,
    spinning,
    effectiveMembers,
    onSpinChooser,
    onSpinComplete,
  ])

  const initialRestingRotation = useMemo(() => {
    if (!hasSpunThisWeek || (!chooserUserId && !activeChooserName)) return 0
    let matchIdx = chooserUserId
      ? wheelSlices.findIndex((m) => m.user_id === chooserUserId)
      : -1
    if (matchIdx === -1 && activeChooserName) {
      const targetLower = activeChooserName.toLowerCase()
      matchIdx = wheelSlices.findIndex(
        (m) => m.nickname.toLowerCase() === targetLower
      )
    }
    if (matchIdx === -1) return 0
    const targetWheelAngle = (matchIdx + 0.5) * sliceAngle
    return (((360 - targetWheelAngle) % 360) + 360) % 360
  }, [hasSpunThisWeek, chooserUserId, activeChooserName, wheelSlices, sliceAngle])

  const displayedWheelRotation =
    spinning || wheelRotation !== 0 ? wheelRotation : initialRestingRotation

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="roulette-modal-title"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm p-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !spinning && !savingStake) {
          onClose()
        }
      }}
    >
      <div className="w-full max-w-md max-h-[85dvh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-zinc-900 border-t sm:border border-zinc-800 shadow-2xl shadow-black/80">
        {/* Handle móvil */}
        <div className="flex justify-center pt-2.5 pb-1 sm:hidden">
          <div className="w-10 h-1 rounded-full bg-zinc-700" />
        </div>

        {/* Cabecera */}
        <div className="flex items-start justify-between gap-3 px-5 pt-3 sm:pt-5 pb-3 border-b border-zinc-800/80">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center justify-center w-6 h-6 rounded-lg bg-lime-400/15 text-lime-400">
                <Dices className="w-3.5 h-3.5" />
              </span>
              <h2
                id="roulette-modal-title"
                className="text-lg font-black tracking-tight text-zinc-50"
              >
                {isTrip ? 'Ruleta del viaje' : 'Ruleta del castigo'}
              </h2>
            </div>
            <p className="text-xs text-zinc-400 mt-1 truncate">
              Sortea quién decide qué paga el último en{' '}
              <span className="font-semibold text-zinc-200">{group.name}</span>
            </p>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setSoundEnabled((prev) => !prev)}
              aria-label={
                soundEnabled ? 'Silenciar sonidos' : 'Activar sonidos'
              }
              title={soundEnabled ? 'Sonido activado' : 'Sonido silenciado'}
              className="w-8 h-8 rounded-xl bg-zinc-800/90 hover:bg-zinc-800 text-zinc-300 flex items-center justify-center transition-colors"
            >
              {soundEnabled ? (
                <Volume2 className="w-4 h-4 text-lime-400" />
              ) : (
                <VolumeX className="w-4 h-4 text-zinc-500" />
              )}
            </button>

            <button
              type="button"
              onClick={onClose}
              disabled={spinning || savingStake}
              aria-label="Cerrar"
              className="w-8 h-8 rounded-xl bg-zinc-800/90 hover:bg-zinc-800 text-zinc-400 hover:text-zinc-100 flex items-center justify-center transition-colors disabled:opacity-50"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div
          className="px-5 pt-5 space-y-5"
          style={{
            paddingBottom:
              'calc(env(safe-area-inset-bottom, 0px) + var(--safe-bottom-fallback, 0px) + 0.75rem)',
          }}
        >
          {/* Escenario de la ruleta */}
          <div className="rounded-2xl bg-zinc-950 border border-zinc-800/90 p-4 flex flex-col items-center relative overflow-hidden">
            {/* Ticker superior en vivo */}
            <div className="mb-3 h-7 flex items-center justify-center">
              {spinning ? (
                <div
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-extrabold transition-all ${
                    rimParity
                      ? 'bg-lime-400/20 border-lime-400/60 text-lime-200 scale-[1.03]'
                      : 'bg-zinc-900 border-zinc-700 text-zinc-200 scale-100'
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5 text-lime-400" />
                  <span className="truncate max-w-[180px]">
                    @{liveMember.nickname}
                  </span>
                </div>
              ) : hasSpunThisWeek && revealedChooserName ? (
                <span className="text-[11px] font-semibold text-lime-300">
                  {isTrip
                    ? `Sorteo del viaje completado · @${revealedChooserName}`
                    : `Sorteo semanal completado · @${revealedChooserName}`}
                </span>
              ) : effectiveMembers.length === 1 ? (
                <span className="text-[11px] font-semibold text-zinc-400">
                  Estás solo por ahora: ¡te toca elegir seguro!
                </span>
              ) : (
                <span className="text-[11px] font-semibold text-zinc-400">
                  {effectiveMembers.length} colegas en el bombo · Gira para
                  sortear
                </span>
              )}
            </div>

            {/* Contenedor visual de la rueda + puntero superior */}
            <div className="relative w-64 h-64 sm:w-72 sm:h-72 flex items-center justify-center select-none">
              {/* Halo pulsante mientras gira */}
              <div
                aria-hidden="true"
                className={`absolute inset-2 rounded-full pointer-events-none transition-all duration-150 ${
                  spinning
                    ? rimParity
                      ? 'ring-4 ring-lime-400/45 shadow-[0_0_32px_rgba(163,230,53,0.3)]'
                      : 'ring-2 ring-amber-400/35 shadow-[0_0_24px_rgba(251,191,36,0.22)]'
                    : hasSpunThisWeek
                      ? 'ring-4 ring-lime-400/40 shadow-[0_0_28px_rgba(163,230,53,0.25)]'
                      : 'ring-1 ring-zinc-800'
                }`}
              />

              {/* Puntero superior ("aguja") con rebote en cada tick */}
              <div
                aria-hidden="true"
                style={{
                  transformOrigin: '50% 18%',
                  transform: pointerDeflected
                    ? 'rotate(-20deg)'
                    : 'rotate(0deg)',
                  transition: pointerDeflected
                    ? 'transform 40ms ease-out'
                    : 'transform 110ms cubic-bezier(0.22, 1, 0.36, 1)',
                }}
                className="absolute -top-2.5 left-1/2 -translate-x-1/2 z-20 drop-shadow-[0_3px_6px_rgba(0,0,0,0.75)]"
              >
                <svg width="34" height="40" viewBox="0 0 34 40" fill="none">
                  <path
                    d="M17 38L4 12C2.8 9.6 4.5 6.8 7.2 6.8H26.8C29.5 6.8 31.2 9.6 30 12L17 38Z"
                    fill="#fafafa"
                    stroke="#09090b"
                    strokeWidth="2.5"
                    strokeLinejoin="round"
                  />
                  <circle
                    cx="17"
                    cy="13"
                    r="4.5"
                    fill="#a3e635"
                    stroke="#09090b"
                    strokeWidth="2"
                  />
                </svg>
              </div>

              {/* Rueda SVG */}
              <svg
                viewBox="0 0 300 300"
                className="w-full h-full"
                role="img"
                aria-label="Ruleta con los miembros del grupo"
              >
                {/* Aro exterior fijo con luces LED */}
                <circle
                  cx="150"
                  cy="150"
                  r="145"
                  fill="#18181b"
                  stroke="#27272a"
                  strokeWidth="3"
                />

                {/* Grupo rotatorio */}
                <g
                  style={{
                    transformOrigin: '150px 150px',
                    transform: `rotate(${displayedWheelRotation}deg)`,
                  }}
                >
                  {wheelSlices.map((member, index) => {
                    const startDeg = index * sliceAngle
                    const endDeg = (index + 1) * sliceAngle
                    const midDeg = startDeg + sliceAngle / 2
                    const colorSpec = sliceColors[index]

                    const labelPos = polarFromTopClockwise(
                      150,
                      150,
                      84,
                      midDeg
                    )
                    // Orientación legible hacia fuera sin quedar boca abajo
                    const rawSvgAngle = midDeg - 90
                    const textAngle =
                      midDeg > 180 ? rawSvgAngle + 180 : rawSvgAngle
                    const prefix = member.avatar_emoji
                      ? `${member.avatar_emoji} `
                      : ''
                    const displayLabel = `${prefix}${truncateSliceLabel(
                      member.nickname,
                      labelMaxChars
                    )}`

                    return (
                      <g key={`${member.id}-${index}`}>
                        <path
                          d={describeSlicePath(
                            150,
                            150,
                            132,
                            startDeg,
                            endDeg
                          )}
                          fill={colorSpec.fill}
                          stroke="#09090b"
                          strokeWidth="2.2"
                        />
                        <text
                          x={labelPos.x}
                          y={labelPos.y}
                          fill={colorSpec.text}
                          fontSize={labelFontSize}
                          fontWeight="900"
                          textAnchor="middle"
                          dominantBaseline="central"
                          transform={`rotate(${textAngle.toFixed(2)} ${labelPos.x.toFixed(2)} ${labelPos.y.toFixed(2)})`}
                          style={{ letterSpacing: '-0.02em' }}
                        >
                          {displayLabel}
                        </text>
                      </g>
                    )
                  })}

                  {/* Clavijas (pegs) en cada división de segmento */}
                  {wheelSlices.map((member, index) => {
                    const pegPos = polarFromTopClockwise(
                      150,
                      150,
                      136,
                      index * sliceAngle
                    )
                    const lit = spinning && (index % 2 === 0) === rimParity
                    return (
                      <circle
                        key={`peg-${member.id}-${index}`}
                        cx={pegPos.x}
                        cy={pegPos.y}
                        r={lit ? 4.4 : 3.6}
                        fill={lit ? '#fef08a' : '#fafafa'}
                        stroke="#09090b"
                        strokeWidth="1.8"
                      />
                    )
                  })}
                </g>

                {/* Eje central fijo */}
                <circle
                  cx="150"
                  cy="150"
                  r="27"
                  fill="#09090b"
                  stroke="#a3e635"
                  strokeWidth="3"
                />
                <text
                  x="150"
                  y="151"
                  textAnchor="middle"
                  dominantBaseline="central"
                  fill="#a3e635"
                  fontSize="16"
                  fontWeight="900"
                >
                  P
                </text>
              </svg>
            </div>

            {/* Botón principal de giro */}
            {hasSpunThisWeek && !spinning ? (
              <button
                type="button"
                disabled
                className="mt-4 w-full rounded-2xl py-3 px-4 bg-zinc-900 border border-zinc-800 text-zinc-400 font-bold text-xs sm:text-sm flex items-center justify-center gap-2 cursor-not-allowed"
              >
                <Check className="w-4 h-4 text-lime-400 shrink-0" />
                <span>
                  {isTrip
                    ? 'Ya has tirado la ruleta del viaje'
                    : 'Ya has tirado la ruleta esta semana'}
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleRequestSpin}
                disabled={
                  spinning || savingStake || membersLoading || hasSpunThisWeek
                }
                className="mt-4 w-full rounded-2xl py-3 px-4 font-black text-sm flex items-center justify-center gap-2 transition-all active:scale-[0.99] disabled:opacity-60 bg-lime-400 hover:bg-lime-300 text-zinc-950 shadow-[0_4px_20px_rgba(163,230,53,0.3)]"
              >
                {membersLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Cargando miembros...</span>
                  </>
                ) : spinning ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Girando la ruleta...</span>
                  </>
                ) : (
                  <>
                    <Dices className="w-4 h-4 stroke-[2.5]" />
                    <span>¡Girar ruleta!</span>
                  </>
                )}
              </button>
            )}
          </div>

          {error &&
            (!revealedChooserName ||
              !revealedIsCurrentUserChosen ||
              isStakeLocked) && (
            <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-3.5 py-2.5 flex items-center gap-2 text-xs text-rose-300">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Anuncio claro del elegido (solo cuando el usuario ya ha tirado esta semana) */}
          {revealedChooserName && !spinning && (
            <div
              role="status"
              aria-live="polite"
              className="rounded-2xl bg-gradient-to-br from-lime-400/15 via-zinc-900 to-amber-400/10 border border-lime-400/40 p-4 space-y-2.5"
            >
              <div className="flex items-center gap-3">
                <MemberAvatar
                  nickname={revealedChooserName}
                  avatarUrl={chooserMember?.avatar_url}
                  avatarEmoji={chooserMember?.avatar_emoji}
                  size="lg"
                />
                <div className="min-w-0 flex-1">
                  <span className="inline-flex items-center gap-1 rounded-full bg-lime-400/20 border border-lime-400/40 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-lime-300">
                    <Sparkles className="w-3 h-3" />
                    <span>
                      {isTrip
                        ? 'Sorteo oficial del viaje'
                        : 'Sorteo oficial de la semana'}
                    </span>
                  </span>
                  <p className="text-sm sm:text-base font-black text-zinc-50 leading-snug mt-1">
                    ¡Le ha tocado decidir el castigo a {revealedChooserName}!
                  </p>
                </div>
              </div>

              <p className="text-xs text-zinc-300 leading-relaxed">
                {isStakeLocked
                  ? isTrip
                    ? `El castigo del viaje ya ha sido fijado por @${revealedChooserName} y no se puede cambiar.`
                    : `El castigo de esta semana ya ha sido fijado por @${revealedChooserName} y no se puede cambiar.`
                  : revealedIsCurrentUserChosen
                    ? isTrip
                      ? '🔥 ¡Te toca mandar a ti! Elige una idea rápida o escribe el castigo para el último de este viaje.'
                      : '🔥 ¡Te toca mandar a ti! Elige una idea rápida o escribe el castigo para el último de esta semana.'
                    : isTrip
                      ? `Solo ${revealedChooserName} puede elegir el castigo de este viaje`
                      : `Solo ${revealedChooserName} puede elegir el castigo de esta semana`}
              </p>
            </div>
          )}

          {/* Edición exclusiva para el elegido (1 sola vez) o mensaje claro de bloqueo */}
          {!spinning &&
            (revealedChooserName ? (
              isStakeLocked ? (
                <div className="rounded-2xl bg-zinc-950/90 border border-zinc-800 p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full bg-zinc-900 border border-zinc-700 px-2.5 py-1 text-[11px] font-bold text-zinc-200">
                      🔒 Castigo fijado
                    </span>
                    <span className="text-[11px] text-zinc-500 truncate">
                      Por @{revealedChooserName}
                    </span>
                  </div>

                  <div className="rounded-xl bg-zinc-900/90 border border-zinc-800 px-3.5 py-2.5">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                      {isTrip
                        ? 'Castigo del viaje definitivo'
                        : 'Castigo semanal definitivo'}
                    </p>
                    <p className="text-sm font-bold text-zinc-100 mt-0.5 break-words">
                      {group.weekly_stake}
                    </p>
                  </div>
                </div>
              ) : revealedIsCurrentUserChosen ? (
                <form
                  onSubmit={(e) => void handleSubmitStake(e)}
                  className="rounded-2xl bg-zinc-950/90 border border-zinc-800 p-4 space-y-3.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <label
                        htmlFor="roulette-stake-input"
                        className="text-xs font-extrabold uppercase tracking-wider text-lime-400"
                      >
                        {`Castigo elegido por @${revealedChooserName}`}
                      </label>
                      <p className="text-[11px] text-zinc-500 mt-0.5">
                        {isTrip
                          ? 'Lo tendrá que cumplir quien acabe último al finalizar el viaje'
                          : 'Lo tendrá que cumplir quien acabe último el domingo a las 23:59'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handlePickRandomIdea}
                      disabled={spinning || savingStake}
                      className="inline-flex items-center gap-1 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 px-2.5 py-1.5 text-[11px] font-bold text-amber-300 transition-colors shrink-0 disabled:opacity-50"
                    >
                      <Sparkles className="w-3 h-3" />
                      <span>Idea al azar</span>
                    </button>
                  </div>

                  {/* Chips de castigos rápidos */}
                  <div className="flex flex-wrap gap-1.5">
                    {PUNISHMENT_PRESETS.map((preset) => {
                      const selected = stakeDraft.trim() === preset
                      return (
                        <button
                          key={preset}
                          type="button"
                          disabled={spinning || savingStake}
                          onClick={() => {
                            setStakeDraft(preset)
                            if (error) setError(null)
                          }}
                          className={`rounded-xl border px-2.5 py-1.5 text-left text-[11px] font-semibold transition-colors disabled:opacity-50 ${
                            selected
                              ? 'bg-lime-400/20 border-lime-400 text-lime-200'
                              : 'bg-zinc-900 hover:bg-zinc-800 border-zinc-800 text-zinc-300'
                          }`}
                        >
                          {preset}
                        </button>
                      )
                    })}
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold text-zinc-400">
                        O escribe vuestro propio castigo
                      </span>
                      <span className="text-[11px] text-zinc-500 tabular-nums">
                        {stakeDraft.trim().length}/100
                      </span>
                    </div>
                    <input
                      id="roulette-stake-input"
                      type="text"
                      value={stakeDraft}
                      onChange={(e) => {
                        setStakeDraft(e.target.value)
                        if (error) setError(null)
                      }}
                      maxLength={100}
                      disabled={spinning || savingStake}
                      placeholder="Ej: El último paga la ronda del viernes 🍻"
                      className="w-full rounded-xl bg-zinc-900 border border-zinc-700 focus:border-lime-400 focus:outline-none px-3.5 py-2.5 text-sm font-semibold text-zinc-100 placeholder:text-zinc-600 transition-colors disabled:opacity-60"
                    />
                  </div>

                  {error && (
                    <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-3 py-2 flex items-center gap-2 text-xs text-rose-300">
                      <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                      <span>{error}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={
                      spinning || savingStake || stakeDraft.trim().length === 0
                    }
                    className="w-full rounded-xl bg-lime-400 hover:bg-lime-300 active:scale-[0.99] text-zinc-950 font-black text-sm py-3 px-4 flex items-center justify-center gap-2 transition-all disabled:opacity-50"
                  >
                    {savingStake ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Guardando pacto...</span>
                      </>
                    ) : (
                      <>
                        <Check className="w-4 h-4 stroke-[2.5]" />
                        <span>Guardar como pacto activo</span>
                      </>
                    )}
                  </button>
                </form>
              ) : (
                <div className="rounded-2xl bg-zinc-950/90 border border-zinc-800 p-4 space-y-3">
                  <div className="flex items-start gap-2.5">
                    <span className="w-8 h-8 rounded-xl bg-zinc-900 border border-zinc-800 flex items-center justify-center shrink-0 mt-0.5">
                      <Lock className="w-4 h-4 text-amber-400" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-extrabold text-zinc-100 leading-snug">
                        {isTrip
                          ? `Solo ${revealedChooserName} puede elegir el castigo de este viaje`
                          : `Solo ${revealedChooserName} puede elegir el castigo de esta semana`}
                      </p>
                      <p className="text-[11px] text-zinc-400 mt-0.5 leading-relaxed">
                        En cuanto lo guarde, se actualizará para todo el grupo y
                        recibiréis un aviso.
                      </p>
                    </div>
                  </div>

                  <div className="rounded-xl bg-zinc-900/90 border border-zinc-800 px-3.5 py-2.5">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                      {isTrip
                        ? 'Castigo del viaje actual'
                        : 'Castigo semanal actual'}
                    </p>
                    <p className="text-sm font-bold text-zinc-100 mt-0.5 break-words">
                      {group.weekly_stake}
                    </p>
                  </div>
                </div>
              )
            ) : (
              <div className="rounded-2xl bg-zinc-950/90 border border-zinc-800 p-4 space-y-2.5">
                <p className="text-xs font-semibold text-zinc-300 leading-relaxed">
                  {isTrip
                    ? '🎲 Gira la ruleta del viaje para sortear quién tendrá permiso exclusivo para fijar el castigo del grupo.'
                    : '🎲 Gira la ruleta para sortear quién tendrá permiso exclusivo para fijar el castigo semanal del grupo.'}
                </p>
                <div className="rounded-xl bg-zinc-900/90 border border-zinc-800 px-3.5 py-2.5">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                    {isTrip
                      ? 'Castigo del viaje actual'
                      : 'Castigo semanal actual'}
                  </p>
                  <p className="text-sm font-bold text-zinc-100 mt-0.5 break-words">
                    {group.weekly_stake}
                  </p>
                </div>
              </div>
            ))}
        </div>
      </div>

      {/* Cartel de confirmación de miembros para la primera persona que gira */}
      {showConfirmMembers && !spinning && (
        <div
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="confirm-members-title"
          aria-describedby="confirm-members-desc"
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 backdrop-blur-xs p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setShowConfirmMembers(false)
            }
          }}
        >
          <div
            className="w-full max-w-sm max-h-[85dvh] overflow-y-auto rounded-3xl bg-zinc-900 border border-zinc-700/90 px-5 pt-5 space-y-4 shadow-2xl shadow-black/90"
            style={{
              paddingBottom:
                'calc(env(safe-area-inset-bottom, 0px) + var(--safe-bottom-fallback, 0px) + 0.75rem)',
            }}
          >
            <div className="flex items-start gap-3">
              <span className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-lime-400/15 border border-lime-400/30 text-lime-400 shrink-0 mt-0.5">
                <Users className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <h3
                  id="confirm-members-title"
                  className="text-base font-black tracking-tight text-zinc-50 leading-snug"
                >
                  ¿Están todos los miembros de tu grupo?
                </h3>
                <p
                  id="confirm-members-desc"
                  className="text-xs text-zinc-300 mt-1 leading-relaxed"
                >
                  {effectiveMembers.length === 1
                    ? 'Este es el único miembro (1) que está ahora mismo en el grupo:'
                    : `Estos son los ${effectiveMembers.length} miembros que están ahora mismo en el grupo:`}
                </p>
              </div>
            </div>

            <div className="max-h-52 overflow-y-auto rounded-2xl bg-zinc-950/90 border border-zinc-800 divide-y divide-zinc-800/80">
              {effectiveMembers.map((member) => {
                const isMe = member.user_id === currentMember.user_id
                return (
                  <div
                    key={member.id}
                    className="flex items-center gap-2.5 px-3.5 py-2.5"
                  >
                    <MemberAvatar
                      nickname={member.nickname}
                      avatarUrl={member.avatar_url}
                      avatarEmoji={member.avatar_emoji}
                      size="sm"
                    />
                    <span className="text-sm font-bold text-zinc-100 truncate">
                      @{member.nickname}
                    </span>
                    {isMe && (
                      <span className="ml-auto inline-flex items-center rounded-md bg-lime-400/20 border border-lime-400/40 px-1.5 py-0.5 text-[10px] font-extrabold text-lime-300 shrink-0">
                        Tú
                      </span>
                    )}
                  </div>
                )
              })}
            </div>

            <div className="rounded-xl bg-amber-400/10 border border-amber-400/30 px-3.5 py-2.5 flex items-start gap-2">
              <Lock className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <p className="text-xs font-semibold text-amber-200 leading-relaxed">
                {isTrip
                  ? 'Una vez que gires, el sorteo quedará bloqueado para todo el viaje.'
                  : 'Una vez que gires, el sorteo quedará bloqueado para toda la semana.'}
              </p>
            </div>

            <div className="flex flex-col-reverse sm:flex-row gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowConfirmMembers(false)}
                className="flex-1 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 font-bold text-xs sm:text-sm py-2.5 px-4 transition-colors"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowConfirmMembers(false)
                  void executeSpin()
                }}
                className="flex-1 rounded-xl bg-lime-400 hover:bg-lime-300 active:scale-[0.99] text-zinc-950 font-black text-xs sm:text-sm py-2.5 px-4 flex items-center justify-center gap-1.5 transition-all shadow-[0_4px_16px_rgba(163,230,53,0.28)]"
              >
                <Dices className="w-4 h-4 stroke-[2.5] shrink-0" />
                <span>Sí, girar ruleta</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
