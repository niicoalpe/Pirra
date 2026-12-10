import type { BetOption } from '../types/database'

export interface ResolvedBetStoryPayload {
  kind: 'resolved-bet'
  groupName: string
  title: string
  winnerLabel: string
  winnerOption: BetOption | null
  totalPot: number
  participantCount?: number
  winnerPercent?: number
  isDaily?: boolean
  creatorNickname?: string
  proofImageUrl?: string | null
}

export interface WeeklyPodiumStoryPayload {
  kind: 'weekly-podium'
  groupName: string
  weeklyStake: string
  leader: { nickname: string; balance: number } | null
  ruined: { nickname: string; balance: number } | null
  weekLabel?: string
  totalMembers?: number
  isTrip?: boolean
}

export type StoryCardPayload =
  | ResolvedBetStoryPayload
  | WeeklyPodiumStoryPayload

export type ShareStoryResult = 'shared' | 'downloaded' | 'cancelled'

const STORY_WIDTH = 1080
const STORY_HEIGHT = 1920
const FONT_FAMILY =
  'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.arcTo(x + w, y, x + w, y + h, radius)
  ctx.arcTo(x + w, y + h, x, y + h, radius)
  ctx.arcTo(x, y + h, x, y, radius)
  ctx.arcTo(x, y, x + w, y, radius)
  ctx.closePath()
}

