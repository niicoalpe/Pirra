const NETWORK_ERROR_PATTERN =
  /failed to fetch|networkerror|network request failed|load failed|network error|fetch failed|timed? ?out|err_internet|err_network/i

export const NETWORK_ERROR_MESSAGE =
  'Sin conexión o red inestable. Revisa tu cobertura e inténtalo de nuevo.'

/** Convierte cualquier error en un mensaje claro en español para el usuario. */
export function errorMessage(err: unknown, fallback: string): string {
  const raw =
    err instanceof Error
      ? err.message
      : typeof err === 'string'
        ? err
        : ''
  if (!raw) return fallback
  if (NETWORK_ERROR_PATTERN.test(raw)) return NETWORK_ERROR_MESSAGE
  return err instanceof Error ? raw : fallback
}
