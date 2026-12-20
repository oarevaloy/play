import { useState, type FormEvent } from 'react';
import type { User } from 'firebase/auth';
import {
  ArrowRight,
  Bot,
  Crown,
  Dices,
  DoorOpen,
  Gamepad2,
  PlusCircle,
  ShieldCheck,
  Sparkles,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  AVATAR_CHOICES,
  PLAYER_COLOR_CHOICES,
  createRandomProfile,
  sanitizeRoomCode,
} from '../lib/profile';
import { isAuthorizedHostUser, isFirebaseConfigured } from '../lib/firebase';
import { GAME_CATALOG, getGameMeta } from '../games/catalog';
import { HOST_EMAIL, type GameId, type PlayerProfile, type RoomDoc } from '../types/room';

interface LandingViewProps {
  user: User | null;
  profile: PlayerProfile;
  onChangeProfile: (profile: PlayerProfile) => void;
  inviteCode: string;
  onClearInviteCode: () => void;
  myRooms: RoomDoc[];
  busy: boolean;
  onJoinRoom: (code: string) => Promise<void>;
  onCreateRoom: (roomName: string, initialGame: GameId | null) => Promise<void>;
  onOpenExistingRoom: (room: RoomDoc) => Promise<void>;
  onDeleteRoom: (code: string) => Promise<void>;
  onSignInHost: () => Promise<void>;
  onStartColorsPractice: () => void;
}