function truncateLine(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string {
  if (ctx.measureText(text).width <= maxWidth) return text
  const ellipsis = '…'
  let truncated = text
  while (
    truncated.length > 1 &&
    ctx.measureText(truncated + ellipsis).width > maxWidth
  ) {
    truncated = truncated.slice(0, -1)
  }
  return truncated.trimEnd() + ellipsis
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const cleaned = text.replace(/\s+/g, ' ').trim()
  if (!cleaned) return ['']

  const words = cleaned.split(' ')
  const lines: string[] = []
  let currentLine = ''

  for (let i = 0; i < words.length; i++) {
    const word = words[i]
    const candidate = currentLine ? `${currentLine} ${word}` : word

    if (ctx.measureText(candidate).width <= maxWidth) {
      currentLine = candidate
      continue
    }

    if (currentLine) {
      lines.push(currentLine)
      currentLine = word
      if (lines.length === maxLines - 1) {
        const remaining = words.slice(i).join(' ')
        lines.push(truncateLine(ctx, remaining, maxWidth))
        return lines
      }
    } else {
      // Single very long word
      if (lines.length === maxLines - 1) {
        lines.push(truncateLine(ctx, words.slice(i).join(' '), maxWidth))
        return lines
      }
      let slice = word
      while (slice.length > 1 && ctx.measureText(slice).width > maxWidth) {
        slice = slice.slice(0, -1)
      }
      lines.push(slice)
      currentLine = word.slice(slice.length)
    }
  }

  if (currentLine) {
    lines.push(truncateLine(ctx, currentLine, maxWidth))
  }

  return lines.slice(0, maxLines)
}

function drawPill(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  text: string,
  options: {
    font: string
    textColor: string
    bgColor: string
    borderColor: string
    paddingX?: number
    height?: number
    maxWidth?: number
  }
): number {
  const paddingX = options.paddingX ?? 30
  const height = options.height ?? 58

  ctx.save()
  ctx.font = options.font
  const displayText = options.maxWidth
    ? truncateLine(ctx, text, options.maxWidth - paddingX * 2)
    : text
  const textWidth = ctx.measureText(displayText).width
  const width = Math.ceil(textWidth + paddingX * 2)

  drawRoundedRect(ctx, x, y, width, height, height / 2)
  ctx.fillStyle = options.bgColor
  ctx.fill()
  ctx.lineWidth = 2
  ctx.strokeStyle = options.borderColor
  ctx.stroke()

  ctx.fillStyle = options.textColor
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'left'
  ctx.fillText(displayText, x + paddingX, y + height / 2 + 1)
  ctx.restore()

  return width
}

function drawStoryBackground(
  ctx: CanvasRenderingContext2D,
  bottomGlowColor: string
) {
  // Base dark zinc-950
  ctx.fillStyle = '#09090b'
  ctx.fillRect(0, 0, STORY_WIDTH, STORY_HEIGHT)

  // Top-right electric lime glow
  const topGlow = ctx.createRadialGradient(
    STORY_WIDTH * 0.85,
    220,
    40,
    STORY_WIDTH * 0.85,
    220,
    780
  )
  topGlow.addColorStop(0, 'rgba(163, 230, 53, 0.22)')
  topGlow.addColorStop(0.5, 'rgba(163, 230, 53, 0.06)')
  topGlow.addColorStop(1, 'rgba(9, 9, 11, 0)')
  ctx.fillStyle = topGlow
  ctx.fillRect(0, 0, STORY_WIDTH, STORY_HEIGHT)

  // Bottom-left secondary glow
  const bottomGlow = ctx.createRadialGradient(
    STORY_WIDTH * 0.16,
    STORY_HEIGHT * 0.82,
    40,
    STORY_WIDTH * 0.16,
    STORY_HEIGHT * 0.82,
    740
  )
  bottomGlow.addColorStop(0, bottomGlowColor)
  bottomGlow.addColorStop(1, 'rgba(9, 9, 11, 0)')
  ctx.fillStyle = bottomGlow
  ctx.fillRect(0, 0, STORY_WIDTH, STORY_HEIGHT)

  // Subtle dot grid texture
  ctx.save()
  ctx.fillStyle = 'rgba(255, 255, 255, 0.035)'
  for (let gx = 48; gx < STORY_WIDTH; gx += 48) {
    for (let gy = 48; gy < STORY_HEIGHT; gy += 48) {
      ctx.beginPath()
      ctx.arc(gx, gy, 1.5, 0, Math.PI * 2)
      ctx.fill()
    }
  }
  ctx.restore()

  // Clean outer inset border
  ctx.save()
  drawRoundedRect(ctx, 36, 36, STORY_WIDTH - 72, STORY_HEIGHT - 72, 48)
  ctx.lineWidth = 2
  ctx.strokeStyle = 'rgba(163, 230, 53, 0.16)'
  ctx.stroke()
  ctx.restore()
}

function drawStoryHeader(
  ctx: CanvasRenderingContext2D,
  groupName: string,
  logoImage: HTMLImageElement | null = null
) {
  const topY = 96
  const leftX = 84

  // Logo badge
  ctx.save()
  ctx.shadowColor = 'rgba(163, 230, 53, 0.25)'
  ctx.shadowBlur = 24
  drawRoundedRect(ctx, leftX, topY, 84, 84, 22)
  ctx.fillStyle = '#09090b'
  ctx.fill()
  ctx.restore()

  if (logoImage) {
    ctx.save()
    drawRoundedRect(ctx, leftX, topY, 84, 84, 22)
    ctx.clip()
    ctx.drawImage(logoImage, leftX, topY, 84, 84)
    ctx.restore()
  } else {
    const scale = 84 / 512
    ctx.save()
    ctx.translate(leftX, topY)
    ctx.scale(scale, scale)

    drawRoundedRect(ctx, 16, 16, 480, 480, 96)
    ctx.lineWidth = 8
    ctx.strokeStyle = '#27272a'
    ctx.stroke()

    if (typeof Path2D !== 'undefined') {
      ctx.fillStyle = '#a3e635'
      ctx.fill(
        new Path2D(
          'M176 384V128h112c56 0 96 36 96 88s-40 88-96 88h-48v80h-64zm64-136h44c24 0 38-12 38-32s-14-32-38-32h-44v64z'
        )
      )
    } else {
      ctx.fillStyle = '#a3e635'
      ctx.font = `900 320px ${FONT_FAMILY}`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText('P', 256, 266)
    }

    ctx.beginPath()
    ctx.arc(364, 348, 28, 0, Math.PI * 2)
    ctx.fillStyle = '#f43f5e'
    ctx.fill()
    ctx.restore()
  }

  // PIRRA wordmark + tagline
  ctx.save()
  ctx.textAlign = 'left'
  ctx.textBaseline = 'top'
  ctx.fillStyle = '#fafafa'
  ctx.font = `900 38px ${FONT_FAMILY}`
  ctx.fillText('PIRRA', leftX + 106, topY + 8)

  ctx.fillStyle = '#71717a'
  ctx.font = `700 20px ${FONT_FAMILY}`
  ctx.fillText('EMPÍRRATE O PAGA', leftX + 106, topY + 54)
  ctx.restore()

  // Group name pill on right
  const cleanGroup = groupName.trim() || 'Mi Grupo'
  ctx.save()
  const pillFont = `700 24px ${FONT_FAMILY}`
  ctx.font = pillFont
  const maxPillWidth = 420
  const padX = 26
  const label = truncateLine(ctx, cleanGroup, maxPillWidth - padX * 2)
  const pillWidth = Math.ceil(ctx.measureText(label).width + padX * 2)
  const pillX = STORY_WIDTH - 84 - pillWidth
  const pillY = topY + 14

  drawRoundedRect(ctx, pillX, pillY, pillWidth, 56, 28)
  ctx.fillStyle = 'rgba(24, 24, 27, 0.92)'
  ctx.fill()
  ctx.lineWidth = 2
  ctx.strokeStyle = 'rgba(63, 63, 70, 0.9)'
  ctx.stroke()

  ctx.fillStyle = '#e4e4e7'
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'left'
  ctx.fillText(label, pillX + padX, pillY + 29)
  ctx.restore()
}

function drawStoryFooterWatermark(ctx: CanvasRenderingContext2D) {
  const dividerY = 1664
  const cleanHost =
    typeof window !== 'undefined' && window.location.host
      ? window.location.host
      : 'pirra.pages.dev'

  // Subtle gradient divider
  const lineGrad = ctx.createLinearGradient(84, dividerY, STORY_WIDTH - 84, dividerY)
  lineGrad.addColorStop(0, 'rgba(163, 230, 53, 0)')
  lineGrad.addColorStop(0.5, 'rgba(163, 230, 53, 0.45)')
  lineGrad.addColorStop(1, 'rgba(163, 230, 53, 0)')
  ctx.fillStyle = lineGrad
  ctx.fillRect(84, dividerY, STORY_WIDTH - 168, 2)

  // Watermark brand
  ctx.save()
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'

  // Large watermark wordmark
  ctx.fillStyle = '#a3e635'
  ctx.font = `900 50px ${FONT_FAMILY}`
  ctx.fillText('PIRRA', STORY_WIDTH / 2, 1724)

  // Prominent clean domain pill
  const hostFont = `800 28px ${FONT_FAMILY}`
  ctx.font = hostFont
  const hostPaddingX = 32
  const hostHeight = 52
  const hostText = truncateLine(ctx, cleanHost, STORY_WIDTH - 240)
  const hostWidth = Math.ceil(ctx.measureText(hostText).width + hostPaddingX * 2)
  const hostX = Math.round((STORY_WIDTH - hostWidth) / 2)
  const hostY = 1764

  drawRoundedRect(ctx, hostX, hostY, hostWidth, hostHeight, hostHeight / 2)
  ctx.fillStyle = 'rgba(163, 230, 53, 0.14)'
  ctx.fill()
  ctx.lineWidth = 2
  ctx.strokeStyle = 'rgba(163, 230, 53, 0.45)'
  ctx.stroke()

  ctx.fillStyle = '#ecfccb'
  ctx.fillText(hostText, STORY_WIDTH / 2, hostY + hostHeight / 2 + 1)

  ctx.fillStyle = '#71717a'
  ctx.font = `600 22px ${FONT_FAMILY}`
  ctx.fillText(
    'La timba de tu grupo · Sin dinero, con pique',
    STORY_WIDTH / 2,
    1846
  )
  ctx.restore()
}

function loadStoryImage(
  url: string,
  timeoutMs = 4500
): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (typeof Image === 'undefined') {
      resolve(null)
      return
    }

    const img = new Image()
    let settled = false

    const finish = (result: HTMLImageElement | null) => {
      if (settled) return
      settled = true
      window.clearTimeout(timerId)
      img.onload = null
      img.onerror = null
      resolve(result)
    }

    const timerId = window.setTimeout(() => {
      finish(null)
    }, timeoutMs)

    img.crossOrigin = 'anonymous'
    img.onload = () => {
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        finish(img)
      } else {
        finish(null)
      }
    }
    img.onerror = () => {
      finish(null)
    }

    try {
      img.src = url
    } catch {
      finish(null)
    }
  })
}

