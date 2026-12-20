import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Clock,
  Crown,
  HelpCircle,
  Play,
  Repeat,
  RotateCcw,
  Trophy,
  X,
} from 'lucide-react';
import {
  MAX_PLAYERS,
  TURN_SECONDS,
  WORD_LENGTH,
  type BatallaDePalabrasState,
} from '../types';
import {
  createWaitingGameState,
  getKeyboardStates,
  getSortedLeaderboard,
  isBoardClosed,
  validateGuessOnBoard,
} from '../engine';
import { normalizeSpanishWord, VALID_LETTER_REGEX } from '../dictionary';
import {
  advanceBatallaDePalabrasTimeout,
  ensureBatallaDePalabrasDoc,
  resetBatallaDePalabrasMatch,
  resolveBatallaDePalabrasPendingGuess,
  startBatallaDePalabrasMatch,
  submitBatallaDePalabrasGuessAsHost,
  submitBatallaDePalabrasPendingGuess,
  subscribeToBatallaDePalabras,
  updateBatallaDePalabrasDuration,
} from '../service';
import { BoardCard } from './BoardCard';
import { Keyboard } from './Keyboard';
import { PlayerBar } from './PlayerBar';
import type { RoomPlayerDoc } from '../../../types/room';

interface BatallaDePalabrasGameProps {
  roomCode: string;
  myUid: string;
  isHost: boolean;
  roomPlayers: RoomPlayerDoc[];
  onOpenGameSwitcher: () => void;
}

