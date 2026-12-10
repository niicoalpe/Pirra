const GSI_SCRIPT_SRC = 'https://accounts.google.com/gsi/client'

export interface GoogleCredentialResponse {
  credential: string
  select_by?: string
  clientId?: string
}

export interface GoogleIdConfiguration {
  client_id: string
  callback: (response: GoogleCredentialResponse) => void
  nonce?: string
  auto_select?: boolean
  cancel_on_tap_outside?: boolean
  context?: 'signin' | 'signup' | 'use'
  itp_support?: boolean
  login_uri?: string
  ux_mode?: 'popup' | 'redirect'
  use_fedcm_for_prompt?: boolean
  use_fedcm_for_button?: boolean
}

export interface GoogleGsiButtonConfiguration {
  type?: 'standard' | 'icon'
  theme?: 'outline' | 'filled_blue' | 'filled_black'
  size?: 'large' | 'medium' | 'small'
  text?: 'signin_with' | 'signup_with' | 'continue_with' | 'signin'
  shape?: 'rectangular' | 'pill' | 'circle' | 'square'
  logo_alignment?: 'left' | 'center'
  width?: number
  locale?: string
  click_listener?: () => void
}

export interface GooglePromptMomentNotification {
  isDisplayMoment: () => boolean
  isDisplayed: () => boolean
  isNotDisplayed: () => boolean
  getNotDisplayedReason: () => string
  isSkippedMoment: () => boolean
  getSkippedReason: () => string
  isDismissedMoment: () => boolean
  getDismissedReason: () => string
  getMomentType: () => string
}

export interface GoogleAccountsId {
  initialize: (config: GoogleIdConfiguration) => void
  renderButton: (
    parent: HTMLElement,
    options: GoogleGsiButtonConfiguration
  ) => void
  prompt: (
    momentListener?: (notification: GooglePromptMomentNotification) => void
  ) => void
  disableAutoSelect: () => void
  cancel: () => void
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: GoogleAccountsId
      }
    }
  }
}

const rawGoogleClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID

export const googleClientId: string | null =
  typeof rawGoogleClientId === 'string' && rawGoogleClientId.trim().length > 0
    ? rawGoogleClientId.trim()
    : null

export const isGoogleAuthConfigured = Boolean(googleClientId)

let gsiLoadPromise: Promise<GoogleAccountsId> | null = null

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

/**
 * Genera un `rawNonce` criptográficamente seguro y su hash SHA-256 en hexadecimal (`hashedNonce`).
 * GIS recibe `hashedNonce` y Supabase `signInWithIdToken` valida contra `rawNonce`.
 */
export async function generateGoogleNoncePair(): Promise<{
  rawNonce: string
  hashedNonce: string
}> {
  if (!globalThis.crypto?.getRandomValues || !globalThis.crypto?.subtle) {
    throw new Error('Web Crypto API no disponible en este navegador.')
  }

  const randomBytes = new Uint8Array(32)
  globalThis.crypto.getRandomValues(randomBytes)
  const rawNonce = bytesToHex(randomBytes)

  const encodedNonce = new TextEncoder().encode(rawNonce)
  const digestBuffer = await globalThis.crypto.subtle.digest(
    'SHA-256',
    encodedNonce
  )
  const hashedNonce = bytesToHex(new Uint8Array(digestBuffer))

  return { rawNonce, hashedNonce }
}

/**
 * Carga de forma asíncrona y segura `https://accounts.google.com/gsi/client`
 * deduplicando llamadas concurrentes y devolviendo `window.google.accounts.id`.
 */
export function loadGoogleIdentityScript(): Promise<GoogleAccountsId> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.reject(
      new Error('Google Identity Services requiere un entorno de navegador.')
    )
  }

  const existingApi = window.google?.accounts?.id
  if (existingApi) {
    return Promise.resolve(existingApi)
  }

  if (gsiLoadPromise) {
    return gsiLoadPromise
  }

  gsiLoadPromise = new Promise<GoogleAccountsId>((resolve, reject) => {
    const fail = (message: string) => {
      gsiLoadPromise = null
      reject(new Error(message))
    }

    const resolveApi = () => {
      const api = window.google?.accounts?.id
      if (api) {
        resolve(api)
      } else {
        fail('Google Identity Services no se inicializó correctamente.')
      }
    }

    const existingScript = document.querySelector<HTMLScriptElement>(
      `script[src="${GSI_SCRIPT_SRC}"]`
    )

    if (existingScript) {
      if (existingScript.dataset.gsiLoaded === 'true') {
        resolveApi()
        return
      }
      existingScript.addEventListener('load', resolveApi, { once: true })
      existingScript.addEventListener(
        'error',
        () => {
          existingScript.remove()
          fail('No se pudo cargar el script de Google Identity Services.')
        },
        { once: true }
      )
      return
    }

    const script = document.createElement('script')
    script.src = GSI_SCRIPT_SRC
    script.async = true
    script.defer = true

    script.addEventListener(
      'load',
      () => {
        script.dataset.gsiLoaded = 'true'
        resolveApi()
      },
      { once: true }
    )

    script.addEventListener(
      'error',
      () => {
        script.remove()
        fail('No se pudo cargar el script de Google Identity Services.')
      },
      { once: true }
    )

    document.head.appendChild(script)
  })

  return gsiLoadPromise
}