function computeCoverRect(
  imgWidth: number,
  imgHeight: number,
  x: number,
  y: number,
  w: number,
  h: number
): { drawX: number; drawY: number; drawW: number; drawH: number } {
  const imgRatio = imgWidth / imgHeight
  const boxRatio = w / h
  let drawW = w
  let drawH = h
  let drawX = x
  let drawY = y

  if (imgRatio > boxRatio) {
    drawH = h
    drawW = h * imgRatio
    drawX = x - (drawW - w) / 2
  } else {
    drawW = w
    drawH = w / imgRatio
    drawY = y - (drawH - h) / 2
  }

  return { drawX, drawY, drawW, drawH }
}

function drawBlurredCoverBackdrop(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number
) {
  const bleed = 28
  const targetX = x - bleed
  const targetY = y - bleed
  const targetW = w + bleed * 2
  const targetH = h + bleed * 2
  const { drawX, drawY, drawW, drawH } = computeCoverRect(
    img.naturalWidth,
    img.naturalHeight,
    targetX,
    targetY,
    targetW,
    targetH
  )

  // Two-pass offscreen downscale provides a smooth blurred backdrop even in
  // browsers/WebViews where ctx.filter is unsupported or ignored.
  let blurredBuffer: HTMLCanvasElement | null = null
  if (typeof document !== 'undefined') {
    try {
      const midW = 180
      const midH = Math.max(90, Math.round((midW * targetH) / targetW))
      const smallW = 44
      const smallH = Math.max(24, Math.round((smallW * targetH) / targetW))

      const midCanvas = document.createElement('canvas')
      midCanvas.width = midW
      midCanvas.height = midH
      const midCtx = midCanvas.getContext('2d')

      const smallCanvas = document.createElement('canvas')
      smallCanvas.width = smallW
      smallCanvas.height = smallH
      const smallCtx = smallCanvas.getContext('2d')

      if (midCtx && smallCtx) {
        midCtx.imageSmoothingEnabled = true
        midCtx.imageSmoothingQuality = 'high'
        const scaleX = midW / targetW
        const scaleY = midH / targetH
        midCtx.drawImage(
          img,
          (drawX - targetX) * scaleX,
          (drawY - targetY) * scaleY,
          drawW * scaleX,
          drawH * scaleY
        )

        smallCtx.imageSmoothingEnabled = true
        smallCtx.imageSmoothingQuality = 'high'
        smallCtx.drawImage(midCanvas, 0, 0, smallW, smallH)
        blurredBuffer = smallCanvas
      }
    } catch {
      blurredBuffer = null
    }
  }

  ctx.save()
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  const supportsCanvasFilter =
    'filter' in ctx && typeof ctx.filter === 'string'
  if (supportsCanvasFilter) {
    try {
      ctx.filter = blurredBuffer ? 'blur(18px)' : 'blur(28px)'
    } catch {
      // Ignore if browser rejects filter assignment
    }
  }

  if (blurredBuffer) {
    ctx.drawImage(blurredBuffer, targetX, targetY, targetW, targetH)
  } else {
    ctx.drawImage(img, drawX, drawY, drawW, drawH)
  }

  if (supportsCanvasFilter) {
    try {
      ctx.filter = 'none'
    } catch {
      // Ignore
    }
  }
  ctx.restore()

  // Darken backdrop so the foreground contain photo stands out crisply
  ctx.fillStyle = 'rgba(9, 9, 11, 0.54)'
  ctx.fillRect(x, y, w, h)

  const vignette = ctx.createLinearGradient(x, y, x, y + h)
  vignette.addColorStop(0, 'rgba(9, 9, 11, 0.44)')
  vignette.addColorStop(0.22, 'rgba(9, 9, 11, 0.08)')
  vignette.addColorStop(0.8, 'rgba(9, 9, 11, 0.08)')
  vignette.addColorStop(1, 'rgba(9, 9, 11, 0.36)')
  ctx.fillStyle = vignette
  ctx.fillRect(x, y, w, h)
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number
) {
  ctx.save()
  drawRoundedRect(ctx, x, y, w, h, radius)
  ctx.fillStyle = '#18181b'
  ctx.fill()
  ctx.clip()

  const { drawX, drawY, drawW, drawH } = computeCoverRect(
    img.naturalWidth,
    img.naturalHeight,
    x,
    y,
    w,
    h
  )

  ctx.drawImage(img, drawX, drawY, drawW, drawH)

  // Subtle top vignette so the badge stays crisp over bright photos
  const topScrim = ctx.createLinearGradient(x, y, x, y + 110)
  topScrim.addColorStop(0, 'rgba(9, 9, 11, 0.55)')
  topScrim.addColorStop(1, 'rgba(9, 9, 11, 0)')
  ctx.fillStyle = topScrim
  ctx.fillRect(x, y, w, 110)

  ctx.restore()

  // Clean outer border
  ctx.save()
  drawRoundedRect(ctx, x, y, w, h, radius)
  ctx.lineWidth = 2.5
  ctx.strokeStyle = 'rgba(163, 230, 53, 0.35)'
  ctx.stroke()
  ctx.restore()

  drawPill(ctx, x + 24, y + 24, '📸  PRUEBA DEL DELITO', {
    font: `800 20px ${FONT_FAMILY}`,
    textColor: '#f4f4f5',
    bgColor: 'rgba(9, 9, 11, 0.72)',
    borderColor: 'rgba(255, 255, 255, 0.22)',
    height: 44,
    paddingX: 20,
  })
}

function drawPortraitProofImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number
) {
  const badgeText = '📸  PRUEBA DEL DELITO'
  const badgeFont = `800 20px ${FONT_FAMILY}`
  const badgeHeight = 44
  const badgePaddingX = 20
  const badgeX = x + 22
  const badgeY = y + 18

  ctx.save()
  ctx.font = badgeFont
  const badgeWidth = Math.ceil(
    ctx.measureText(badgeText).width + badgePaddingX * 2
  )
  ctx.restore()

  ctx.save()
  drawRoundedRect(ctx, x, y, w, h, radius)
  ctx.fillStyle = '#18181b'
  ctx.fill()
  ctx.clip()

  drawBlurredCoverBackdrop(ctx, img, x, y, w, h)

  // Compute centered contain rect without ever letting the corner badge cover the main photo
  const padX = 28
  const padY = 22
  const availW = Math.max(160, w - padX * 2)
  const fullAvailH = Math.max(160, h - padY * 2)
  const fullScale = Math.min(
    availW / img.naturalWidth,
    fullAvailH / img.naturalHeight
  )
  let drawW = Math.round(img.naturalWidth * fullScale)
  let drawH = Math.round(img.naturalHeight * fullScale)
  let drawX = Math.round(x + (w - drawW) / 2)
  let drawY = Math.round(y + (h - drawH) / 2)

  const badgeSafeRight = badgeX + badgeWidth + 14
  const badgeSafeBottom = badgeY + badgeHeight + 14
  if (drawX < badgeSafeRight && drawY < badgeSafeBottom) {
    const safeTop = badgeSafeBottom
    const safeBottom = y + h - padY
    const safeAvailH = Math.max(160, safeBottom - safeTop)
    const safeScale = Math.min(
      availW / img.naturalWidth,
      safeAvailH / img.naturalHeight
    )
    drawW = Math.round(img.naturalWidth * safeScale)
    drawH = Math.round(img.naturalHeight * safeScale)
    drawX = Math.round(x + (w - drawW) / 2)
    drawY = Math.round(safeTop + (safeAvailH - drawH) / 2)
  }

  const innerRadius = 22

  // Elevation shadow behind the full contain photo
  ctx.save()
  ctx.shadowColor = 'rgba(0, 0, 0, 0.52)'
  ctx.shadowBlur = 28
  ctx.shadowOffsetY = 8
  drawRoundedRect(ctx, drawX, drawY, drawW, drawH, innerRadius)
  ctx.fillStyle = '#09090b'
  ctx.fill()
  ctx.restore()

  // Crisp full uncropped portrait photo with subtle rounded corners
  ctx.save()
  drawRoundedRect(ctx, drawX, drawY, drawW, drawH, innerRadius)
  ctx.clip()
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(img, drawX, drawY, drawW, drawH)
  ctx.restore()

  // Subtle inner frame border
  ctx.save()
  drawRoundedRect(ctx, drawX, drawY, drawW, drawH, innerRadius)
  ctx.lineWidth = 1.5
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)'
  ctx.stroke()
  ctx.restore()

  // Outer clip restore
  ctx.restore()

  // Clean outer border matching Story style
  ctx.save()
  drawRoundedRect(ctx, x, y, w, h, radius)
  ctx.lineWidth = 2.5
  ctx.strokeStyle = 'rgba(163, 230, 53, 0.35)'
  ctx.stroke()
  ctx.restore()

  drawPill(ctx, badgeX, badgeY, badgeText, {
    font: badgeFont,
    textColor: '#f4f4f5',
    bgColor: 'rgba(9, 9, 11, 0.78)',
    borderColor: 'rgba(255, 255, 255, 0.24)',
    height: badgeHeight,
    paddingX: badgePaddingX,
  })
}

