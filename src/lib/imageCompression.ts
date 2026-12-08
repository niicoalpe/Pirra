export const MAX_IMAGE_INPUT_BYTES = 15 * 1024 * 1024 // 15 MB
export const PROOF_IMAGE_MAX_DIMENSION = 1200
export const AVATAR_IMAGE_MAX_DIMENSION = 512

const STORAGE_FRIENDLY_MIMES = new Set([
  'image/webp',
  'image/jpeg',
  'image/png',
])

export interface CompressedImage {
  file: File
  blob: Blob
  width: number
  height: number
  contentType: string
  extension: string
  wasCompressed: boolean
}

export interface CompressImageOptions {
  maxDimension: number
  quality?: number
  jpegFallbackQuality?: number
  targetMaxBytes?: number
  smallSkipBytes?: number
  maxInputBytes?: number
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  const kb = bytes / 1024
  if (kb < 1024) return `${kb.toFixed(0)} KB`
  return `${(kb / 1024).toFixed(1)} MB`
}

export function isLikelyImageFile(file: File): boolean {
  if (file.type && file.type.startsWith('image/')) {
    return true
  }
  if (!file.type) {
    return /\.(jpe?g|png|webp|gif|avif|bmp|heic|heif)$/i.test(file.name.trim())
  }
  return false
}

export function validateImageFileSize(
  file: File,
  maxBytes = MAX_IMAGE_INPUT_BYTES
): void {
  if (file.size > maxBytes) {
    const maxMb = Math.round(maxBytes / (1024 * 1024))
    throw new Error(
      `La imagen supera el límite de ${maxMb} MB (${formatFileSize(file.size)}). Elige otra más ligera.`
    )
  }
}

function inferExtension(mimeType: string, fileName: string): string {
  const normalizedMime = mimeType.toLowerCase().trim()
  if (normalizedMime === 'image/webp') return 'webp'
  if (normalizedMime === 'image/jpeg' || normalizedMime === 'image/jpg') {
    return 'jpg'
  }
  if (normalizedMime === 'image/png') return 'png'
  if (normalizedMime === 'image/gif') return 'gif'
  if (normalizedMime === 'image/avif') return 'avif'
  if (normalizedMime === 'image/heic') return 'heic'
  if (normalizedMime === 'image/heif') return 'heif'

  const match = fileName.trim().match(/\.([a-z0-9]{2,5})$/i)
  if (match) {
    const ext = match[1].toLowerCase()
    return ext === 'jpeg' ? 'jpg' : ext
  }

  return 'jpg'
}

function replaceFileExtension(fileName: string, nextExtension: string): string {
  const cleanExt = nextExtension.replace(/^\.+/, '').toLowerCase() || 'jpg'
  const base = fileName.trim().replace(/\.[^/.]+$/, '') || 'imagen'
  return `${base}.${cleanExt}`
}

function buildOriginalFallback(
  file: File,
  width = 0,
  height = 0
): CompressedImage {
  const contentType = file.type?.startsWith('image/')
    ? file.type
    : 'image/jpeg'
  const extension = inferExtension(contentType, file.name)

  return {
    file,
    blob: file,
    width,
    height,
    contentType,
    extension,
    wasCompressed: false,
  }
}

function loadImageElement(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file)
    const img = new Image()

    img.onload = () => {
      URL.revokeObjectURL(objectUrl)
      resolve(img)
    }

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl)
      reject(new Error('No se pudo decodificar la imagen seleccionada'))
    }

    img.src = objectUrl
  })
}

function canvasToBlobOrNull(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number
): Promise<Blob | null> {
  return new Promise((resolve) => {
    try {
      canvas.toBlob(
        (blob) => {
          resolve(blob)
        },
        mimeType,
        quality
      )
    } catch {
      resolve(null)
    }
  })
}

async function encodeCanvasWithWebpFallback(
  canvas: HTMLCanvasElement,
  webpQuality: number,
  jpegQuality: number,
  targetMaxBytes?: number
): Promise<{ blob: Blob; contentType: string; extension: string }> {
  // Intentar exportar primero a WebP; en navegadores sin soporte de codificación WebP,
  // canvas.toBlob devuelve null o cae silenciosamente a image/png.
  const initialWebp = await canvasToBlobOrNull(
    canvas,
    'image/webp',
    webpQuality
  )
  const supportsWebp =
    initialWebp !== null && initialWebp.type === 'image/webp'

  const contentType = supportsWebp ? 'image/webp' : 'image/jpeg'
  const extension = supportsWebp ? 'webp' : 'jpg'

  let bestBlob = supportsWebp
    ? initialWebp
    : await canvasToBlobOrNull(canvas, 'image/jpeg', jpegQuality)

  if (!bestBlob) {
    throw new Error('No se pudo exportar la imagen comprimida')
  }

  // Si buscamos un peso objetivo ligero (~100-250 KB) y la foto sigue pesada,
  // probamos hasta dos escalones suaves adicionales sin degradar en exceso.
  if (targetMaxBytes && bestBlob.size > targetMaxBytes) {
    const baseQuality = supportsWebp ? webpQuality : jpegQuality
    const adaptiveQualities = [
      Math.max(0.55, Number((baseQuality - 0.12).toFixed(2))),
      Math.max(0.55, Number((baseQuality - 0.24).toFixed(2))),
    ]

    for (const nextQuality of adaptiveQualities) {
      if (nextQuality >= baseQuality) continue
      const candidate = await canvasToBlobOrNull(
        canvas,
        contentType,
        nextQuality
      )
      if (!candidate || candidate.type !== contentType) break
      bestBlob = candidate
      if (bestBlob.size <= targetMaxBytes) {
        break
      }
    }
  }

  return { blob: bestBlob, contentType, extension }
}

