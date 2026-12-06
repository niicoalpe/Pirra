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
      className="fixed top-[calc(0.75rem+env(safe-area-inset-top))] inset-x-0 mx-auto z-[60] pointer-events-none px-4 w-full max-w-md flex justify-center"
    >
      <div className="pirra-toast-in inline-flex items-center gap-2 rounded-full bg-zinc-900/95 backdrop-blur-md border border-lime-400/50 px-4 py-2.5 text-sm font-black tracking-tight text-zinc-50 shadow-[0_8px_24px_rgba(0,0,0,0.55),0_0_12px_rgba(163,230,53,0.16)]">
        <span>{message}</span>
      </div>
    </div>
  )
}