function renderResolvedBetStory(
  ctx: CanvasRenderingContext2D,
  payload: ResolvedBetStoryPayload,
  proofImage: HTMLImageElement | null = null,
  logoImage: HTMLImageElement | null = null
) {
  const hasProof = Boolean(proofImage)
  const isPortraitProof = Boolean(
    proofImage && proofImage.naturalHeight > proofImage.naturalWidth
  )
  drawStoryBackground(ctx, 'rgba(163, 230, 53, 0.14)')
  drawStoryHeader(ctx, payload.groupName, logoImage)

  const contentX = 84
  const contentW = STORY_WIDTH - contentX * 2
  const eyebrowText = payload.isDaily
    ? '✨  APUESTA DEL DÍA · SENTENCIADA'
    : '✓  APUESTA SENTENCIADA'
  const hasParticipants =
    typeof payload.participantCount === 'number' && payload.participantCount > 0

  if (isPortraitProof && proofImage) {
    const headerSafeTop = 214
    const footerSafeBottom = 1630
    const usableSpan = footerSafeBottom - headerSafeTop

    const eyebrowH = 50
    const gapAfterEyebrow = 22

    const titleFontSize =
      payload.title.length > 85 ? 40 : payload.title.length > 48 ? 46 : 50
    const titleLineHeight = Math.round(titleFontSize * 1.18)
    ctx.save()
    ctx.font = `900 ${titleFontSize}px ${FONT_FAMILY}`
    const titleLines = wrapText(ctx, payload.title, contentW, 3)
    ctx.restore()
    const titleBlockH = titleLines.length * titleLineHeight

    const creatorBlockH = payload.creatorNickname ? 36 : 6

    const winnerFontSize = payload.winnerLabel.length > 36 ? 38 : 44
    const winnerLineHeight = Math.round(winnerFontSize * 1.18)
    ctx.save()
    ctx.font = `900 ${winnerFontSize}px ${FONT_FAMILY}`
    const winnerLines = wrapText(ctx, payload.winnerLabel, contentW - 104, 2)
    ctx.restore()
    const winnerCardH = 84 + winnerLines.length * winnerLineHeight + 28

    const potCardH = hasParticipants ? 196 : 168

    const baseGapBeforeWinner = 18
    const baseGapBeforeProof = 24
    const baseGapAfterProof = 24

    const fixedHeight =
      eyebrowH +
      gapAfterEyebrow +
      titleBlockH +
      creatorBlockH +
      baseGapBeforeWinner +
      winnerCardH +
      baseGapBeforeProof +
      baseGapAfterProof +
      potCardH

    const proofH = Math.min(780, Math.max(360, usableSpan - fixedHeight))
    const slack = Math.max(0, usableSpan - (fixedHeight + proofH))
    const extraGap = Math.min(10, Math.floor(slack / 5))
    const gapBeforeWinner = baseGapBeforeWinner + extraGap
    const gapBeforeProof = baseGapBeforeProof + extraGap
    const gapAfterProof = baseGapAfterProof + extraGap
    const remainingSlack = Math.max(0, slack - extraGap * 3)

    let cursorY = headerSafeTop + Math.floor(remainingSlack / 2)

    // Eyebrow badge
    drawPill(ctx, contentX, cursorY, eyebrowText, {
      font: `800 21px ${FONT_FAMILY}`,
      textColor: payload.isDaily ? '#fde68a' : '#bef264',
      bgColor: payload.isDaily
        ? 'rgba(251, 191, 36, 0.16)'
        : 'rgba(163, 230, 53, 0.14)',
      borderColor: payload.isDaily
        ? 'rgba(251, 191, 36, 0.42)'
        : 'rgba(163, 230, 53, 0.4)',
      height: eyebrowH,
      paddingX: 24,
    })
    cursorY += eyebrowH + gapAfterEyebrow

    // Bet Title
    ctx.save()
    ctx.font = `900 ${titleFontSize}px ${FONT_FAMILY}`
    ctx.fillStyle = '#fafafa'
    ctx.textAlign = 'left'
    ctx.textBaseline = 'top'
    for (const line of titleLines) {
      ctx.fillText(line, contentX, cursorY)
      cursorY += titleLineHeight
    }
    ctx.restore()

    if (payload.creatorNickname) {
      cursorY += 6
      ctx.save()
      ctx.font = `600 23px ${FONT_FAMILY}`
      ctx.fillStyle = '#a1a1aa'
      ctx.textAlign = 'left'
      ctx.textBaseline = 'top'
      ctx.fillText(`Propuesta por @${payload.creatorNickname}`, contentX, cursorY)
      ctx.restore()
      cursorY += 30
    } else {
      cursorY += 6
    }

    // Hero Winner Card
    cursorY += gapBeforeWinner
    ctx.save()
    ctx.shadowColor = 'rgba(163, 230, 53, 0.22)'
    ctx.shadowBlur = 40
    drawRoundedRect(ctx, contentX, cursorY, contentW, winnerCardH, 34)
    const winnerGrad = ctx.createLinearGradient(
      contentX,
      cursorY,
      contentX + contentW,
      cursorY + winnerCardH
    )
    winnerGrad.addColorStop(0, 'rgba(163, 230, 53, 0.20)')
    winnerGrad.addColorStop(0.55, 'rgba(24, 24, 27, 0.96)')
    winnerGrad.addColorStop(1, 'rgba(16, 185, 129, 0.14)')
    ctx.fillStyle = winnerGrad
    ctx.fill()
    ctx.restore()

    ctx.save()
    drawRoundedRect(ctx, contentX, cursorY, contentW, winnerCardH, 34)
    ctx.lineWidth = 3
    ctx.strokeStyle = 'rgba(163, 230, 53, 0.6)'
    ctx.stroke()
    ctx.restore()

    const winnerLabelText = payload.winnerOption
      ? `🏆  OPCIÓN GANADORA (${payload.winnerOption})`
      : '🏆  OPCIÓN GANADORA'
    ctx.save()
    ctx.font = `900 22px ${FONT_FAMILY}`
    ctx.fillStyle = '#a3e635'
    ctx.textAlign = 'left'
    ctx.textBaseline = 'top'
    ctx.fillText(winnerLabelText, contentX + 48, cursorY + 30)
    ctx.restore()

    if (
      typeof payload.winnerPercent === 'number' &&
      payload.winnerPercent > 0
    ) {
      const pctText = `${payload.winnerPercent}% del bote`
      ctx.save()
      ctx.font = `800 21px ${FONT_FAMILY}`
      const pctW = Math.ceil(ctx.measureText(pctText).width + 42)
      ctx.restore()
      drawPill(ctx, contentX + contentW - 48 - pctW, cursorY + 21, pctText, {
        font: `800 21px ${FONT_FAMILY}`,
        textColor: '#09090b',
        bgColor: '#a3e635',
        borderColor: '#a3e635',
        height: 42,
        paddingX: 21,
      })
    }

    ctx.save()
    ctx.font = `900 ${winnerFontSize}px ${FONT_FAMILY}`
    ctx.fillStyle = '#ecfccb'
    ctx.textAlign = 'left'
    ctx.textBaseline = 'top'
    let winnerTextY = cursorY + 84
    for (const line of winnerLines) {
      ctx.fillText(line, contentX + 48, winnerTextY)
      winnerTextY += winnerLineHeight
    }
    ctx.restore()

    cursorY += winnerCardH + gapBeforeProof

    // Tall Portrait Proof Container (blurred darkened cover backdrop + full contain foreground)
    drawPortraitProofImage(
      ctx,
      proofImage,
      contentX,
      cursorY,
      contentW,
      proofH,
      36
    )
    cursorY += proofH + gapAfterProof

    // Total Pot Card
    ctx.save()
    drawRoundedRect(ctx, contentX, cursorY, contentW, potCardH, 34)
    ctx.fillStyle = 'rgba(24, 24, 27, 0.92)'
    ctx.fill()
    ctx.lineWidth = 2
    ctx.strokeStyle = 'rgba(63, 63, 70, 0.85)'
    ctx.stroke()

    const barInsetY = 28
    drawRoundedRect(
      ctx,
      contentX + 28,
      cursorY + barInsetY,
      10,
      potCardH - barInsetY * 2,
      5
    )
    ctx.fillStyle = '#a3e635'
    ctx.fill()

    ctx.textAlign = 'left'
    ctx.textBaseline = 'top'
    ctx.fillStyle = '#a1a1aa'
    ctx.font = `800 22px ${FONT_FAMILY}`
    ctx.fillText(
      'BOTE TOTAL EN JUEGO',
      contentX + 68,
      cursorY + (hasParticipants ? 28 : 30)
    )

    ctx.fillStyle = '#a3e635'
    ctx.font = `900 66px ${FONT_FAMILY}`
    ctx.fillText(
      `${payload.totalPot.toLocaleString('es-ES')} 🪙`,
      contentX + 68,
      cursorY + (hasParticipants ? 64 : 68)
    )

    if (hasParticipants) {
      const label =
        payload.participantCount === 1
          ? '1 colega se empirró'
          : `${payload.participantCount} colegas se empirraron`
      ctx.fillStyle = '#d4d4d8'
      ctx.font = `600 23px ${FONT_FAMILY}`
      ctx.fillText(`👥  ${label}`, contentX + 68, cursorY + 146)
    }
    ctx.restore()

    drawStoryFooterWatermark(ctx)
    return
  }

  let cursorY = hasProof ? 228 : 264

  // Eyebrow badge
  drawPill(ctx, contentX, cursorY, eyebrowText, {
    font: `800 ${hasProof ? 22 : 24}px ${FONT_FAMILY}`,
    textColor: payload.isDaily ? '#fde68a' : '#bef264',
    bgColor: payload.isDaily
      ? 'rgba(251, 191, 36, 0.16)'
      : 'rgba(163, 230, 53, 0.14)',
    borderColor: payload.isDaily
      ? 'rgba(251, 191, 36, 0.42)'
      : 'rgba(163, 230, 53, 0.4)',
    height: hasProof ? 54 : 60,
    paddingX: hasProof ? 26 : 30,
  })
  cursorY += hasProof ? 82 : 102

  // Bet Title
  const titleFontSize = hasProof
    ? payload.title.length > 85
      ? 42
      : payload.title.length > 48
        ? 48
        : 54
    : payload.title.length > 85
      ? 48
      : payload.title.length > 48
        ? 56
        : 66
  const titleLineHeight = Math.round(titleFontSize * (hasProof ? 1.2 : 1.24))
  ctx.save()
  ctx.font = `900 ${titleFontSize}px ${FONT_FAMILY}`
  ctx.fillStyle = '#fafafa'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'top'

  const titleLines = wrapText(ctx, payload.title, contentW, hasProof ? 3 : 4)
  for (const line of titleLines) {
    ctx.fillText(line, contentX, cursorY)
    cursorY += titleLineHeight
  }
  ctx.restore()

  if (payload.creatorNickname) {
    cursorY += hasProof ? 8 : 12
    ctx.save()
    ctx.font = `600 ${hasProof ? 24 : 26}px ${FONT_FAMILY}`
    ctx.fillStyle = '#a1a1aa'
    ctx.textAlign = 'left'
    ctx.textBaseline = 'top'
    ctx.fillText(`Propuesta por @${payload.creatorNickname}`, contentX, cursorY)
    ctx.restore()
    cursorY += hasProof ? 42 : 54
  } else {
    cursorY += hasProof ? 18 : 28
  }

  // Hero Winner Card
  cursorY = hasProof ? cursorY + 20 : Math.max(cursorY + 24, 690)
  const winnerFontSize = hasProof
    ? payload.winnerLabel.length > 36
      ? 40
      : 48
    : payload.winnerLabel.length > 36
      ? 48
      : 58
  const winnerLineHeight = Math.round(winnerFontSize * (hasProof ? 1.2 : 1.22))

  ctx.save()
  ctx.font = `900 ${winnerFontSize}px ${FONT_FAMILY}`
  const winnerLines = wrapText(
    ctx,
    payload.winnerLabel,
    contentW - 104,
    hasProof ? 2 : 3
  )
  ctx.restore()

  const winnerCardH = hasProof
    ? 106 + winnerLines.length * winnerLineHeight + 34
    : 152 + winnerLines.length * winnerLineHeight + 52

  ctx.save()
  ctx.shadowColor = 'rgba(163, 230, 53, 0.22)'
  ctx.shadowBlur = 44
  drawRoundedRect(ctx, contentX, cursorY, contentW, winnerCardH, hasProof ? 36 : 40)
  const winnerGrad = ctx.createLinearGradient(
    contentX,
    cursorY,
    contentX + contentW,
    cursorY + winnerCardH
  )
  winnerGrad.addColorStop(0, 'rgba(163, 230, 53, 0.20)')
  winnerGrad.addColorStop(0.55, 'rgba(24, 24, 27, 0.96)')
  winnerGrad.addColorStop(1, 'rgba(16, 185, 129, 0.14)')
  ctx.fillStyle = winnerGrad
  ctx.fill()
  ctx.restore()

  ctx.save()
  drawRoundedRect(ctx, contentX, cursorY, contentW, winnerCardH, hasProof ? 36 : 40)
  ctx.lineWidth = 3
  ctx.strokeStyle = 'rgba(163, 230, 53, 0.6)'
  ctx.stroke()
  ctx.restore()

  // Winner card header row
  const winnerLabelText = payload.winnerOption
    ? `🏆  OPCIÓN GANADORA (${payload.winnerOption})`
    : '🏆  OPCIÓN GANADORA'
  ctx.save()
  ctx.font = `900 ${hasProof ? 24 : 26}px ${FONT_FAMILY}`
  ctx.fillStyle = '#a3e635'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'top'
  ctx.fillText(winnerLabelText, contentX + 52, cursorY + (hasProof ? 36 : 48))
  ctx.restore()

  if (
    typeof payload.winnerPercent === 'number' &&
    payload.winnerPercent > 0
  ) {
    const pctText = `${payload.winnerPercent}% del bote`
    ctx.save()
    ctx.font = `800 ${hasProof ? 22 : 24}px ${FONT_FAMILY}`
    const pctW = Math.ceil(ctx.measureText(pctText).width + 44)
    ctx.restore()
    drawPill(
      ctx,
      contentX + contentW - 52 - pctW,
      cursorY + (hasProof ? 26 : 34),
      pctText,
      {
        font: `800 ${hasProof ? 22 : 24}px ${FONT_FAMILY}`,
        textColor: '#09090b',
        bgColor: '#a3e635',
        borderColor: '#a3e635',
        height: hasProof ? 44 : 50,
        paddingX: 22,
      }
    )
  }

  // Winner text lines
  ctx.save()
  ctx.font = `900 ${winnerFontSize}px ${FONT_FAMILY}`
  ctx.fillStyle = '#ecfccb'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'top'
  let winnerTextY = cursorY + (hasProof ? 94 : 118)
  for (const line of winnerLines) {
    ctx.fillText(line, contentX + 52, winnerTextY)
    winnerTextY += winnerLineHeight
  }
  ctx.restore()

  cursorY += winnerCardH + (hasProof ? 28 : 40)

  const potCardH = hasProof ? 216 : 264

  // Embedded Proof Image Frame (if available and loaded)
  if (proofImage) {
    const footerSafeBottom = 1624
    const maxProofH = footerSafeBottom - potCardH - 28 - cursorY
    const proofH = Math.min(540, Math.max(260, maxProofH))
    drawCoverImage(ctx, proofImage, contentX, cursorY, contentW, proofH, 36)
    cursorY += proofH + 28
  }

  // Total Pot Card
  ctx.save()
  drawRoundedRect(ctx, contentX, cursorY, contentW, potCardH, 36)
  ctx.fillStyle = 'rgba(24, 24, 27, 0.92)'
  ctx.fill()
  ctx.lineWidth = 2
  ctx.strokeStyle = 'rgba(63, 63, 70, 0.85)'
  ctx.stroke()

  // Left lime accent bar
  const barInsetY = hasProof ? 34 : 44
  drawRoundedRect(
    ctx,
    contentX + 28,
    cursorY + barInsetY,
    10,
    potCardH - barInsetY * 2,
    5
  )
  ctx.fillStyle = '#a3e635'
  ctx.fill()

  ctx.textAlign = 'left'
  ctx.textBaseline = 'top'
  ctx.fillStyle = '#a1a1aa'
  ctx.font = `800 ${hasProof ? 24 : 26}px ${FONT_FAMILY}`
  ctx.fillText('BOTE TOTAL EN JUEGO', contentX + 68, cursorY + (hasProof ? 34 : 48))

  ctx.fillStyle = '#a3e635'
  ctx.font = `900 ${hasProof ? 72 : 84}px ${FONT_FAMILY}`
  ctx.fillText(
    `${payload.totalPot.toLocaleString('es-ES')} 🪙`,
    contentX + 68,
    cursorY + (hasProof ? 76 : 100)
  )

  if (typeof payload.participantCount === 'number' && payload.participantCount > 0) {
    const label =
      payload.participantCount === 1
        ? '1 colega se empirró'
        : `${payload.participantCount} colegas se empirraron`
    ctx.fillStyle = '#d4d4d8'
    ctx.font = `600 ${hasProof ? 24 : 26}px ${FONT_FAMILY}`
    ctx.fillText(`👥  ${label}`, contentX + 68, cursorY + (hasProof ? 162 : 204))
  }
  ctx.restore()

  drawStoryFooterWatermark(ctx)
}

