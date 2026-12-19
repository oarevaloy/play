import { useState } from 'react';
import {
  Check,
  Copy,
  Crown,
  Edit3,
  Play,
  Share2,
  Sparkles,
  UserX,
  Users,
} from 'lucide-react';
import {
  AVATAR_CHOICES,
  PLAYER_COLOR_CHOICES,
  buildInviteUrl,
} from '../lib/profile';
import { GAME_CATALOG } from '../games/catalog';
import type { GameId, PlayerProfile, RoomDoc, RoomPlayerDoc } from '../types/room';

interface RoomHubViewProps {
  room: RoomDoc;
  players: RoomPlayerDoc[];
  myUid: string;
  isHost: boolean;
  profile: PlayerProfile;
  onUpdateProfile: (profile: PlayerProfile) => Promise<void>;
  onSelectGame: (gameId: GameId) => Promise<void>;
  onKickPlayer: (targetUid: string) => Promise<void>;
}

export function RoomHubView({
  room,
  players,
  myUid,
  isHost,
  profile,
  onUpdateProfile,
  onSelectGame,
  onKickPlayer,
}: RoomHubViewProps) {
  const [copied, setCopied] = useState(false);
  const [editingProfile, setEditingProfile] = useState(false);
  const [draftProfile, setDraftProfile] = useState<PlayerProfile>(profile);
  const [launchingGame, setLaunchingGame] = useState<GameId | null>(null);

  const inviteUrl = buildInviteUrl(room.code);
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      // ignore
    }
  };

  const handleShare = async () => {
    try {
      await navigator.share({
        title: `${room.name} — Play`,
        text: `Únete a mi sala de minijuegos con el código ${room.code}`,
        url: inviteUrl,
      });
    } catch {
      // user cancelled
    }
  };

  const handleSaveProfile = async () => {
    await onUpdateProfile(draftProfile);
    setEditingProfile(false);
  };

  const handlePickGame = async (gameId: GameId) => {
    if (!isHost) return;
    setLaunchingGame(gameId);
    try {
      await onSelectGame(gameId);
    } finally {
      setLaunchingGame(null);
    }
  };

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
      {/* Room Banner + Invite */}
      <section className="mb-6 flex flex-col justify-between gap-4 rounded-3xl border border-[#e5dfd3] bg-[#fffdf9] p-5 shadow-sm sm:flex-row sm:items-center sm:p-6">
        <div>
          <div className="mb-1 flex items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 ring-1 ring-emerald-200">
              <Sparkles className="h-3 w-3" />
              Sala activa
            </span>
            <span className="text-xs text-[#57534e]">
              Anfitrión: <strong className="text-[#18181b]">{room.hostName}</strong>
            </span>
          </div>
          <h1 className="font-display text-2xl font-bold text-[#18181b] sm:text-3xl">
            {room.name}
          </h1>
          <p className="mt-1 text-sm text-[#57534e]">
            {isHost
              ? 'Elige cualquiera de los 3 minijuegos para empezar. Podrás cambiar de juego sin crear otra sala.'
              : 'Ya estás dentro de la sala. Cuando el anfitrión elija un juego, tu pantalla cambiará automáticamente.'}
          </p>
        </div>

        <div className="flex flex-col items-stretch gap-2 sm:items-end">
          <div className="flex items-center justify-between gap-3 rounded-2xl border-2 border-dashed border-[#cfc7b8] bg-[#f8f6f1] px-4 py-2.5">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#57534e]">
              Código
            </span>
            <span className="font-mono text-xl font-extrabold tracking-[0.2em] text-[#18181b]">
              {room.code}
            </span>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleCopy}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#18181b] px-3.5 py-2 text-xs font-bold text-white transition hover:bg-[#27272a]"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? '¡Enlace copiado!' : 'Copiar enlace'}
            </button>
            {canShare && (
              <button
                type="button"
                onClick={handleShare}
                className="flex items-center justify-center gap-1.5 rounded-xl border border-[#cfc7b8] bg-white px-3.5 py-2 text-xs font-bold text-[#18181b] transition hover:bg-[#f1ede5]"
              >
                <Share2 className="h-3.5 w-3.5" />
                Compartir
              </button>
            )}
          </div>
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: Game Selector Cards */}
        <section className="space-y-4 lg:col-span-8">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-bold text-[#18181b]">
              Elige un minijuego
            </h2>
            {!isHost && (
              <span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800 ring-1 ring-amber-200">
                Esperando al anfitrión…
              </span>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-1">
            {GAME_CATALOG.map((game) => (
              <article
                key={game.id}
                className="group relative overflow-hidden rounded-3xl border border-[#e5dfd3] bg-[#fffdf9] p-5 shadow-sm transition hover:border-[#cfc7b8] hover:shadow-md"
              >
                <div
                  className="absolute inset-x-0 top-0 h-1.5"
                  style={{
                    background: `linear-gradient(90deg, ${game.accentFrom}, ${game.accentTo})`,
                  }}
                />
                <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
                  <div className="min-w-0 flex-1">
                    <div className="mb-1.5 flex flex-wrap items-center gap-2">
                      <span
                        className="rounded-full px-2.5 py-0.5 text-[11px] font-bold text-white"
                        style={{ backgroundColor: game.accentFrom }}
                      >
                        {game.badgeText}
                      </span>
                      <span className="text-xs font-medium text-[#57534e]">
                        {game.playersLabel} · {game.durationLabel}
                      </span>
                    </div>
                    <h3 className="font-display text-xl font-bold text-[#18181b]">{game.name}</h3>
                    <p className="mt-1 text-sm text-[#57534e]">{game.description}</p>
                    <ul className="mt-3 space-y-1 text-xs text-[#57534e]">
                      {game.highlights.map((item) => (
                        <li key={item} className="flex items-start gap-1.5">
                          <span
                            className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full"
                            style={{ backgroundColor: game.accentFrom }}
                          />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {isHost && (
                    <button
                      type="button"
                      disabled={launchingGame !== null}
                      onClick={() => void handlePickGame(game.id)}
                      className="inline-flex shrink-0 items-center justify-center gap-2 rounded-2xl px-5 py-3 text-sm font-bold text-white shadow-sm transition hover:brightness-105 active:scale-[0.98] disabled:opacity-50"
                      style={{
                        background: `linear-gradient(135deg, ${game.accentFrom}, ${game.accentTo})`,
                      }}
                    >
                      <Play className="h-4 w-4 fill-current" />
                      {launchingGame === game.id ? 'Abriendo…' : `Jugar ${game.name}`}
                    </button>
                  )}
                </div>
              </article>
            ))}
          </div>
        </section>

        {/* Right: Players in Room + Inline Profile Edit */}
        <aside className="rounded-3xl border border-[#e5dfd3] bg-[#fffdf9] p-5 shadow-sm lg:col-span-4">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="flex items-center gap-2 font-display text-lg font-bold text-[#18181b]">
              <Users className="h-5 w-5 text-[#57534e]" />
              Jugadores ({players.length})
            </h2>
            <button
              type="button"
              onClick={() => {
                setDraftProfile(profile);
                setEditingProfile((prev) => !prev);
              }}
              className="inline-flex items-center gap-1 rounded-full border border-[#e5dfd3] bg-[#f8f6f1] px-2.5 py-1 text-xs font-semibold text-[#57534e] hover:bg-[#efe8da]"
            >
              <Edit3 className="h-3 w-3" />
              {editingProfile ? 'Cerrar' : 'Editar perfil'}
            </button>
          </div>

          {editingProfile && (
            <div className="mb-4 space-y-3 rounded-2xl border border-[#e5dfd3] bg-[#f8f6f1] p-3.5">
              <input
                type="text"
                maxLength={24}
                value={draftProfile.name}
                onChange={(e) => setDraftProfile({ ...draftProfile, name: e.target.value })}
                placeholder="Tu nombre"
                className="w-full rounded-xl border border-[#cfc7b8] bg-white px-3 py-2 text-sm font-semibold text-[#18181b]"
              />
              <div className="grid grid-cols-6 gap-1">
                {AVATAR_CHOICES.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => setDraftProfile({ ...draftProfile, avatarEmoji: emoji })}
                    className={`flex h-8 items-center justify-center rounded-lg border text-base ${
                      draftProfile.avatarEmoji === emoji
                        ? 'border-[#18181b] bg-white'
                        : 'border-transparent hover:bg-white/60'
                    }`}
                  >
                    {emoji}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {PLAYER_COLOR_CHOICES.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => setDraftProfile({ ...draftProfile, color: hex })}
                    className={`h-6 w-6 rounded-full ${
                      draftProfile.color === hex ? 'ring-2 ring-[#18181b] ring-offset-1' : ''
                    }`}
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
              <button
                type="button"
                onClick={() => void handleSaveProfile()}
                className="w-full rounded-xl bg-[#18181b] py-2 text-xs font-bold text-white hover:bg-[#27272a]"
              >
                Guardar cambios
              </button>
            </div>
          )}

          <ul className="space-y-2">
            {players.map((p) => {
              const isMe = p.uid === myUid;
              return (
                <li
                  key={p.uid}
                  className="flex items-center justify-between gap-2.5 rounded-2xl border border-[#e5dfd3] bg-[#f8f6f1] px-3 py-2.5"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-lg shadow-xs"
                      style={{ backgroundColor: p.color }}
                    >
                      {p.avatarEmoji}
                      <span
                        className={`absolute -right-0.5 -bottom-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-white ${
                          p.online ? 'bg-emerald-500' : 'bg-stone-400'
                        }`}
                        title={p.online ? 'Conectado' : 'Ausente'}
                      />
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-sm font-bold text-[#18181b]">
                          {p.name}
                        </span>
                        {isMe && (
                          <span className="rounded bg-[#18181b]/10 px-1.5 py-0.5 text-[10px] font-bold text-[#18181b]">
                            Tú
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 text-[11px] text-[#57534e]">
                        {p.isHost && (
                          <span className="inline-flex items-center gap-0.5 font-semibold text-amber-700">
                            <Crown className="h-3 w-3" />
                            Anfitrión
                          </span>
                        )}
                        {!p.online && <span className="text-amber-700">Ausente</span>}
                      </div>
                    </div>
                  </div>

                  {isHost && !isMe && !p.isHost && (
                    <button
                      type="button"
                      onClick={() => void onKickPlayer(p.uid)}
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-600 transition hover:bg-rose-100"
                      title={`Expulsar a ${p.name}`}
                    >
                      <UserX className="h-3.5 w-3.5" />
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </aside>
      </div>
    </main>
  );
}