export function LandingView({
  user,
  profile,
  onChangeProfile,
  inviteCode,
  onClearInviteCode,
  myRooms,
  busy,
  onJoinRoom,
  onCreateRoom,
  onOpenExistingRoom,
  onDeleteRoom,
  onSignInHost,
  onStartColorsPractice,
}: LandingViewProps) {
  const [joinCodeInput, setJoinCodeInput] = useState(inviteCode);
  const [roomName, setRoomName] = useState('');
  const [initialGame, setInitialGame] = useState<GameId | null>(null);
  const [deletingCode, setDeletingCode] = useState<string | null>(null);

  const isHost = isAuthorizedHostUser(user);
  const effectiveJoinCode = inviteCode || joinCodeInput;

  const handleJoinSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const clean = sanitizeRoomCode(effectiveJoinCode);
    if (clean.length !== 6) return;
    await onJoinRoom(clean);
  };

  const handleCreateSubmit = async (e: FormEvent) => {
    e.preventDefault();
    await onCreateRoom(roomName, initialGame);
  };

  const handleShuffleAvatar = () => {
    const rand = createRandomProfile(profile.name);
    onChangeProfile(rand);
  };

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-10">
      {/* Hero Banner */}
      <section className="mb-8 rounded-3xl border border-[#e5dfd3] bg-[#fffdf9] p-6 shadow-sm sm:p-8">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-2xl">
            <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-bold text-amber-800">
              <Sparkles className="h-3.5 w-3.5" />
              Una sola sala · 3 minijuegos en tiempo real
            </div>
            <h1 className="font-display text-3xl font-bold tracking-tight text-[#18181b] sm:text-4xl">
              Todos tus juegos de mesa, en una sola sala.
            </h1>
            <p className="mt-2.5 text-sm leading-relaxed text-[#57534e] sm:text-base">
              Únete con un código una sola vez y cambia libremente entre{' '}
              <strong className="text-[#18181b]">Colors</strong>,{' '}
              <strong className="text-[#18181b]">Batalla de Palabras</strong> y{' '}
              <strong className="text-[#18181b]">WordARound</strong> sin crear nuevas salas.
            </p>
          </div>

          <div className="grid grid-cols-3 gap-2.5 sm:gap-3 lg:w-[420px] lg:shrink-0">
            {GAME_CATALOG.map((g) => (
              <div
                key={g.id}
                className="flex min-w-0 flex-col justify-between rounded-2xl border border-[#e5dfd3] bg-[#f8f6f1] p-3"
              >
                <div
                  className="mb-2 h-2 w-full rounded-full"
                  style={{
                    background: `linear-gradient(90deg, ${g.accentFrom}, ${g.accentTo})`,
                  }}
                />
                <div className="font-display text-xs font-bold leading-tight text-[#18181b] sm:text-[13px]">
                  {g.name}
                </div>
                <div className="mt-0.5 text-[11px] leading-tight text-[#57534e]">{g.subtitle}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {!isFirebaseConfigured && (
        <div
          role="alert"
          className="mb-6 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"
        >
          <strong>Modo sin conexión:</strong> falta configurar <code>VITE_FIREBASE_API_KEY</code>.
          Puedes practicar Colors contra bots mientras tanto.
        </div>
      )}

      {/* Invite Banner when arriving via ?sala=CODE */}
      {inviteCode && (
        <section className="mb-6 flex flex-col items-start justify-between gap-4 rounded-2xl border-2 border-[#d95d39]/40 bg-gradient-to-r from-[#fff5f0] to-[#fffdf9] p-5 shadow-sm sm:flex-row sm:items-center">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-[#d95d39]">
              Invitación recibida
            </p>
            <h2 className="mt-0.5 font-display text-xl font-bold text-[#18181b]">
              Te invitaron a la sala{' '}
              <span className="font-mono tracking-widest text-[#d95d39]">{inviteCode}</span>
            </h2>
            <p className="mt-1 text-sm text-[#57534e]">
              Elige tu nombre y avatar abajo y entra directamente. No necesitas crear cuenta.
            </p>
          </div>
          <div className="flex w-full items-center gap-2 sm:w-auto">
            <button
              type="button"
              disabled={busy || !isFirebaseConfigured}
              onClick={() => void onJoinRoom(inviteCode)}
              className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#d95d39] px-5 py-3 text-sm font-bold text-white shadow-sm transition hover:brightness-105 disabled:opacity-50 sm:flex-initial"
            >
              Unirme a {inviteCode}
              <ArrowRight className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                onClearInviteCode();
                setJoinCodeInput('');
              }}
              className="flex h-11 w-11 items-center justify-center rounded-xl border border-[#e5dfd3] bg-white text-[#57534e] hover:bg-[#f1ede5]"
              title="Cambiar código"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </section>
      )}

      {/* Main 3-column / responsive grid */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Shared Player Profile Builder */}
        <section className="rounded-3xl border border-[#e5dfd3] bg-[#fffdf9] p-5 shadow-sm sm:p-6 lg:col-span-5">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-display text-lg font-bold text-[#18181b]">Tu perfil de jugador</h2>
            <button
              type="button"
              onClick={handleShuffleAvatar}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#e5dfd3] bg-[#f8f6f1] px-3 py-1 text-xs font-semibold text-[#57534e] transition hover:bg-[#efe8da]"
            >
              <Dices className="h-3.5 w-3.5" />
              Aleatorio
            </button>
          </div>

          <div className="mb-5 flex items-center gap-3.5 rounded-2xl border border-[#e5dfd3] bg-[#f8f6f1] p-3.5">
            <div
              className="flex h-13 w-13 shrink-0 items-center justify-center rounded-2xl text-2xl shadow-sm ring-2 ring-white"
              style={{ backgroundColor: profile.color }}
            >
              {profile.avatarEmoji}
            </div>
            <div className="min-w-0 flex-1">
              <label
                htmlFor="play-profile-name"
                className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-[#57534e]"
              >
                Tu apodo
              </label>
              <input
                id="play-profile-name"
                type="text"
                maxLength={24}
                value={profile.name}
                onChange={(e) => onChangeProfile({ ...profile, name: e.target.value })}
                placeholder="Ej. Sofía, Mateo..."
                className="w-full rounded-xl border border-[#cfc7b8] bg-white px-3 py-2 text-sm font-semibold text-[#18181b] outline-none transition focus:border-[#d95d39] focus:ring-2 focus:ring-[#d95d39]/20"
              />
            </div>
          </div>

          <div className="mb-4">
            <span className="mb-2 block text-xs font-bold uppercase tracking-wider text-[#57534e]">
              Avatar
            </span>
            <div className="grid grid-cols-6 gap-1.5">
              {AVATAR_CHOICES.map((emoji) => {
                const selected = profile.avatarEmoji === emoji;
                return (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => onChangeProfile({ ...profile, avatarEmoji: emoji })}
                    className={`flex h-10 items-center justify-center rounded-xl border text-xl transition ${
                      selected
                        ? 'border-[#18181b] bg-[#f1ede5] shadow-sm ring-2 ring-[#18181b]/15'
                        : 'border-[#e5dfd3] bg-white hover:bg-[#f8f6f1]'
                    }`}
                  >
                    {emoji}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <span className="mb-2 block text-xs font-bold uppercase tracking-wider text-[#57534e]">
              Color
            </span>
            <div className="flex flex-wrap gap-2">
              {PLAYER_COLOR_CHOICES.map((hex) => {
                const selected = profile.color.toLowerCase() === hex.toLowerCase();
                return (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => onChangeProfile({ ...profile, color: hex })}
                    aria-label={`Color ${hex}`}
                    className={`h-8 w-8 rounded-full transition ${
                      selected ? 'scale-110 ring-2 ring-[#18181b] ring-offset-2' : 'hover:scale-105'
                    }`}
                    style={{ backgroundColor: hex }}
                  />
                );
              })}
            </div>
          </div>
        </section>

        {/* Join + Host Create column */}
        <div className="flex flex-col gap-6 lg:col-span-7">
          {/* Join Room Card */}
          <section className="rounded-3xl border border-[#e5dfd3] bg-[#fffdf9] p-5 shadow-sm sm:p-6">
            <div className="mb-4 flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
                <DoorOpen className="h-5 w-5" />
              </span>
              <div>
                <h2 className="font-display text-lg font-bold text-[#18181b]">
                  Unirse a una sala existente
                </h2>
                <p className="text-xs text-[#57534e]">
                  No necesitas cuenta: entra gratis con el código de 6 caracteres.
                </p>
              </div>
            </div>

            <form onSubmit={handleJoinSubmit} className="flex flex-col gap-3 sm:flex-row">
              <input
                type="text"
                inputMode="text"
                autoCapitalize="characters"
                maxLength={6}
                value={effectiveJoinCode}
                onChange={(e) => {
                  if (inviteCode) onClearInviteCode();
                  setJoinCodeInput(sanitizeRoomCode(e.target.value));
                }}
                placeholder="CÓDIGO (EJ. K7M3P9)"
                className="flex-1 rounded-xl border border-[#cfc7b8] bg-[#f8f6f1] px-4 py-3 font-mono text-base font-bold tracking-[0.2em] text-[#18181b] uppercase outline-none transition focus:border-emerald-600 focus:bg-white focus:ring-2 focus:ring-emerald-600/20"
              />
              <button
                type="submit"
                disabled={busy || !isFirebaseConfigured || sanitizeRoomCode(effectiveJoinCode).length !== 6}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-6 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-45"
              >
                Entrar a la sala
                <ArrowRight className="h-4 w-4" />
              </button>
            </form>
          </section>

          {/* Host Create Room Card */}
          <section className="rounded-3xl border border-[#e5dfd3] bg-[#fffdf9] p-5 shadow-sm sm:p-6">
            <div className="mb-4 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
                  <Crown className="h-5 w-5" />
                </span>
                <div>
                  <h2 className="font-display text-lg font-bold text-[#18181b]">
                    Crear nueva sala
                  </h2>
                  <p className="text-xs text-[#57534e]">
                    Reservado para el anfitrión autorizado ({HOST_EMAIL}).
                  </p>
                </div>
              </div>
              {isHost && (
                <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700 ring-1 ring-emerald-200">
                  Verificado
                </span>
              )}
            </div>

            {isHost ? (
              <form onSubmit={handleCreateSubmit} className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="room-name-input"
                      className="mb-1 block text-xs font-bold uppercase tracking-wider text-[#57534e]"
                    >
                      Nombre de la sala (opcional)
                    </label>
                    <input
                      id="room-name-input"
                      type="text"
                      maxLength={40}
                      value={roomName}
                      onChange={(e) => setRoomName(e.target.value)}
                      placeholder="Ej. Noche de juegos"
                      className="w-full rounded-xl border border-[#cfc7b8] bg-[#f8f6f1] px-3.5 py-2.5 text-sm font-medium text-[#18181b] outline-none transition focus:border-amber-600 focus:bg-white"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="initial-game-select"
                      className="mb-1 block text-xs font-bold uppercase tracking-wider text-[#57534e]"
                    >
                      Juego inicial
                    </label>
                    <select
                      id="initial-game-select"
                      value={initialGame ?? ''}
                      onChange={(e) =>
                        setInitialGame((e.target.value || null) as GameId | null)
                      }
                      className="w-full rounded-xl border border-[#cfc7b8] bg-[#f8f6f1] px-3.5 py-2.5 text-sm font-semibold text-[#18181b] outline-none transition focus:border-amber-600 focus:bg-white"
                    >
                      <option value="">Elegir en el selector de sala</option>
                      {GAME_CATALOG.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.name} — {g.subtitle}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={busy || !isFirebaseConfigured}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#18181b] px-5 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-[#27272a] disabled:opacity-50"
                >
                  <PlusCircle className="h-4 w-4" />
                  Crear sala multijugador
                </button>
              </form>
            ) : (
              <div className="flex flex-col items-start justify-between gap-3 rounded-2xl border border-[#e5dfd3] bg-[#f8f6f1] p-4 sm:flex-row sm:items-center">
                <p className="text-xs leading-relaxed text-[#57534e]">
                  Inicia sesión con la cuenta de Google del anfitrión para abrir una sala y controlar
                  el cambio de juegos.
                </p>
                <button
                  type="button"
                  disabled={busy || !isFirebaseConfigured}
                  onClick={() => void onSignInHost()}
                  className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-[#18181b] px-4 py-2.5 text-xs font-bold text-white transition hover:bg-[#27272a] disabled:opacity-50"
                >
                  <ShieldCheck className="h-4 w-4 text-amber-400" />
                  Iniciar con Google
                </button>
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Active Rooms for returning users / host */}
      {user && myRooms.length > 0 && (
        <section className="mt-8 rounded-3xl border border-[#e5dfd3] bg-[#fffdf9] p-5 shadow-sm sm:p-6">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-display text-lg font-bold text-[#18181b]">
              Tus salas activas ({myRooms.length})
            </h2>
            <span className="text-xs text-[#57534e]">Vuelve a entrar con un toque</span>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {myRooms.map((r) => {
              const gameMeta = r.activeGame ? getGameMeta(r.activeGame) : null;
              const isRoomHost = isHost && r.hostUid === user.uid;
              return (
                <div
                  key={r.code}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-[#e5dfd3] bg-[#f8f6f1] p-3.5 transition hover:border-[#cfc7b8]"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="truncate font-display text-sm font-bold text-[#18181b]">
                        {r.name}
                      </span>
                      <span className="rounded-md bg-white px-1.5 py-0.5 font-mono text-[11px] font-bold text-[#57534e] ring-1 ring-[#e5dfd3]">
                        {r.code}
                      </span>
                    </div>
                    <div className="mt-1 flex items-center gap-2 text-xs text-[#57534e]">
                      <span className="inline-flex items-center gap-1">
                        <Users className="h-3 w-3" />
                        {r.memberIds.length}
                      </span>
                      <span>·</span>
                      <span className="truncate font-medium">
                        {gameMeta ? gameMeta.name : 'Selector de juegos'}
                      </span>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void onOpenExistingRoom(r)}
                      className="rounded-lg bg-[#18181b] px-3 py-1.5 text-xs font-bold text-white transition hover:bg-[#27272a]"
                    >
                      Entrar
                    </button>
                    {isRoomHost && (
                      <button
                        type="button"
                        disabled={deletingCode === r.code}
                        onClick={async () => {
                          setDeletingCode(r.code);
                          try {
                            await onDeleteRoom(r.code);
                          } finally {
                            setDeletingCode(null);
                          }
                        }}
                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-600 transition hover:bg-rose-100 disabled:opacity-40"
                        title="Eliminar sala"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Offline solo practice for Colors */}
      <section className="mt-8 flex flex-col items-start justify-between gap-4 rounded-3xl border border-dashed border-[#cfc7b8] bg-[#f1ede5]/70 p-5 sm:flex-row sm:items-center sm:p-6">
        <div className="flex items-center gap-3.5">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#d95d39]/15 text-[#d95d39]">
            <Bot className="h-6 w-6" />
          </span>
          <div>
            <h3 className="font-display text-base font-bold text-[#18181b]">
              ¿Quieres practicar sin conexión?
            </h3>
            <p className="text-xs text-[#57534e]">
              Juega una partida rápida de Colors contra 3 bots en tu dispositivo, sin crear sala.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onStartColorsPractice}
          className="inline-flex shrink-0 items-center gap-2 rounded-xl border border-[#d95d39]/30 bg-white px-4 py-2.5 text-xs font-bold text-[#d95d39] shadow-xs transition hover:bg-[#fff5f0]"
        >
          <Gamepad2 className="h-4 w-4" />
          Practicar Colors contra Bots
        </button>
      </section>
    </main>
  );
}
