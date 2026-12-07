interface ToastProps {
  message: string | null
  toastKey?: number
}

export function Toast({ message, toastKey }: ToastProps) {
  if (!message) return null

  return (
    <div
      key={toastKey}
      role="status"
      aria-live="polite"
      className="fixed inset-x-0 mx-auto z-[60] pointer-events-none px-4 w-full max-w-md flex justify-center"
      style={{
        top: 'calc(env(safe-area-inset-top, 0px) + var(--safe-top-fallback, 0px) + 0.75rem)',
      }}
    >
      <div className="pirra-toast-in inline-flex items-center gap-2 rounded-full bg-zinc-900 border border-lime-400/50 px-4 py-2.5 text-sm font-black tracking-tight text-zinc-50 shadow-md shadow-black/60">
        <span>{message}</span>
      </div>
    </div>
  )
}
