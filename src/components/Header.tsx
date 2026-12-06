import { useEffect, useRef, useState } from 'react'
import {
  Check,
  ChevronDown,
  Coins,
  Copy,
  Download,
  HelpCircle,
  LogOut,
  MessageCircle,
  Plus,
  UserPen,
} from 'lucide-react'
import type { GroupMembership } from '../hooks/usePirraSession'
import { isIosDevice } from '../lib/pushNotifications'
import {
  buildWhatsAppShareMessage,
  copyTextToClipboard,
  getGroupInviteUrl,
  shareOnWhatsApp,
} from '../lib/shareUtils'
import { MemberAvatar } from './MemberAvatar'

interface HeaderProps {
  activeMembership: GroupMembership
  memberships: GroupMembership[]
  onSelectGroup: (groupId: string) => void
  onOpenGroupModal: () => void
  onOpenEditProfile: () => void
  onOpenHowItWorks?: () => void
  canInstallApp?: boolean
  onInstallApp?: () => void
  onSignOut: () => Promise<void>
}

export function Header({
  activeMembership,
  memberships,
  onSelectGroup,
  onOpenGroupModal,
  onOpenEditProfile,
  onOpenHowItWorks,
  canInstallApp = false,
  onInstallApp,
  onSignOut,
}: HeaderProps) {
  const [copied, setCopied] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  const copyTimeoutRef = useRef<number | null>(null)

  const { group, member } = activeMembership

  useEffect(() => {
    if (!menuOpen) return
    const handleOutsideClick = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', handleOutsideClick)
    return () => document.removeEventListener('mousedown', handleOutsideClick)
  }, [menuOpen])

  useEffect(() => {
    return () => {
      if (copyTimeoutRef.current !== null) {
        window.clearTimeout(copyTimeoutRef.current)
      }
    }
  }, [])

  const showCopiedFeedback = () => {
    setCopied(true)
    if (copyTimeoutRef.current !== null) {
      window.clearTimeout(copyTimeoutRef.current)
    }
    copyTimeoutRef.current = window.setTimeout(() => {
      setCopied(false)
    }, 2000)
  }

  const handleCopyInvite = async () => {
    const inviteUrl = getGroupInviteUrl(group.invite_code)
    await copyTextToClipboard(inviteUrl)
    showCopiedFeedback()
  }

  const handleWhatsAppInvite = async () => {
    const message = buildWhatsAppShareMessage(group)
    const result = await shareOnWhatsApp(message)
    if (result === 'copied') {
      showCopiedFeedback()
    }
  }

  return (
    <header className="sticky top-0 z-20 backdrop-blur-xl bg-zinc-950/85 border-b border-zinc-800/80 px-4 pt-[calc(0.75rem+env(safe-area-inset-top))] pb-3 flex items-center justify-between gap-2">
      {/* Izquierda: Logo + selector de grupo */}
      <div className="relative min-w-0" ref={menuRef}>
        <button
          type="button"
          onClick={() => setMenuOpen((prev) => !prev)}
          aria-expanded={menuOpen}
          className="flex items-center gap-2.5 min-w-0 rounded-xl pr-2 py-0.5 hover:bg-zinc-900/80 transition-colors"
        >
          <div className="w-8 h-8 rounded-xl bg-lime-400 text-zinc-950 font-black text-lg flex items-center justify-center shrink-0 shadow-[0_2px_10px_rgba(163,230,53,0.2)]">
            P
          </div>
          <div className="min-w-0 text-left">
            <div className="flex items-center gap-1">
              <span className="text-sm font-black tracking-tight text-zinc-50 truncate max-w-[130px]">
                {group.name}
              </span>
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
              <p className="text-[11px] text-zinc-500 truncate leading-none">
                @{member.nickname}
              </p>
            </div>
          </div>
        </button>

        {menuOpen && (
          <div className="absolute left-0 mt-2 w-64 rounded-2xl bg-zinc-900 border border-zinc-800 shadow-2xl shadow-black/70 p-2 space-y-1 z-40">
            <p className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-zinc-500">
              Tus grupos ({memberships.length})
            </p>

            <div className="max-h-56 overflow-y-auto space-y-0.5">
              {memberships.map((m) => {
                const isActive = m.group.id === group.id
                return (
                  <button
                    key={m.group.id}
                    type="button"
                    onClick={() => {
                      onSelectGroup(m.group.id)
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
                        <p className="text-xs font-bold truncate">
                          {m.group.name}
                        </p>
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

            <div className="border-t border-zinc-800 pt-1 mt-1 space-y-0.5">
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

              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false)
                  void onSignOut()
                }}
                className="w-full flex items-center gap-2 px-2.5 py-2 rounded-xl text-xs font-semibold text-rose-400 hover:bg-rose-500/10 transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Cerrar sesión</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Derecha: Compartir en WhatsApp + copiar invitación + saldo */}
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={() => void handleWhatsAppInvite()}
          title={`Compartir invitación de ${group.name} en WhatsApp`}
          className="inline-flex items-center gap-1.5 rounded-full border border-[#25D366]/40 bg-[#25D366]/15 hover:bg-[#25D366]/25 px-2.5 py-1 text-xs font-semibold text-[#25D366] transition-all"
        >
          <MessageCircle className="w-3.5 h-3.5" />
          <span>Invitar</span>
        </button>

        <button
          type="button"
          onClick={() => void handleCopyInvite()}
          aria-label="Copiar enlace de invitación"
          title={`Copiar enlace de invitación (${group.invite_code})`}
          className={`inline-flex items-center justify-center rounded-full border p-1.5 text-xs font-semibold transition-all ${
            copied
              ? 'bg-lime-400/15 border-lime-400/50 text-lime-300'
              : 'bg-zinc-900 hover:bg-zinc-800 border-zinc-800 text-zinc-400 hover:text-zinc-200'
          }`}
        >
          {copied ? (
            <Check className="w-3.5 h-3.5 text-lime-400" />
          ) : (
            <Copy className="w-3.5 h-3.5" />
          )}
        </button>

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
