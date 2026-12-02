export interface CompressedImage {
  blob: Blob
  width: number
  height: number
  contentType: string
  extension: string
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
      reject(new Error('No se pudo leer la imagen seleccionada'))
    }

    img.src = objectUrl
  })
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('No se pudo comprimir la imagen'))
          return
        }
        resolve(blob)
      },
      mimeType,
      quality
    )
  })
}

/**
 * Redimensiona y comprime una imagen en cliente para que su lado mayor
 * no supere `maxDimension` px (por defecto 1080px), manteniendo la proporción.
 */
export async function compressProofImage(
  file: File,
  maxDimension = 1080,
  quality = 0.82
): Promise<CompressedImage> {
  if (!file.type.startsWith('image/')) {
    throw new Error('El archivo seleccionado debe ser una imagen')
  }

  let source: CanvasImageSource
  let origWidth: number
  let origHeight: number
  let bitmapToClose: ImageBitmap | null = null

  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file)
      bitmapToClose = bitmap
      source = bitmap
      origWidth = bitmap.width
      origHeight = bitmap.height
    } catch {
      const img = await loadImageElement(file)
      source = img
      origWidth = img.naturalWidth || img.width
      origHeight = img.naturalHeight || img.height
    }
  } else {
    const img = await loadImageElement(file)
    source = img
    origWidth = img.naturalWidth || img.width
    origHeight = img.naturalHeight || img.height
  }

  try {
    if (origWidth <= 0 || origHeight <= 0) {
      throw new Error('Dimensiones de imagen no válidas')
    }

    const scale = Math.min(1, maxDimension / Math.max(origWidth, origHeight))
    const targetWidth = Math.max(1, Math.round(origWidth * scale))
    const targetHeight = Math.max(1, Math.round(origHeight * scale))

    const canvas = document.createElement('canvas')
    canvas.width = targetWidth
    canvas.height = targetHeight

    const ctx = canvas.getContext('2d')
    if (!ctx) {
      throw new Error('No se pudo inicializar el lienzo para procesar la foto')
    }

    ctx.fillStyle = '#09090b'
    ctx.fillRect(0, 0, targetWidth, targetHeight)
    ctx.drawImage(source, 0, 0, targetWidth, targetHeight)

    const contentType = 'image/jpeg'
    const blob = await canvasToBlob(canvas, contentType, quality)

    return {
      blob,
      width: targetWidth,
      height: targetHeight,
      contentType,
      extension: 'jpg',
    }
  } finally {
    if (bitmapToClose) {
      bitmapToClose.close()
    }
  }
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  const kb = bytes / 1024
  if (kb < 1024) return `${kb.toFixed(0)} KB`
  return `${(kb / 1024).toFixed(1)} MB`
}