function renderWeeklyPodiumStory(
  ctx: CanvasRenderingContext2D,
  payload: WeeklyPodiumStoryPayload,
  logoImage: HTMLImageElement | null = null
) {
  drawStoryBackground(ctx, 'rgba(244, 63, 94, 0.16)')
  drawStoryHeader(ctx, payload.groupName, logoImage)

  const contentX = 84
  const contentW = STORY_WIDTH - contentX * 2
  let cursorY = 248

  // Eyebrow badge
  const eyebrow = payload.weekLabel
    ? `🏆  ${payload.weekLabel.toUpperCase()}`
    : '🏆  PODIO SEMANAL'
  drawPill(ctx, contentX, cursorY, eyebrow, {
    font: `800 24px ${FONT_FAMILY}`,
    textColor: '#bef264',
    bgColor: 'rgba(163, 230, 53, 0.14)',
    borderColor: 'rgba(163, 230, 53, 0.4)',
    height: 58,
    paddingX: 28,
  })
  cursorY += 88

  // Headline
  ctx.save()
  ctx.font = `900 60px ${FONT_FAMILY}`
  ctx.fillStyle = '#fafafa'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'top'
  const headlineLines = wrapText(ctx, payload.groupName, contentW, 2)
  for (const line of headlineLines) {
    ctx.fillText(line, contentX, cursorY)
    cursorY += 72
  }
  ctx.restore()

  cursorY += 28

  // 1. 👑 LÍDER Card
  const leaderCardH = 310
  ctx.save()
  ctx.shadowColor = 'rgba(163, 230, 53, 0.22)'
  ctx.shadowBlur = 40
  drawRoundedRect(ctx, contentX, cursorY, contentW, leaderCardH, 38)
  const leaderGrad = ctx.createLinearGradient(
    contentX,
    cursorY,
    contentX + contentW,
    cursorY + leaderCardH
  )
  leaderGrad.addColorStop(0, 'rgba(163, 230, 53, 0.20)')
  leaderGrad.addColorStop(0.55, 'rgba(24, 24, 27, 0.96)')
  leaderGrad.addColorStop(1, 'rgba(251, 191, 36, 0.14)')
  ctx.fillStyle = leaderGrad
  ctx.fill()
  ctx.restore()

  ctx.save()
  drawRoundedRect(ctx, contentX, cursorY, contentW, leaderCardH, 38)
  ctx.lineWidth = 3
  ctx.strokeStyle = 'rgba(163, 230, 53, 0.6)'
  ctx.stroke()
  ctx.restore()

  drawPill(ctx, contentX + 46, cursorY + 40, '👑  CAPO', {
    font: `900 24px ${FONT_FAMILY}`,
    textColor: '#09090b',
    bgColor: '#a3e635',
    borderColor: '#a3e635',
    height: 50,
    paddingX: 24,
  })

  ctx.save()
  ctx.textAlign = 'left'
  ctx.textBaseline = 'top'
  if (payload.leader) {
    ctx.font = `900 62px ${FONT_FAMILY}`
    ctx.fillStyle = '#fafafa'
    ctx.fillText(
      truncateLine(ctx, `@${payload.leader.nickname}`, contentW - 92),
      contentX + 46,
      cursorY + 114
    )

    ctx.font = `900 54px ${FONT_FAMILY}`
    ctx.fillStyle = '#a3e635'
    ctx.fillText(
      `${payload.leader.balance.toLocaleString('es-ES')} 🪙`,
      contentX + 46,
      cursorY + 206
    )
  } else {
    ctx.font = `700 38px ${FONT_FAMILY}`
    ctx.fillStyle = '#a1a1aa'
    ctx.fillText('Sin capo todavía', contentX + 46, cursorY + 144)
  }
  ctx.restore()

  cursorY += leaderCardH + 34

  // 2. 💀 ARRUINADO Card
  const ruinedCardH = 310
  ctx.save()
  ctx.shadowColor = 'rgba(244, 63, 94, 0.18)'
  ctx.shadowBlur = 36
  drawRoundedRect(ctx, contentX, cursorY, contentW, ruinedCardH, 38)
  const ruinedGrad = ctx.createLinearGradient(
    contentX,
    cursorY,
    contentX + contentW,
    cursorY + ruinedCardH
  )
  ruinedGrad.addColorStop(0, 'rgba(244, 63, 94, 0.18)')
  ruinedGrad.addColorStop(0.65, 'rgba(24, 24, 27, 0.96)')
  ruinedGrad.addColorStop(1, 'rgba(24, 24, 27, 0.98)')
  ctx.fillStyle = ruinedGrad
  ctx.fill()
  ctx.restore()

  ctx.save()
  drawRoundedRect(ctx, contentX, cursorY, contentW, ruinedCardH, 38)
  ctx.lineWidth = 3
  ctx.strokeStyle = 'rgba(244, 63, 94, 0.5)'
  ctx.stroke()
  ctx.restore()

  drawPill(ctx, contentX + 46, cursorY + 40, '🍺  PAGA-RONDAS', {
    font: `900 24px ${FONT_FAMILY}`,
    textColor: '#ffe4e6',
    bgColor: 'rgba(244, 63, 94, 0.25)',
    borderColor: 'rgba(244, 63, 94, 0.6)',
    height: 50,
    paddingX: 24,
  })

  ctx.save()
  ctx.textAlign = 'left'
  ctx.textBaseline = 'top'
  if (payload.ruined) {
    ctx.font = `900 60px ${FONT_FAMILY}`
    ctx.fillStyle = '#fafafa'
    ctx.fillText(
      truncateLine(ctx, `@${payload.ruined.nickname}`, contentW - 92),
      contentX + 46,
      cursorY + 114
    )

    ctx.font = `900 52px ${FONT_FAMILY}`
    ctx.fillStyle = '#fb7185'
    ctx.fillText(
      `${payload.ruined.balance.toLocaleString('es-ES')} 🪙`,
      contentX + 46,
      cursorY + 206
    )
  } else {
    ctx.font = `700 36px ${FONT_FAMILY}`
    ctx.fillStyle = '#a1a1aa'
    ctx.fillText(
      'Falta otro colega para el duelo',
      contentX + 46,
      cursorY + 144
    )
  }
  ctx.restore()

  cursorY += ruinedCardH + 38

  // 3. 🤝 EL PACTO SEMANAL Card
  const stakeFontSize = payload.weeklyStake.length > 62 ? 36 : 42
  const stakeLineHeight = Math.round(stakeFontSize * 1.28)
  ctx.save()
  ctx.font = `800 ${stakeFontSize}px ${FONT_FAMILY}`
  const stakeLines = wrapText(ctx, payload.weeklyStake, contentW - 116, 3)
  ctx.restore()

  const stakeCardH = Math.max(
    230,
    134 + stakeLines.length * stakeLineHeight + 48
  )

  ctx.save()
  drawRoundedRect(ctx, contentX, cursorY, contentW, stakeCardH, 36)
  ctx.fillStyle = 'rgba(24, 24, 27, 0.94)'
  ctx.fill()
  ctx.lineWidth = 2
  ctx.strokeStyle = 'rgba(163, 230, 53, 0.3)'
  ctx.stroke()

  // Left lime accent bar
  drawRoundedRect(ctx, contentX + 28, cursorY + 40, 10, stakeCardH - 80, 5)
  ctx.fillStyle = '#a3e635'
  ctx.fill()

  ctx.textAlign = 'left'
  ctx.textBaseline = 'top'
  ctx.font = `900 24px ${FONT_FAMILY}`
  ctx.fillStyle = '#a3e635'
  ctx.fillText(
    payload.isTrip
      ? '🤝  LA SENTENCIA DEL VIAJE'
      : '🤝  LA SENTENCIA DE ESTA SEMANA',
    contentX + 68,
    cursorY + 46
  )

  ctx.font = `800 ${stakeFontSize}px ${FONT_FAMILY}`
  ctx.fillStyle = '#f4f4f5'
  let stakeY = cursorY + 102
  for (const line of stakeLines) {
    ctx.fillText(line, contentX + 68, stakeY)
    stakeY += stakeLineHeight
  }
  ctx.restore()

  drawStoryFooterWatermark(ctx)
}

