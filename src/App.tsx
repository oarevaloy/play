import { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { AlertCircle, ExternalLink, X } from 'lucide-react';
import {
  auth,
  ensureGuestSignIn,
  ensureLocalhostOrigin,
  hasPendingHostRedirect,
  isAuthorizedHostUser,
  resolveHostRedirectResult,
  signInHostWithGoogle,
  signOutUser,
} from './lib/firebase';
import {
  clearActiveRoomSession,
  getInviteCodeFromUrl,
  loadActiveRoomSession,
  loadStoredProfile,
  sanitizePlayerName,
  sanitizeRoomCode,
  saveActiveRoomSession,
  saveStoredProfile,
  setRoomUrlParam,
} from './lib/profile';
import {
  createUnifiedRoom,
  deleteUnifiedRoom,
  ensureHostPlayerDoc,
  joinUnifiedRoom,
  kickPlayerFromRoom,
  leaveUnifiedRoom,
  selectRoomGame,
  setMyPlayerPresence,
  subscribeToMyRooms,
  subscribeToRoom,
  subscribeToRoomPlayers,
  updateMyPlayerProfile,
  verifyUnifiedRoomExists,
} from './lib/rooms';
import { AppHeader } from './components/AppHeader';
import { GameSwitcherModal } from './components/GameSwitcherModal';
import { InstallAppBanner } from './components/InstallAppBanner';
import { LandingView } from './components/LandingView';
import { LeaveConfirmModal } from './components/LeaveConfirmModal';
import { RoomHubView } from './components/RoomHubView';
import {
  OnlineColorsGame,
  PracticeColorsGame,
} from './games/colors/components/ColorsGame';
import { BatallaDePalabrasGame } from './games/batalla-de-palabras/components/BatallaDePalabrasGame';
import { WordARoundGame } from './games/wordaround/components/WordARoundGame';
import type { GameId, PlayerProfile, RoomDoc, RoomPlayerDoc } from './types/room';

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authLoaded, setAuthLoaded] = useState(!auth);
  const [profile, setProfile] = useState<PlayerProfile>(() => loadStoredProfile());
  const [inviteCode, setInviteCode] = useState<string>(() => getInviteCodeFromUrl());
  const [activeRoomCode, setActiveRoomCode] = useState<string | null>(null);
  const [room, setRoom] = useState<RoomDoc | null>(null);
  const [roomPlayers, setRoomPlayers] = useState<RoomPlayerDoc[]>([]);
  const [myRooms, setMyRooms] = useState<RoomDoc[]>([]);
  const [practiceMode, setPracticeMode] = useState(false);

  const [busy, setBusy] = useState(false);
  const [reconnectingCode, setReconnectingCode] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [needsExternalBrowser, setNeedsExternalBrowser] = useState(false);
  const [muted, setMuted] = useState(false);
  const [showSwitcher, setShowSwitcher] = useState(false);
  const [showLeaveModal, setShowLeaveModal] = useState(false);

  const autoRejoinCheckedRef = useRef(false);
  const leavingRef = useRef(false);

  useEffect(() => {
    ensureLocalhostOrigin();
  }, []);

  const handleProfileChange = useCallback((next: PlayerProfile) => {
    setProfile(next);
    saveStoredProfile(next);
  }, []);

  // Auth listener + redirect resolution + auto-rejoin
  useEffect(() => {
    if (!auth) {
      setAuthLoaded(true);
      return;
    }

    if (hasPendingHostRedirect()) {
      void resolveHostRedirectResult().then((res) => {
        if (res.errorMessage) setErrorBanner(res.errorMessage);
      });
    }

    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthLoaded(true);

      if (!nextUser) {
        setActiveRoomCode(null);
        setRoom(null);
        setRoomPlayers([]);
        setMyRooms([]);
        return;
      }

      // Sync first-time empty profile name from Google displayName
      setProfile((prev) => {
        if (prev.name.trim() || !nextUser.displayName) return prev;
        const updated = { ...prev, name: nextUser.displayName.split(' ')[0].slice(0, 24) };
        saveStoredProfile(updated);
        return updated;
      });

      // Attempt auto-rejoin once on load
      if (!autoRejoinCheckedRef.current) {
        autoRejoinCheckedRef.current = true;
        const saved = loadActiveRoomSession();
        const urlInvite = getInviteCodeFromUrl();
        if (saved && (!urlInvite || urlInvite === saved.roomCode)) {
          setReconnectingCode(saved.roomCode);
          try {
            const existing = await verifyUnifiedRoomExists(saved.roomCode);
            if (existing && existing.memberIds.includes(nextUser.uid)) {
              setActiveRoomCode(existing.code);
              setRoomUrlParam(existing.code);
              void setMyPlayerPresence(existing.code, nextUser.uid, true);
            } else {
              clearActiveRoomSession();
              if (urlInvite === saved.roomCode) {
                // Keep URL invite so user can click join freshly
              } else {
                setRoomUrlParam(null);
              }
            }
          } catch {
            clearActiveRoomSession();
          } finally {
            setReconnectingCode(null);
          }
        }
      }
    });

    return () => unsub();
  }, []);

  // Subscribe to user's active rooms for LandingView
  useEffect(() => {
    if (!user || activeRoomCode) return;
    const unsub = subscribeToMyRooms(
      user.uid,
      (rooms) => setMyRooms(rooms),
      () => {},
    );
    return () => unsub();
  }, [user, activeRoomCode]);

  // Subscribe to active room + players + soft presence lifecycle
  useEffect(() => {
    if (!activeRoomCode || !user) {
      setRoom(null);
      setRoomPlayers([]);
      return;
    }

    leavingRef.current = false;
    setRoomUrlParam(activeRoomCode);

    const unsubRoom = subscribeToRoom(
      activeRoomCode,
      (nextRoom) => {
        if (leavingRef.current) return;
        if (!nextRoom) {
          setErrorBanner('La sala fue cerrada por el anfitrión.');
          clearActiveRoomSession();
          setRoomUrlParam(null);
          setActiveRoomCode(null);
          return;
        }
        if (!nextRoom.memberIds.includes(user.uid)) {
          setErrorBanner('Has sido desconectado de esta sala.');
          clearActiveRoomSession();
          setRoomUrlParam(null);
          setActiveRoomCode(null);
          return;
        }
        setRoom(nextRoom);
      },
      () => {
        if (leavingRef.current) return;
        setErrorBanner('No se pudo conectar con la sala. Verifica tu conexión.');
      },
    );

    const unsubPlayers = subscribeToRoomPlayers(
      activeRoomCode,
      (list) => {
        if (leavingRef.current) return;
        setRoomPlayers(list);
      },
      () => {},
    );

    // Soft presence on foreground/background
    void setMyPlayerPresence(activeRoomCode, user.uid, true);

    const markOnline = () => {
      if (!leavingRef.current) {
        void setMyPlayerPresence(activeRoomCode, user.uid, true);
      }
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        markOnline();
      } else if (!leavingRef.current) {
        void setMyPlayerPresence(activeRoomCode, user.uid, false);
      }
    };
    const handlePageHide = () => {
      if (!leavingRef.current) {
        void setMyPlayerPresence(activeRoomCode, user.uid, false);
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pageshow', markOnline);
    window.addEventListener('online', markOnline);
    window.addEventListener('pagehide', handlePageHide);

    return () => {
      unsubRoom();
      unsubPlayers();
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pageshow', markOnline);
      window.removeEventListener('online', markOnline);
      window.removeEventListener('pagehide', handlePageHide);
    };
  }, [activeRoomCode, user]);

  const handleSignInHost = async () => {
    setErrorBanner(null);
    setNeedsExternalBrowser(false);
    setBusy(true);
    try {
      const res = await signInHostWithGoogle();
      if (res.needsExternalBrowser) {
        setNeedsExternalBrowser(true);
      }
      if (res.errorMessage) {
        setErrorBanner(res.errorMessage);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSignOut = async () => {
    setErrorBanner(null);
    clearActiveRoomSession();
    setRoomUrlParam(null);
    setActiveRoomCode(null);
    setPracticeMode(false);
    await signOutUser();
  };

  const handleCreateRoom = async (roomName: string, initialGame: GameId | null) => {
    setErrorBanner(null);
    setBusy(true);
    try {
      let currentUser = user;
      if (!isAuthorizedHostUser(currentUser)) {
        const res = await signInHostWithGoogle();
        if (res.redirecting) return;
        if (res.needsExternalBrowser) setNeedsExternalBrowser(true);
        if (!res.user) {
          if (res.errorMessage) setErrorBanner(res.errorMessage);
          return;
        }
        currentUser = res.user;
      }

      const code = await createUnifiedRoom({
        user: currentUser!,
        roomName,
        profile,
        initialGame,
      });

      saveActiveRoomSession({
        roomCode: code,
        isCreator: true,
        joinedAt: Date.now(),
      });
      setInviteCode('');
      setActiveRoomCode(code);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'No se pudo crear la sala.');
    } finally {
      setBusy(false);
    }
  };

  const handleJoinRoom = async (rawCode: string) => {
    const clean = sanitizeRoomCode(rawCode);
    if (clean.length !== 6) {
      setErrorBanner('Ingresa un código de sala de 6 caracteres.');
      return;
    }

    setErrorBanner(null);
    setBusy(true);
    try {
      const guestUser = await ensureGuestSignIn();
      const joined = await joinUnifiedRoom({
        user: guestUser,
        roomCode: clean,
        profile,
      });

      saveActiveRoomSession({
        roomCode: joined.code,
        isCreator: joined.hostUid === guestUser.uid,
        joinedAt: Date.now(),
      });
      setInviteCode('');
      setActiveRoomCode(joined.code);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'No se pudo unir a la sala.');
    } finally {
      setBusy(false);
    }
  };

  const handleOpenExistingRoom = async (targetRoom: RoomDoc) => {
    if (!user) return;
    setErrorBanner(null);
    setBusy(true);
    try {
      if (targetRoom.hostUid === user.uid && isAuthorizedHostUser(user)) {
        await ensureHostPlayerDoc(targetRoom.code, user, profile);
      } else {
        await joinUnifiedRoom({ user, roomCode: targetRoom.code, profile });
      }
      saveActiveRoomSession({
        roomCode: targetRoom.code,
        isCreator: targetRoom.hostUid === user.uid,
        joinedAt: Date.now(),
      });
      setActiveRoomCode(targetRoom.code);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'No se pudo abrir la sala.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteRoom = async (code: string) => {
    try {
      await deleteUnifiedRoom(code);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'No se pudo eliminar la sala.');
    }
  };

  const handleConfirmLeave = async () => {
    setShowLeaveModal(false);
    if (practiceMode) {
      setPracticeMode(false);
      return;
    }
    if (!activeRoomCode || !user) return;
    leavingRef.current = true;
    const codeToLeave = activeRoomCode;
    clearActiveRoomSession();
    setRoomUrlParam(null);
    setActiveRoomCode(null);
    setRoom(null);
    setRoomPlayers([]);

    // Host leaving returns to landing without deleting room (so they can reopen from "Tus salas activas")
    if (room && room.hostUid === user.uid) {
      await setMyPlayerPresence(codeToLeave, user.uid, false);
    } else {
      await leaveUnifiedRoom(codeToLeave, user.uid);
    }
  };

  const handleSelectGame = async (gameId: GameId | null) => {
    if (!room) return;
    try {
      await selectRoomGame(room.code, gameId);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'No se pudo cambiar de juego.');
    }
  };

  const handleUpdateInRoomProfile = async (next: PlayerProfile) => {
    handleProfileChange(next);
    if (room && user) {
      try {
        await updateMyPlayerProfile(room.code, user.uid, next);
      } catch (err) {
        setErrorBanner(err instanceof Error ? err.message : 'No se pudo actualizar tu perfil.');
      }
    }
  };

  const handleKickPlayer = async (targetUid: string) => {
    if (!room) return;
    try {
      await kickPlayerFromRoom(room.code, targetUid);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'No se pudo expulsar al jugador.');
    }
  };

  const isHost = Boolean(room && user && isAuthorizedHostUser(user) && room.hostUid === user.uid);
  const isDarkGame = Boolean(room?.activeGame === 'batalla-de-palabras');
  const isInActiveGame = Boolean(practiceMode || room?.activeGame);

  // Keep iOS/Android PWA status bar & overscroll color aligned with current screen theme
  useEffect(() => {
    const color = isDarkGame ? '#0b0f17' : '#f8f6f1';
    const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (meta) meta.content = color;
    document.body.style.backgroundColor = color;
  }, [isDarkGame]);

  const myPlayerDoc = roomPlayers.find((p) => p.uid === user?.uid);
  const myDisplayName = sanitizePlayerName(
    myPlayerDoc?.name || profile.name || user?.displayName?.split(' ')[0] || 'Jugador',
    'Jugador',
  );

  return (
    <div className="min-h-dvh flex flex-col">
      <AppHeader
        user={user}
        room={room}
        isPracticeMode={practiceMode}
        isDarkTheme={isDarkGame}
        muted={muted}
        onToggleMute={() => setMuted((m) => !m)}
        onSignInHost={() => void handleSignInHost()}
        onSignOut={() => void handleSignOut()}
        onOpenSwitcher={room && isHost ? () => setShowSwitcher(true) : undefined}
        onRequestLeaveRoom={
          room
            ? () => setShowLeaveModal(true)
            : practiceMode
              ? () => setPracticeMode(false)
              : undefined
        }
        onLogoClick={() => {
          if (room && isHost) {
            setShowSwitcher(true);
          } else if (practiceMode) {
            setPracticeMode(false);
          }
        }}
      />

      {/* Global Error Toast */}
      {errorBanner && (
        <div
          role="alert"
          className="fixed left-1/2 top-[calc(4rem+env(safe-area-inset-top))] z-50 flex w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 items-center justify-between gap-3 rounded-2xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-900 shadow-lg"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4.5 w-4.5 shrink-0 text-rose-600" />
            <span>{errorBanner}</span>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {needsExternalBrowser && (
              <a
                href={window.location.href}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-lg bg-rose-700 px-2.5 py-1 text-xs font-bold text-white"
              >
                Abrir
                <ExternalLink className="h-3 w-3" />
              </a>
            )}
            <button
              type="button"
              onClick={() => setErrorBanner(null)}
              className="rounded-lg p-1 text-rose-600 hover:bg-rose-100"
              aria-label="Cerrar alerta"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Reconnecting state */}
      {reconnectingCode ? (
        <main className="flex flex-1 flex-col items-center justify-center gap-4 px-4 py-16 text-center">
          <div className="h-10 w-10 animate-spin rounded-full border-3 border-[#e5dfd3] border-t-[#d95d39]" />
          <h2 className="font-display text-xl font-bold text-[#18181b]">
            Reconectando con la sala {reconnectingCode}…
          </h2>
          <button
            type="button"
            onClick={() => {
              clearActiveRoomSession();
              setReconnectingCode(null);
            }}
            className="rounded-xl border border-[#cfc7b8] bg-white px-4 py-2 text-xs font-bold text-[#57534e]"
          >
            Cancelar
          </button>
        </main>
      ) : practiceMode ? (
        <PracticeColorsGame profile={profile} muted={muted} />
      ) : activeRoomCode && room && user ? (
        room.activeGame === null ? (
          <RoomHubView
            room={room}
            players={roomPlayers}
            myUid={user.uid}
            isHost={isHost}
            profile={profile}
            onUpdateProfile={handleUpdateInRoomProfile}
            onSelectGame={handleSelectGame}
            onKickPlayer={handleKickPlayer}
          />
        ) : room.activeGame === 'colors' ? (
          <OnlineColorsGame
            roomCode={room.code}
            myUid={user.uid}
            isHost={isHost}
            roomPlayers={roomPlayers}
            muted={muted}
            onKickPlayer={handleKickPlayer}
            onOpenGameSwitcher={() => setShowSwitcher(true)}
          />
        ) : room.activeGame === 'batalla-de-palabras' ? (
          <BatallaDePalabrasGame
            roomCode={room.code}
            myUid={user.uid}
            isHost={isHost}
            roomPlayers={roomPlayers}
            onOpenGameSwitcher={() => setShowSwitcher(true)}
          />
        ) : (
          <WordARoundGame
            roomCode={room.code}
            myUid={user.uid}
            myName={myDisplayName}
            isHost={isHost}
            hostName={room.hostName}
            roomPlayers={roomPlayers}
            muted={muted}
            onOpenGameSwitcher={() => setShowSwitcher(true)}
          />
        )
      ) : activeRoomCode ? (
        <main className="flex flex-1 flex-col items-center justify-center gap-3 px-4 py-16 text-center">
          <div className="h-9 w-9 animate-spin rounded-full border-3 border-[#e5dfd3] border-t-[#d95d39]" />
          <p className="text-sm font-medium text-[#57534e]">
            Entrando a la sala <strong className="font-mono">{activeRoomCode}</strong>…
          </p>
        </main>
      ) : !authLoaded ? (
        <main className="flex flex-1 items-center justify-center py-16 text-sm text-[#57534e]">
          Cargando…
        </main>
      ) : (
        <LandingView
          user={user}
          profile={profile}
          onChangeProfile={handleProfileChange}
          inviteCode={inviteCode}
          onClearInviteCode={() => {
            setInviteCode('');
            setRoomUrlParam(null);
          }}
          myRooms={myRooms}
          busy={busy}
          onJoinRoom={handleJoinRoom}
          onCreateRoom={handleCreateRoom}
          onOpenExistingRoom={handleOpenExistingRoom}
          onDeleteRoom={handleDeleteRoom}
          onSignInHost={handleSignInHost}
          onStartColorsPractice={() => setPracticeMode(true)}
        />
      )}

      <GameSwitcherModal
        open={showSwitcher}
        currentGame={room?.activeGame ?? null}
        onClose={() => setShowSwitcher(false)}
        onSelectGame={handleSelectGame}
      />

      <LeaveConfirmModal
        open={showLeaveModal}
        roomCode={room?.code ?? ''}
        onCancel={() => setShowLeaveModal(false)}
        onConfirm={() => void handleConfirmLeave()}
      />

      <InstallAppBanner hidden={isInActiveGame} />
    </div>
  );
}