async function decodeImageSource(file: File): Promise<{
  source: CanvasImageSource
  origWidth: number
  origHeight: number
  bitmapToClose: ImageBitmap | null
}> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file)
      return {
        source: bitmap,
        origWidth: bitmap.width,
        origHeight: bitmap.height,
        bitmapToClose: bitmap,
      }
    } catch {
      // Fallback a HTMLImageElement
    }
  }

  const img = await loadImageElement(file)
  return {
    source: img,
    origWidth: img.naturalWidth || img.width,
    origHeight: img.naturalHeight || img.height,
    bitmapToClose: null,
  }
}

/**
 * Redimensiona manteniendo proporción y comprime una imagen en cliente usando Canvas nativo
 * (WebP con fallback automático a JPEG ~0.8). Si la imagen ya es pequeña o falla la
 * compresión por un formato inusual, hace fallback seguro al archivo original.
 */
export async function compressImage(
  file: File,
  options: CompressImageOptions
): Promise<CompressedImage> {
  const {
    maxDimension,
    quality = 0.8,
    jpegFallbackQuality = 0.8,
    targetMaxBytes,
    smallSkipBytes = 120 * 1024,
    maxInputBytes = MAX_IMAGE_INPUT_BYTES,
  } = options

  validateImageFileSize(file, maxInputBytes)

  let bitmapToClose: ImageBitmap | null = null

  try {
    const decoded = await decodeImageSource(file)
    bitmapToClose = decoded.bitmapToClose
    const { source, origWidth, origHeight } = decoded

    if (origWidth <= 0 || origHeight <= 0) {
      return buildOriginalFallback(file)
    }

    const isWithinDimensions =
      origWidth <= maxDimension && origHeight <= maxDimension
    const isStorageFriendly = STORAGE_FRIENDLY_MIMES.has(
      file.type.toLowerCase()
    )

    // Si la imagen ya es pequeña, cabe en las dimensiones máximas y tiene formato compatible,
    // evitamos recomprimirla innecesariamente.
    if (isWithinDimensions && isStorageFriendly && file.size <= smallSkipBytes) {
      return buildOriginalFallback(file, origWidth, origHeight)
    }

    const scale = Math.min(1, maxDimension / Math.max(origWidth, origHeight))
    const targetWidth = Math.max(1, Math.round(origWidth * scale))
    const targetHeight = Math.max(1, Math.round(origHeight * scale))

    const canvas = document.createElement('canvas')
    canvas.width = targetWidth
    canvas.height = targetHeight

    const ctx = canvas.getContext('2d')
    if (!ctx) {
      return buildOriginalFallback(file, origWidth, origHeight)
    }

    ctx.fillStyle = '#09090b'
    ctx.fillRect(0, 0, targetWidth, targetHeight)
    ctx.drawImage(source, 0, 0, targetWidth, targetHeight)

    const encoded = await encodeCanvasWithWebpFallback(
      canvas,
      quality,
      jpegFallbackQuality,
      targetMaxBytes
    )

    // Si no hubo que redimensionar, el formato original ya es compatible con Storage
    // y el resultado comprimido pesara igual o más que el original, conservamos el original.
    if (
      isWithinDimensions &&
      isStorageFriendly &&
      encoded.blob.size >= file.size
    ) {
      return buildOriginalFallback(file, origWidth, origHeight)
    }

    const nextFileName = replaceFileExtension(file.name, encoded.extension)
    const compressedFile = new File([encoded.blob], nextFileName, {
      type: encoded.contentType,
      lastModified: Date.now(),
    })

    return {
      file: compressedFile,
      blob: encoded.blob,
      width: targetWidth,
      height: targetHeight,
      contentType: encoded.contentType,
      extension: encoded.extension,
      wasCompressed: true,
    }
  } catch {
    // Fallback seguro al archivo original si el navegador no sabe decodificar un formato raro
    return buildOriginalFallback(file)
  } finally {
    if (bitmapToClose) {
      bitmapToClose.close()
    }
  }
}

/**
 * Compresión para fotos de prueba de apuesta:
 * Máximo 1200px en el lado más largo, WebP (o JPEG ~0.8 de fallback), buscando ~100–250 KB.
 */
export async function compressProofImage(
  file: File,
  maxDimension = PROOF_IMAGE_MAX_DIMENSION,
  quality = 0.8
): Promise<CompressedImage> {
  return compressImage(file, {
    maxDimension,
    quality,
    jpegFallbackQuality: 0.8,
    targetMaxBytes: 250 * 1024,
    smallSkipBytes: 250 * 1024,
  })
}

/**
 * Compresión para fotos de avatar de perfil:
 * Máximo 512px en el lado más largo manteniendo proporción, WebP (o JPEG ~0.8 de fallback).
 */
export async function compressAvatarImage(
  file: File,
  maxDimension = AVATAR_IMAGE_MAX_DIMENSION,
  quality = 0.8
): Promise<CompressedImage> {
  return compressImage(file, {
    maxDimension,
    quality,
    jpegFallbackQuality: 0.8,
    targetMaxBytes: 140 * 1024,
    smallSkipBytes: 140 * 1024,
  })
}