function slugify(value: string): string {
  const cleaned = value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32)
  return cleaned || 'story'
}

export async function generateStoryCardPng(payload: StoryCardPayload): Promise<{
  blob: Blob
  fileName: string
  title: string
  text: string
}> {
  const canvas = document.createElement('canvas')
  canvas.width = STORY_WIDTH
  canvas.height = STORY_HEIGHT

  const ctx = canvas.getContext('2d')
  if (!ctx) {
    throw new Error('No se pudo inicializar el lienzo para generar la imagen')
  }

  const exportCanvasBlob = (targetCanvas: HTMLCanvasElement) =>
    new Promise<Blob>((resolve, reject) => {
      try {
        targetCanvas.toBlob(
          (result) => {
            if (result) {
              resolve(result)
            } else {
              reject(new Error('No se pudo exportar la tarjeta en formato PNG'))
            }
          },
          'image/png',
          1
        )
      } catch (err) {
        reject(err)
      }
    })

  let blob: Blob
  if (payload.kind === 'resolved-bet') {
    const [logoImage, proofImage] = await Promise.all([
      loadStoryImage('/pwa-192x192.png', 1500),
      payload.proofImageUrl
        ? loadStoryImage(payload.proofImageUrl)
        : Promise.resolve(null),
    ])
    renderResolvedBetStory(ctx, payload, proofImage, logoImage)
    try {
      blob = await exportCanvasBlob(canvas)
    } catch {
      // Fallback silencioso sin foto si el canvas quedó marcado por CORS
      const fallbackCanvas = document.createElement('canvas')
      fallbackCanvas.width = STORY_WIDTH
      fallbackCanvas.height = STORY_HEIGHT
      const fallbackCtx = fallbackCanvas.getContext('2d')
      if (!fallbackCtx) {
        throw new Error('No se pudo exportar la tarjeta en formato PNG')
      }
      renderResolvedBetStory(fallbackCtx, payload, null, logoImage)
      blob = await exportCanvasBlob(fallbackCanvas)
    }
  } else {
    const logoImage = await loadStoryImage('/pwa-192x192.png', 1500)
    renderWeeklyPodiumStory(ctx, payload, logoImage)
    blob = await exportCanvasBlob(canvas)
  }

  if (payload.kind === 'resolved-bet') {
    return {
      blob,
      fileName: `pirra-apuesta-${slugify(payload.title)}.png`,
      title: `Pirra · ${payload.title}`,
      text: `🏆 Ganó "${payload.winnerLabel}" con un bote de ${payload.totalPot.toLocaleString('es-ES')} 🪙 en Pirra`,
    }
  }

  const podiumKindLabel = payload.isTrip ? 'Podio del viaje' : 'Podio semanal'
  return {
    blob,
    fileName: `pirra-podio-${slugify(payload.groupName)}.png`,
    title: `Pirra · ${podiumKindLabel} de ${payload.groupName}`,
    text: `🏆 ${podiumKindLabel} de ${payload.groupName} en Pirra · Pacto: ${payload.weeklyStake}`,
  }
}

function triggerPngDownload(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  link.rel = 'noopener'
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export async function shareOrDownloadStoryCard(
  payload: StoryCardPayload
): Promise<ShareStoryResult> {
  const { blob, fileName, title, text } = await generateStoryCardPng(payload)
  const file = new File([blob], fileName, { type: 'image/png' })

  if (
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function'
  ) {
    const canShareFiles =
      typeof navigator.canShare === 'function'
        ? navigator.canShare({ files: [file] })
        : false

    if (canShareFiles) {
      try {
        await navigator.share({
          files: [file],
          title,
          text,
        })
        return 'shared'
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return 'cancelled'
        }
        // Fallback to PNG download if native share fails unexpectedly
      }
    }
  }

  triggerPngDownload(blob, fileName)
  return 'downloaded'
}
