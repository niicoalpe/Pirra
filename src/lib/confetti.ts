const CELEBRATED_WINS_STORAGE_KEY = 'pirra_celebrated_wins_v1'
const MAX_STORED_IDS = 200
const CONFETTI_COLORS = [
  '#a3e635', // lime-400
  '#bef264', // lime-300
  '#34d399', // emerald-400
  '#fbbf24', // amber-400
  '#f43f5e', // rose-500
  '#38bdf8', // sky-400
  '#fafafa', // zinc-50
]

interface ConfettiParticle {
  x: number
  y: number
  vx: number
  vy: number
  size: number
  aspect: number
  color: string
  rotation: number
  rotationSpeed: number
  wobble: number
  wobbleSpeed: number
  opacity: number
}

let isConfettiRunning = false

function readCelebratedWinIds(): string[] {
  try {
    const raw = window.localStorage.getItem(CELEBRATED_WINS_STORAGE_KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter((item): item is string => typeof item === 'string')
  } catch {
    return []
  }
}

function saveCelebratedWinIds(ids: string[]): void {
  try {
    const trimmed = ids.slice(-MAX_STORED_IDS)
    window.localStorage.setItem(
      CELEBRATED_WINS_STORAGE_KEY,
      JSON.stringify(trimmed)
    )
  } catch {
    // Ignore storage quota or private mode errors
  }
}

function launchConfettiCanvas(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return
  if (isConfettiRunning) return
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return

  const canvas = document.createElement('canvas')
  canvas.setAttribute('aria-hidden', 'true')
  canvas.style.position = 'fixed'
  canvas.style.inset = '0'
  canvas.style.width = '100vw'
  canvas.style.height = '100vh'
  canvas.style.pointerEvents = 'none'
  canvas.style.zIndex = '60'

  const ctx = canvas.getContext('2d')
  if (!ctx) return

  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  let width = window.innerWidth
  let height = window.innerHeight
  canvas.width = Math.round(width * dpr)
  canvas.height = Math.round(height * dpr)
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

  document.body.appendChild(canvas)
  isConfettiRunning = true

  const particleCount = 72
  const particles: ConfettiParticle[] = []
  const originX = width * 0.5
  const originY = Math.min(height * 0.3, 240)

  for (let i = 0; i < particleCount; i++) {
    const angle = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.15
    const speed = 5.5 + Math.random() * 9.5
    particles.push({
      x: originX + (Math.random() - 0.5) * Math.min(width * 0.35, 180),
      y: originY + (Math.random() - 0.5) * 40,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 2.5,
      size: 6 + Math.random() * 6,
      aspect: 0.45 + Math.random() * 0.55,
      color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
      rotation: Math.random() * Math.PI * 2,
      rotationSpeed: (Math.random() - 0.5) * 0.24,
      wobble: Math.random() * Math.PI * 2,
      wobbleSpeed: 0.08 + Math.random() * 0.08,
      opacity: 1,
    })
  }

  const startTime = performance.now()
  const durationMs = 2400
  const fadeStartMs = 1550
  let lastTime = startTime

  const handleResize = () => {
    width = window.innerWidth
    height = window.innerHeight
    canvas.width = Math.round(width * dpr)
    canvas.height = Math.round(height * dpr)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  }

  window.addEventListener('resize', handleResize)

  const cleanup = () => {
    window.removeEventListener('resize', handleResize)
    canvas.remove()
    isConfettiRunning = false
  }

  const tick = (now: number) => {
    const elapsed = now - startTime
    const dt = Math.min((now - lastTime) / 16.667, 2.5)
    lastTime = now

    ctx.clearRect(0, 0, width, height)

    let alive = 0
    for (const p of particles) {
      p.vy += 0.28 * dt
      p.vx *= Math.pow(0.988, dt)
      p.x += (p.vx + Math.sin(p.wobble) * 0.9) * dt
      p.y += p.vy * dt
      p.rotation += p.rotationSpeed * dt
      p.wobble += p.wobbleSpeed * dt

      if (elapsed > fadeStartMs) {
        const fadeProgress = (elapsed - fadeStartMs) / (durationMs - fadeStartMs)
        p.opacity = Math.max(0, 1 - fadeProgress)
      }

      if (p.opacity > 0.02 && p.y < height + 40) {
        alive += 1
        ctx.save()
        ctx.globalAlpha = p.opacity
        ctx.translate(p.x, p.y)
        ctx.rotate(p.rotation)
        ctx.fillStyle = p.color
        const w = p.size
        const h = p.size * p.aspect * (0.5 + 0.5 * Math.abs(Math.cos(p.wobble)))
        ctx.fillRect(-w / 2, -h / 2, w, h)
        ctx.restore()
      }
    }

    if (elapsed < durationMs && alive > 0) {
      window.requestAnimationFrame(tick)
    } else {
      cleanup()
    }
  }

  window.requestAnimationFrame(tick)
}

export function launchConfetti(): void {
  if (typeof window === 'undefined') return
  navigator.vibrate?.([20, 40, 30])
  launchConfettiCanvas()
}

export function celebrateWonBet(betId: string): boolean {
  if (typeof window === 'undefined') return false

  const celebrated = readCelebratedWinIds()
  if (celebrated.includes(betId)) {
    return false
  }

  celebrated.push(betId)
  saveCelebratedWinIds(celebrated)

  launchConfetti()
  return true
}
