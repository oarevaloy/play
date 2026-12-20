import { useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Check,
  Copy,
  Crown,
  Gamepad2,
  LogOut,
  Repeat,
  ShieldCheck,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { buildInviteUrl } from '../lib/profile';
import { isAuthorizedHostUser } from '../lib/firebase';
import { getGameMeta } from '../games/catalog';
import type { RoomDoc } from '../types/room';

interface AppHeaderProps {
  user: User | null;
  room: RoomDoc | null;
  isPracticeMode?: boolean;
  isDarkTheme?: boolean;
  muted: boolean;
  onToggleMute: () => void;
  onSignInHost: () => void;
  onSignOut: () => void;
  onOpenSwitcher?: () => void;
  onRequestLeaveRoom?: () => void;
  onLogoClick?: () => void;
}

export function AppHeader({
  user,
  room,
  isPracticeMode = false,
  isDarkTheme = false,
  muted,
  onToggleMute,
  onSignInHost,
  onSignOut,
  onOpenSwitcher,
  onRequestLeaveRoom,
  onLogoClick,
}: AppHeaderProps) {
  const [copied, setCopied] = useState(false);
  const isHost = Boolean(room && user && isAuthorizedHostUser(user) && room.hostUid === user.uid);
  const isGoogleHost = isAuthorizedHostUser(user);
  const activeMeta = room?.activeGame ? getGameMeta(room.activeGame) : null;

  const handleCopyInvite = async () => {
    if (!room) return;
    try {
      await navigator.clipboard.writeText(buildInviteUrl(room.code));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore
    }
  };

  const barBg = isDarkTheme
    ? 'bg-[#0b0f17]/95 border-slate-800 text-slate-100'
    : 'bg-[#fffdf9]/95 border-[#e5dfd3] text-[#18181b]';

  const pillBg = isDarkTheme
    ? 'bg-slate-800/80 border-slate-700 text-slate-200 hover:bg-slate-700/80'
    : 'bg-[#f1ede5] border-[#e5dfd3] text-[#18181b] hover:bg-[#e8e2d6]';

  return (
    <header
      className={`sticky top-0 z-40 border-b pt-[env(safe-area-inset-top)] backdrop-blur-md transition-colors ${barBg}`}
    >
      <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-2 px-3 sm:px-5">
        {/* Brand / Game title */}
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={onLogoClick}
            className="flex items-center gap-2 rounded-xl py-1 pr-2 text-left transition hover:opacity-85"
            title="Play — Sala de Minijuegos"
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#d95d39] via-[#10b981] to-[#f59e0b] text-white shadow-sm">
              <Gamepad2 className="h-4.5 w-4.5" />
            </span>
            <span className="flex flex-col leading-tight">
              <span className="font-display text-base font-bold tracking-tight">Play</span>
              {activeMeta ? (
                <span
                  className={`text-[11px] font-semibold ${isDarkTheme ? 'text-slate-400' : 'text-[#57534e]'}`}
                >
                  {activeMeta.name}
                </span>
              ) : isPracticeMode ? (
                <span className="text-[11px] font-semibold text-[#d95d39]">
                  Práctica · Colors
                </span>
              ) : null}
            </span>
          </button>

          {room && (
            <button
              type="button"
              onClick={handleCopyInvite}
              className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold transition ${pillBg}`}
              title="Copiar enlace de invitación"
            >
              <span className="hidden text-[10px] uppercase tracking-wider opacity-65 sm:inline">
                Sala
              </span>
              <span className="font-mono font-bold tracking-wider">{room.code}</span>
              {copied ? (
                <Check className="h-3.5 w-3.5 text-emerald-500" />
              ) : (
                <Copy className="h-3.5 w-3.5 opacity-65" />
              )}
            </button>
          )}
        </div>

        {/* Right controls */}
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          {room && isHost && onOpenSwitcher && (
            <button
              type="button"
              onClick={onOpenSwitcher}
              className="flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#d95d39] to-[#c98a1c] px-3 py-1.5 text-xs font-bold text-white shadow-sm transition hover:brightness-105 active:scale-[0.98]"
              title="Cambiar de juego sin salir de la sala"
            >
              <Repeat className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Cambiar juego</span>
              <span className="sm:hidden">Juegos</span>
            </button>
          )}

          <button
            type="button"
            onClick={onToggleMute}
            className={`flex h-8 w-8 items-center justify-center rounded-full border transition ${pillBg}`}
            title={muted ? 'Activar sonido' : 'Silenciar sonido'}
            aria-label={muted ? 'Activar sonido' : 'Silenciar sonido'}
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>

          {room || isPracticeMode ? (
            <button
              type="button"
              onClick={onRequestLeaveRoom}
              className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-xs font-semibold transition ${
                isDarkTheme
                  ? 'border-rose-500/30 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20'
                  : 'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
              }`}
              title="Salir de la sala"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Salir</span>
            </button>
          ) : isGoogleHost ? (
            <div className="flex items-center gap-1.5">
              <span
                className={`hidden items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold sm:inline-flex ${
                  isDarkTheme
                    ? 'border-amber-500/40 bg-amber-500/10 text-amber-300'
                    : 'border-amber-300 bg-amber-50 text-amber-800'
                }`}
              >
                <Crown className="h-3.5 w-3.5" />
                {user?.displayName?.split(' ')[0] || 'Anfitrión'}
              </span>
              <button
                type="button"
                onClick={onSignOut}
                className={`flex items-center gap-1 rounded-full border px-2.5 py-1.5 text-xs font-semibold transition ${pillBg}`}
                title="Cerrar sesión"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Salir</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onSignInHost}
              className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${pillBg}`}
            >
              <ShieldCheck className="h-3.5 w-3.5 text-amber-600" />
              <span>Acceso anfitrión</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
