import { useEffect, useRef, useState } from 'react'
import {
  Check,
  ChevronDown,
  Coins,
  Copy,
  Dices,
  DoorOpen,
  Download,
  HelpCircle,
  LogOut,
  MessageCircle,
  Plus,
  Trash2,
  UserPen,
  UserPlus,
} from 'lucide-react'
import type { GroupMembership } from '../hooks/usePirraSession'
import { isIosDevice } from '../lib/pushNotifications'
import {
  buildWhatsAppShareMessage,
  copyTextToClipboard,
  shareOnWhatsApp,
} from '../lib/shareUtils'
import { MemberAvatar } from './MemberAvatar'

interface HeaderProps {
  activeMembership: GroupMembership
  memberships: GroupMembership[]
  onSelectGroup: (groupId: string) => void
  onOpenGroupModal: () => void
  onOpenEditProfile: () => void
  onOpenRoulette?: () => void
  onOpenHowItWorks?: () => void
  canInstallApp?: boolean
  onInstallApp?: () => void
  onToast?: (message: string) => void
  isGroupLeader?: boolean
  onMenuOpen?: () => void
  onOpenLeaveGroup?: () => void
  onOpenDeleteGroup?: () => void
  onSignOut: () => Promise<void>
}

export function Header({
  activeMembership,
  memberships,
  onSelectGroup,
  onOpenGroupModal,
  onOpenEditProfile,
  onOpenRoulette,
  onOpenHowItWorks,
  canInstallApp = false,
  onInstallApp,
  onToast,
  isGroupLeader = false,
  onMenuOpen,
  onOpenLeaveGroup,
  onOpenDeleteGroup,
  onSignOut,
}: HeaderProps) {
  const [codeCopiedForGroupId, setCodeCopiedForGroupId] = useState<
    string | null
  >(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const [inviteOpen, setInviteOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  const inviteRef = useRef<HTMLDivElement>(null)
  const codeCopyTimeoutRef = useRef<number | null>(null)

  const { group, member } = activeMembership
  const isTrip = group.mode === 'trip'
  const formattedInviteCode = group.invite_code.toUpperCase()
  const codeCopied = codeCopiedForGroupId === group.id

  useEffect(() => {
    if (!menuOpen && !inviteOpen) return

    const handleOutsideClick = (event: MouseEvent) => {
      const target = event.target as Node
      if (menuOpen && menuRef.current && !menuRef.current.contains(target)) {
        setMenuOpen(false)
      }
      if (
        inviteOpen &&
        inviteRef.current &&
        !inviteRef.current.contains(target)
      ) {
        setInviteOpen(false)
      }
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuOpen(false)
        setInviteOpen(false)
      }
    }

    document.addEventListener('mousedown', handleOutsideClick)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [menuOpen, inviteOpen])

  useEffect(() => {
    return () => {
      if (codeCopyTimeoutRef.current !== null) {
        window.clearTimeout(codeCopyTimeoutRef.current)
      }
    }
  }, [])

  const showCodeCopiedFeedback = () => {
    setCodeCopiedForGroupId(group.id)
    if (codeCopyTimeoutRef.current !== null) {
      window.clearTimeout(codeCopyTimeoutRef.current)
    }
    codeCopyTimeoutRef.current = window.setTimeout(() => {
      setCodeCopiedForGroupId(null)
    }, 2200)
  }

  const handleCopyGroupCode = async (closePopover = false) => {
    await copyTextToClipboard(formattedInviteCode)
    showCodeCopiedFeedback()
    onToast?.('✅ Código copiado')
    if (closePopover) {
      setInviteOpen(false)
    }
  }

  const handleWhatsAppInvite = async () => {
    const message = buildWhatsAppShareMessage(group)
    const result = await shareOnWhatsApp(message)
    if (result === 'copied') {
      onToast?.('✅ Invitación copiada al portapapeles')
    }
  }

  return (
    <header
      className="pirra-top-header sticky top-0 z-20 bg-[#09090b] bg-none shadow-none backdrop-blur-none border-b border-zinc-800 px-4 pb-3 flex items-center justify-between gap-2"
      style={{
        paddingTop:
          'calc(env(safe-area-inset-top, 0px) + var(--safe-top-fallback, 0px) + 0.75rem)',
      }}
    >
      {/* Izquierda: Logo + selector de grupo */}
      <div className="relative min-w-0" ref={menuRef}>
        <button
          type="button"
          onClick={() => {
            setInviteOpen(false)
            setMenuOpen((prev) => {
              const next = !prev
              if (next) {
                onMenuOpen?.()
              }
              return next
            })
          }}
          aria-expanded={menuOpen}
          className="max-w-full flex items-center gap-2.5 min-w-0 rounded-xl pr-2 py-0.5 hover:bg-zinc-900 transition-colors"
        >
          <div className="w-8 h-8 rounded-xl bg-lime-400 text-zinc-950 font-black text-lg flex items-center justify-center shrink-0 shadow-none">
            P
          </div>
          <div className="min-w-0 text-left">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="text-sm font-black tracking-tight text-zinc-50 truncate">
                {group.name}
              </span>
              {isTrip && (
                <span className="inline-flex items-center rounded-full bg-sky-400/15 border border-sky-400/35 px-1.5 py-0.5 text-[10px] font-extrabold text-sky-300 leading-none shrink-0">
                  ✈️ Viaje
                </span>
              )}
              <ChevronDown
                className={`w-3.5 h-3.5 text-zinc-400 shrink-0 transition-transform ${
                  menuOpen ? 'rotate-180' : ''
                }`}
              />
            </div>
            <div className="flex items-center gap-1.5 mt-0.5 min-w-0">
              <MemberAvatar
                nickname={member.nickname}
                avatarUrl={member.avatar_url}
                avatarEmoji={member.avatar_emoji}
                size="xs"
              />
              <p className="text-[11px] text-zinc-400 truncate leading-none">
                @{member.nickname}
              </p>
            </div>
          </div>
        </button>

        {menuOpen && (
          <div className="absolute left-0 mt-2 w-72 max-w-[calc(100vw-2rem)] max-h-[calc(100dvh-5.5rem)] overflow-y-auto rounded-2xl bg-zinc-900 border border-zinc-800 shadow-2xl shadow-black/70 p-2.5 space-y-2 z-40">
            {/* Código de invitación directo */}
            <div className="rounded-xl bg-zinc-950 border border-zinc-800 p-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                    Código del grupo
                  </p>
                  <p className="font-mono text-base font-black tracking-[0.22em] text-lime-300 leading-tight mt-0.5 select-all">
                    {formattedInviteCode}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => void handleCopyGroupCode(false)}
                  aria-label={`Copiar código del grupo ${formattedInviteCode}`}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-extrabold transition-colors shrink-0 ${
                    codeCopied
                      ? 'bg-lime-400/15 border-lime-400/50 text-lime-300'
                      : 'bg-zinc-900 hover:bg-zinc-800 border-zinc-700 text-zinc-100'
                  }`}
                >
                  {codeCopied ? (
                    <span>✅ Código copiado</span>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 text-lime-400" />
                      <span>Copiar código</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            <div className="space-y-1">
              <p className="px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                Tus grupos ({memberships.length})
              </p>

              <div className="max-h-52 overflow-y-auto space-y-0.5">
                {memberships.map((m) => {
                  const isActive = m.group.id === group.id
                  return (
                    <button
                      key={m.group.id}
                      type="button"
                      onClick={() => {
                        onSelectGroup(m.group.id)
                        setCodeCopiedForGroupId(null)
                        setMenuOpen(false)
                      }}
                      className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-left transition-colors ${
                        isActive
                          ? 'bg-lime-400/15 text-lime-300'
                          : 'text-zinc-200 hover:bg-zinc-800/80'
                      }`}
                    >
                      <div className="min-w-0 flex items-center gap-2">
                        <MemberAvatar
                          nickname={m.member.nickname}
                          avatarUrl={m.member.avatar_url}
                          avatarEmoji={m.member.avatar_emoji}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <p className="text-xs font-bold truncate">
                              {m.group.name}
                            </p>
                            {m.group.mode === 'trip' && (
                              <span className="inline-flex items-center rounded-full bg-sky-400/15 border border-sky-400/30 px-1.5 py-0.5 text-[9px] font-extrabold text-sky-300 leading-none shrink-0">
                                ✈️ Viaje
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-zinc-500 truncate">
                            @{m.member.nickname} ·{' '}
                            {m.member.balance.toLocaleString('es-ES')} monedas
                          </p>
                        </div>
                      </div>
                      {isActive && (
                        <Check className="w-4 h-4 text-lime-400 shrink-0" />
                      )}
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="border-t border-zinc-800 pt-1.5 space-y-0.5">
              {onOpenRoulette && (
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false)
                    onOpenRoulette()
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-2 rounded-xl text-xs font-semibold text-zinc-200 hover:bg-zinc-800/80 transition-colors"
                >
                  <Dices className="w-3.5 h-3.5 text-lime-400" />
                  <span>
                    {isTrip ? 'Ruleta del viaje' : 'Ruleta de La Sentencia'}
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false)
                  onOpenEditProfile()
                }}
                className="w-full flex items-center gap-2 px-2.5 py-2 rounded-xl text-xs font-semibold text-zinc-200 hover:bg-zinc-800/80 transition-colors"
              >
                <UserPen className="w-3.5 h-3.5 text-lime-400" />
                <span>Editar mi perfil</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false)
                  onOpenGroupModal()
                }}
                className="w-full flex items-center gap-2 px-2.5 py-2 rounded-xl text-xs font-semibold text-zinc-200 hover:bg-zinc-800/80 transition-colors"
              >
                <Plus className="w-3.5 h-3.5 text-lime-400" />
                <span>Crear o unirse a grupo</span>
              </button>

              {onOpenHowItWorks && (
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false)
                    onOpenHowItWorks()
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-2 rounded-xl text-xs font-semibold text-zinc-200 hover:bg-zinc-800/80 transition-colors"
                >
                  <HelpCircle className="w-3.5 h-3.5 text-lime-400" />
                  <span>¿Cómo funciona?</span>
                </button>
              )}

              {canInstallApp && onInstallApp && !isIosDevice() && (
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false)
                    onInstallApp()
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-2 rounded-xl text-xs font-semibold text-lime-300 hover:bg-lime-400/10 transition-colors"
                >
                  <Download className="w-3.5 h-3.5 text-lime-400" />
                  <span>Instalar app</span>
                </button>
              )}
            </div>

            {(onOpenLeaveGroup || (isGroupLeader && onOpenDeleteGroup)) && (
              <div className="border-t border-zinc-800 pt-1.5 space-y-0.5">
                {onOpenLeaveGroup && (
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false)
                      onOpenLeaveGroup()
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-2 rounded-xl text-xs font-semibold text-zinc-200 hover:bg-zinc-800/80 transition-colors"
                  >
                    <DoorOpen className="w-3.5 h-3.5 text-amber-400" />
                    <span>Salir del grupo</span>
                  </button>
                )}

                {isGroupLeader && onOpenDeleteGroup && (
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false)
                      onOpenDeleteGroup()
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-2 rounded-xl text-xs font-bold text-rose-400 hover:bg-rose-500/10 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Eliminar grupo</span>
                  </button>
                )}
              </div>
            )}

            <div className="border-t border-zinc-800 pt-1.5">
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false)
                  void onSignOut()
                }}
                className="w-full flex items-center gap-2 px-2.5 py-2 rounded-xl text-xs font-semibold text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/80 transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Cerrar sesión</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Derecha: Menú unificado Invitar + saldo */}
      <div className="flex items-center gap-1.5 shrink-0">
        <div className="relative" ref={inviteRef}>
          <button
            type="button"
            onClick={() => {
              setMenuOpen(false)
              setInviteOpen((prev) => !prev)
            }}
            aria-expanded={inviteOpen}
            aria-haspopup="menu"
            title={`Invitar a ${group.name}`}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#25D366]/40 bg-[#25D366]/15 hover:bg-[#25D366]/25 px-2.5 py-1 text-xs font-semibold text-[#25D366] transition-colors"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>Invitar</span>
            <ChevronDown
              className={`w-3 h-3 transition-transform ${
                inviteOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          {inviteOpen && (
            <div
              role="menu"
              aria-label="Opciones de invitación"
              className="absolute right-0 mt-2 w-72 max-w-[calc(100vw-2rem)] rounded-2xl bg-zinc-900 border border-zinc-800 shadow-2xl shadow-black/80 p-2.5 space-y-2 z-40"
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setInviteOpen(false)
                  void handleWhatsAppInvite()
                }}
                className="w-full flex items-center gap-2.5 rounded-xl border border-[#25D366]/35 bg-[#25D366]/15 hover:bg-[#25D366]/25 px-3 py-2.5 text-left transition-colors"
              >
                <span className="w-8 h-8 rounded-lg bg-[#25D366]/20 flex items-center justify-center shrink-0">
                  <MessageCircle className="w-4 h-4 text-[#25D366]" />
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-extrabold text-[#25D366] leading-tight">
                    Compartir enlace por WhatsApp
                  </p>
                  <p className="text-[11px] text-zinc-400 mt-0.5 leading-tight">
                    Envía invitación directa al grupo
                  </p>
                </div>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => void handleCopyGroupCode(true)}
                className="w-full flex items-center justify-between gap-2.5 rounded-xl border border-zinc-800 bg-zinc-950 hover:bg-zinc-800/80 hover:border-lime-400/40 px-3 py-2.5 text-left transition-colors"
              >
                <div className="min-w-0">
                  <p className="text-xs font-extrabold text-zinc-100 flex items-center gap-1.5 leading-tight">
                    {codeCopied ? (
                      <Check className="w-3.5 h-3.5 text-lime-400 shrink-0" />
                    ) : (
                      <Copy className="w-3.5 h-3.5 text-lime-400 shrink-0" />
                    )}
                    <span>Copiar código</span>
                  </p>
                  <p className="font-mono text-lg font-black tracking-[0.22em] text-lime-300 leading-tight mt-1">
                    {formattedInviteCode}
                  </p>
                </div>

                <span className="inline-flex items-center rounded-lg bg-lime-400/15 border border-lime-400/30 px-2.5 py-1 text-[11px] font-extrabold text-lime-300 shrink-0">
                  {codeCopied ? 'Copiado' : 'Copiar'}
                </span>
              </button>
            </div>
          )}
        </div>

        <div
          title="Tu saldo actual"
          className="flex items-center gap-1.5 rounded-full bg-zinc-900 border border-zinc-800 px-3 py-1 text-xs font-bold"
        >
          <Coins className="w-3.5 h-3.5 text-lime-400" />
          <span className="text-lime-400">
            {member.balance.toLocaleString('es-ES')}
          </span>
        </div>
      </div>
    </header>
  )
}