export function BatallaDePalabrasGame({
  roomCode,
  myUid,
  isHost,
  roomPlayers,
  onOpenGameSwitcher,
}: BatallaDePalabrasGameProps) {
  const [game, setGame] = useState<BatallaDePalabrasState>(() => createWaitingGameState());
  const [ready, setReady] = useState(false);
  const [selectedBoard, setSelectedBoard] = useState(0);
  const [draft, setDraft] = useState('');
  const [shakeBoard, setShakeBoard] = useState<number | null>(null);
  const [toast, setToast] = useState<{ text: string; tone: 'info' | 'error' | 'success' } | null>(
    null,
  );
  const [submitting, setSubmitting] = useState(false);
  const [starting, setStarting] = useState(false);
  const [showRules, setShowRules] = useState(false);
  const [nowMs, setNowMs] = useState(Date.now());
  const timeoutTriggeredRound = useRef<number>(-1);
  const toastTimer = useRef<number | null>(null);

  useEffect(() => {
    let initialized = false;
    const unsub = subscribeToBatallaDePalabras(
      roomCode,
      (nextState, exists) => {
        setGame(nextState);
        setReady(true);
        if (!exists && isHost && !initialized) {
          initialized = true;
          void ensureBatallaDePalabrasDoc(roomCode, TURN_SECONDS).catch(() => {});
        }
      },
      () => setReady(true),
    );
    return () => unsub();
  }, [roomCode, isHost]);

  // Host authoritatively resolves any guest's pendingGuess immediately
  useEffect(() => {
    if (!isHost || game.status !== 'playing' || !game.pendingGuess) return;
    const timer = window.setTimeout(() => {
      void resolveBatallaDePalabrasPendingGuess(roomCode);
    }, 60);
    return () => window.clearTimeout(timer);
  }, [isHost, game.status, game.pendingGuess, roomCode]);

  const isMyTurn =
    game.status === 'playing' && game.currentTurnUid === myUid && game.pendingGuess === null;
  const activeBoard = game.boards[selectedBoard] || game.boards[0];
  const leaderboard = useMemo(() => getSortedLeaderboard(game), [game]);

  const showToast = useCallback(
    (text: string, tone: 'info' | 'error' | 'success' = 'info', duration = 2600) => {
      setToast({ text, tone });
      if (toastTimer.current) window.clearTimeout(toastTimer.current);
      toastTimer.current = window.setTimeout(() => setToast(null), duration);
    },
    [],
  );

  // Auto-select first open board when current board closes
  useEffect(() => {
    if (game.status !== 'playing') return;
    if (activeBoard && isBoardClosed(activeBoard)) {
      const nextOpen = game.boards.findIndex((b) => !isBoardClosed(b));
      if (nextOpen !== -1) setSelectedBoard(nextOpen);
    }
  }, [game.boards, game.status, activeBoard]);

  useEffect(() => {
    setDraft('');
  }, [game.currentTurnUid, game.roundNumber]);

  useEffect(() => {
    const ev = game.lastEvent;
    if (!ev) return;
    if (ev.type === 'solve') {
      showToast(
        `🎉 ${ev.playerName} resolvió el Tablero ${(ev.boardIndex ?? 0) + 1} (+${ev.points} pts)`,
        'success',
        3400,
      );
    } else if (ev.type === 'timeout') {
      showToast(`⏱️ Se agotó el tiempo de ${ev.playerName}`, 'info', 2600);
    } else if (ev.type === 'exhaust') {
      showToast(`Se agotaron los intentos en el Tablero ${(ev.boardIndex ?? 0) + 1}`, 'error', 3000);
    } else if (ev.type === 'guess' && ev.points && ev.points > 0) {
      showToast(`${ev.playerName}: +${ev.points} pts`, 'success', 2000);
    }
  }, [game.lastEvent?.at]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (game.status !== 'playing') return;
    const id = window.setInterval(() => setNowMs(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [game.status]);

  const elapsedSec = game.status === 'playing' ? (nowMs - game.turnStartedAt) / 1000 : 0;
  const secondsLeft = Math.max(0, Math.ceil(game.turnDurationSec - elapsedSec));

  useEffect(() => {
    if (game.status !== 'playing' || game.pendingGuess !== null) return;
    if (secondsLeft > 0) return;
    if (timeoutTriggeredRound.current === game.roundNumber) return;
    const canAdvance = isHost || myUid === game.currentTurnUid;
    const graceExpired = elapsedSec >= game.turnDurationSec + 2.5;
    if (canAdvance || graceExpired) {
      timeoutTriggeredRound.current = game.roundNumber;
      void advanceBatallaDePalabrasTimeout(roomCode, game.roundNumber);
    }
  }, [
    secondsLeft,
    elapsedSec,
    game.status,
    game.pendingGuess,
    game.roundNumber,
    game.turnDurationSec,
    game.currentTurnUid,
    isHost,
    myUid,
    roomCode,
  ]);

  const triggerShake = useCallback((boardIdx: number) => {
    setShakeBoard(boardIdx);
    window.setTimeout(() => setShakeBoard(null), 450);
  }, []);

  const handleKeyPress = useCallback(
    (rawKey: string) => {
      if (!isMyTurn || submitting || !activeBoard || isBoardClosed(activeBoard)) return;
      const key = normalizeSpanishWord(rawKey);
      if (!VALID_LETTER_REGEX.test(key)) return;
      setDraft((prev) => (prev.length < WORD_LENGTH ? prev + key : prev));
    },
    [isMyTurn, submitting, activeBoard],
  );

  const handleBackspace = useCallback(() => {
    if (!isMyTurn || submitting) return;
    setDraft((prev) => prev.slice(0, -1));
  }, [isMyTurn, submitting]);

  const handleEnter = useCallback(async () => {
    if (!isMyTurn || submitting || !activeBoard) return;
    const validation = validateGuessOnBoard(activeBoard, draft);
    if (!validation.ok) {
      triggerShake(selectedBoard);
      showToast(validation.reason, 'error', 2200);
      return;
    }

    setSubmitting(true);
    try {
      if (isHost) {
        const res = await submitBatallaDePalabrasGuessAsHost(
          roomCode,
          myUid,
          selectedBoard,
          validation.word,
        );
        setDraft('');
        if (res.isSolved) {
          showToast(`¡Palabra descubierta! +${res.points} pts`, 'success', 3000);
        } else if (res.points > 0) {
          showToast(`+${res.points} pts`, 'success', 2000);
        }
      } else {
        await submitBatallaDePalabrasPendingGuess(roomCode, myUid, selectedBoard, validation.word);
        setDraft('');
      }
    } catch (err) {
      triggerShake(selectedBoard);
      showToast(err instanceof Error ? err.message : 'No se pudo enviar el intento.', 'error');
    } finally {
      setSubmitting(false);
    }
  }, [
    isMyTurn,
    isHost,
    submitting,
    activeBoard,
    draft,
    selectedBoard,
    roomCode,
    myUid,
    triggerShake,
    showToast,
  ]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (game.status !== 'playing' || !isMyTurn) return;

      if (e.key === 'Enter') {
        e.preventDefault();
        void handleEnter();
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        handleBackspace();
      } else if (e.key === 'Tab' || e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault();
        const dir = e.key === 'ArrowLeft' ? -1 : 1;
        setSelectedBoard((prev) => {
          for (let step = 1; step <= game.boards.length; step++) {
            const candidate = (prev + dir * step + game.boards.length) % game.boards.length;
            if (!isBoardClosed(game.boards[candidate])) return candidate;
          }
          return prev;
        });
      } else if (/^[a-zA-ZñÑáéíóúÁÉÍÓÚüÜ]$/.test(e.key)) {
        e.preventDefault();
        handleKeyPress(e.key);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [game.status, game.boards, isMyTurn, handleEnter, handleBackspace, handleKeyPress]);

  const keyboardStates = useMemo(
    () => (activeBoard ? getKeyboardStates(activeBoard) : {}),
    [activeBoard],
  );

  const solvedCount = game.boards.filter((b) => Boolean(b.solvedByUid)).length;
  const isPlaying = game.status === 'playing';
  const eligiblePlayers = roomPlayers.slice(0, MAX_PLAYERS);

  const handleStart = async () => {
    if (!isHost || starting) return;
    setStarting(true);
    try {
      await startBatallaDePalabrasMatch(roomCode, eligiblePlayers, game.turnDurationSec);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo iniciar la partida.', 'error');
    } finally {
      setStarting(false);
    }
  };

  const handleReset = async () => {
    if (!isHost) return;
    try {
      await resetBatallaDePalabrasMatch(roomCode, game.turnDurationSec);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo reiniciar.', 'error');
    }
  };

  if (!ready) {
    return (
      <div className="flex min-h-[calc(100dvh-56px)] items-center justify-center bg-[#0b0f17] text-slate-300">
        Cargando Batalla de Palabras…
      </div>
    );
  }

  return (
    <div
      className={[
        'bg-[#0b0f17] text-slate-100',
        isPlaying
          ? 'h-[calc(100dvh-56px-env(safe-area-inset-top))] overflow-hidden'
          : 'min-h-[calc(100dvh-56px-env(safe-area-inset-top))] pb-[env(safe-area-inset-bottom)]',
      ].join(' ')}
    >
      <div
        className={[
          'mx-auto flex flex-col',
          isPlaying
            ? 'h-full max-w-6xl gap-1.5 px-2 py-1.5 sm:gap-2.5 sm:px-4 sm:py-2.5'
            : 'max-w-6xl gap-4 px-3 py-4 sm:px-5 sm:py-6',
        ].join(' ')}
      >
        {/* Compact sub-header */}
        <div className="flex shrink-0 items-center justify-between gap-2 rounded-2xl border border-slate-800/80 bg-slate-900/75 px-3 py-1.5 sm:py-2">
          <div className="flex items-center gap-2">
            <span className="font-display text-sm sm:text-base font-bold text-white">
              Batalla de Palabras
            </span>
            <span className="rounded-md bg-slate-800 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-300">
              {solvedCount}/4 tableros
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowRules(true)}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-700/80 bg-slate-800/70 px-2.5 py-1 text-xs font-semibold text-slate-200 hover:bg-slate-700"
            >
              <HelpCircle className="h-3.5 w-3.5 text-emerald-400" />
              <span className="hidden sm:inline">Cómo jugar</span>
            </button>

            {isHost && game.status === 'finished' && (
              <button
                type="button"
                onClick={() => void handleReset()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-3 py-1 font-display text-xs font-bold text-slate-950 transition hover:bg-amber-300"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Nueva ronda
              </button>
            )}
          </div>
        </div>

        {/* Waiting Setup */}
        {game.status === 'waiting' && (
          <div className="mx-auto flex w-full max-w-2xl flex-col items-center rounded-3xl border border-slate-800/90 bg-slate-900/70 px-6 py-8 text-center">
            <div className="mb-3 inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-400">
              <Crown className="h-6 w-6" />
            </div>
            <h2 className="font-display text-2xl font-bold text-white">
              Batalla de Palabras — 4 tableros simultáneos
            </h2>
            <p className="mt-1.5 max-w-md text-sm text-slate-400">
              Participarán los{' '}
              <strong className="text-emerald-300">
                {eligiblePlayers.length}{' '}
                {eligiblePlayers.length === 1 ? 'jugador' : 'jugadores'}
              </strong>{' '}
              de esta sala{roomPlayers.length > MAX_PLAYERS ? ` (máx. ${MAX_PLAYERS})` : ''}.
            </p>

            {/* Players chips */}
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              {eligiblePlayers.map((p) => (
                <span
                  key={p.uid}
                  className="inline-flex items-center gap-1.5 rounded-full border border-slate-700 bg-slate-800/80 px-3 py-1 text-xs font-semibold text-slate-100"
                >
                  <span>{p.avatarEmoji}</span>
                  <span>{p.name}</span>
                </span>
              ))}
            </div>

            {/* Turn duration slider */}
            <div className="mt-6 w-full max-w-sm rounded-2xl border border-slate-800 bg-slate-950/60 p-4 text-left">
              <div className="mb-2 flex items-center justify-between text-xs font-semibold">
                <span className="inline-flex items-center gap-1.5 text-slate-300">
                  <Clock className="h-3.5 w-3.5 text-emerald-400" />
                  Tiempo por turno
                </span>
                <span className="font-display text-sm font-bold text-emerald-300">
                  {game.turnDurationSec}s
                </span>
              </div>
              <input
                type="range"
                min={20}
                max={60}
                step={5}
                disabled={!isHost}
                value={Math.min(60, Math.max(20, game.turnDurationSec))}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setGame((prev) => ({ ...prev, turnDurationSec: val }));
                  if (isHost) {
                    void updateBatallaDePalabrasDuration(roomCode, val);
                  }
                }}
                className="w-full accent-emerald-500 disabled:opacity-50"
              />
              <div className="mt-1 flex justify-between text-[10px] text-slate-500">
                <span>20s Rápido</span>
                <span>35s Clásico</span>
                <span>60s Relajado</span>
              </div>
            </div>

            {isHost ? (
              <div className="mt-6 flex flex-wrap justify-center gap-3">
                <button
                  type="button"
                  disabled={starting || eligiblePlayers.length === 0}
                  onClick={() => void handleStart()}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-6 py-3 font-display text-sm font-bold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
                >
                  <Play className="h-4 w-4 fill-current" />
                  {starting
                    ? 'Iniciando…'
                    : `Iniciar Batalla de Palabras (${eligiblePlayers.length})`}
                </button>
                <button
                  type="button"
                  onClick={onOpenGameSwitcher}
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-800 px-4 py-3 text-xs font-bold text-slate-200 hover:bg-slate-700"
                >
                  <Repeat className="h-4 w-4" />
                  Cambiar de juego
                </button>
              </div>
            ) : (
              <p className="mt-5 text-xs text-slate-400">
                Esperando a que el anfitrión inicie la partida de Batalla de Palabras…
              </p>
            )}
          </div>
        )}

        {/* Active or Finished */}
        {game.status !== 'waiting' && (
          <>
            <div className="shrink-0">
              <PlayerBar game={game} currentUid={myUid} secondsLeft={secondsLeft} />
            </div>

            {game.status === 'finished' && (
              <div className="rounded-3xl border border-amber-500/35 bg-gradient-to-br from-amber-950/30 via-slate-900/90 to-emerald-950/25 p-4 sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-amber-400/20 text-amber-300">
                      <Trophy className="h-5 w-5" />
                    </div>
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-300">
                        Partida finalizada
                      </p>
                      <h2 className="font-display text-lg sm:text-xl font-bold text-white">
                        {leaderboard[0]
                          ? `¡Ganó ${leaderboard[0].name} con ${leaderboard[0].score} pts!`
                          : '¡Fin de la partida!'}
                      </h2>
                    </div>
                  </div>
                  {isHost && (
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => void handleReset()}
                        className="inline-flex items-center gap-2 rounded-xl bg-amber-400 px-4 py-2 font-display text-xs sm:text-sm font-bold text-slate-950 transition hover:bg-amber-300"
                      >
                        <RotateCcw className="h-4 w-4" />
                        Jugar otra ronda
                      </button>
                      <button
                        type="button"
                        onClick={onOpenGameSwitcher}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-bold text-slate-200 hover:bg-slate-700"
                      >
                        <Repeat className="h-3.5 w-3.5" />
                        Otro juego
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* 4 Wordle Grids — ALWAYS 2x2 visible simultaneously on mobile */}
            <div
              className={[
                'mx-auto grid w-full grid-cols-2 gap-1.5 sm:gap-3 lg:grid-cols-4',
                isPlaying
                  ? 'min-h-0 flex-1 max-w-[420px] grid-rows-2 lg:max-w-none lg:flex-none lg:my-auto lg:grid-rows-1'
                  : 'max-w-lg lg:max-w-none',
              ].join(' ')}
            >
              {game.boards.map((board) => (
                <BoardCard
                  key={board.index}
                  board={board}
                  isSelected={selectedBoard === board.index}
                  isMyTurn={isMyTurn}
                  currentDraft={draft}
                  shakeRow={shakeBoard === board.index}
                  players={game.players}
                  playerOrder={game.playerOrder}
                  gameFinished={game.status === 'finished'}
                  onSelect={() => {
                    setSelectedBoard(board.index);
                    setDraft('');
                  }}
                />
              ))}
            </div>

            {isPlaying && (
              <div className="shrink-0 pt-0.5 pb-[max(0.35rem,env(safe-area-inset-bottom))] sm:pt-1">
                <Keyboard
                  letterStates={keyboardStates}
                  disabled={!isMyTurn || submitting || !activeBoard || isBoardClosed(activeBoard)}
                  draftLength={draft.length}
                  onKeyPress={handleKeyPress}
                  onEnter={() => void handleEnter()}
                  onBackspace={handleBackspace}
                />
              </div>
            )}
          </>
        )}

        {/* Floating Toast — centered cleanly across all viewport widths */}
        {toast && (
          <div className="pointer-events-none fixed inset-x-0 top-[calc(4rem+env(safe-area-inset-top))] z-50 flex justify-center px-3">
            <div
              className={[
                'animate-toast-in max-w-full rounded-xl border px-3.5 py-1.5 text-center text-xs sm:text-sm font-semibold shadow-2xl backdrop-blur-md',
                toast.tone === 'success'
                  ? 'border-emerald-400/50 bg-emerald-950/90 text-emerald-200'
                  : toast.tone === 'error'
                    ? 'border-rose-400/50 bg-rose-950/90 text-rose-200'
                    : 'border-slate-600/80 bg-slate-900/95 text-slate-100',
              ].join(' ')}
            >
              {toast.text}
            </div>
          </div>
        )}

        {/* Rules Modal */}
        {showRules && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
            onClick={() => setShowRules(false)}
          >
            <div
              className="w-full max-w-md rounded-3xl border border-slate-700 bg-slate-900 p-6 text-slate-100 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="mb-4 flex items-center justify-between">
                <h3 className="font-display text-lg font-bold">Cómo jugar Batalla de Palabras</h3>
                <button
                  type="button"
                  onClick={() => setShowRules(false)}
                  className="rounded-lg bg-slate-800 p-1.5 text-slate-400 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <ul className="space-y-2.5 text-sm text-slate-300">
                <li>
                  <strong className="text-white">4 tableros compartidos:</strong> cada uno esconde
                  una palabra española de 5 letras (se ignora la tilde, se conserva la{' '}
                  <strong>Ñ</strong>) y tiene 6 intentos compartidos.
                </li>
                <li>
                  <strong className="text-emerald-400">+15 pts:</strong> nueva letra verde en su
                  posición exacta.
                </li>
                <li>
                  <strong className="text-emerald-300">+10 pts:</strong> letra ya descubierta en
                  amarillo que fijas en verde.
                </li>
                <li>
                  <strong className="text-amber-400">+5 pts:</strong> nueva letra amarilla descubierta.
                </li>
                <li>
                  <strong className="text-sky-400">+20 pts:</strong> bonificación por resolver la
                  palabra completa.
                </li>
              </ul>
              <button
                type="button"
                onClick={() => setShowRules(false)}
                className="mt-5 w-full rounded-xl bg-emerald-500 py-2.5 font-display text-sm font-bold text-slate-950 hover:bg-emerald-400"
              >
                ¡Entendido!
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
