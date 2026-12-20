import {
  doc,
  onSnapshot,
  runTransaction,
  serverTimestamp,
  setDoc,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { sanitizeRoomCode } from '../../lib/profile';
import { timestampToMillis } from '../../lib/rooms';
import {
  applyGuessToGame,
  applyTimeoutToGame,
  createInitialBoards,
  createWaitingGameState,
  pickPlayerColor,
  validateGuessOnBoard,
} from './engine';
import {
  MAX_PLAYERS,
  TURN_SECONDS,
  type BatallaDePalabrasState,
  type PendingGuess,
  type PlayerInfo,
} from './types';
import type { RoomPlayerDoc } from '../../types/room';

function requireDb() {
  if (!db) throw new Error('Firebase no está configurado.');
  return db;
}

function normalizePendingGuess(raw: unknown): PendingGuess | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (
    typeof r.boardIndex === 'number' &&
    typeof r.word === 'string' &&
    typeof r.byUid === 'string' &&
    typeof r.roundNumber === 'number'
  ) {
    return {
      boardIndex: r.boardIndex,
      word: r.word,
      byUid: r.byUid,
      roundNumber: r.roundNumber,
    };
  }
  return null;
}

function normalizeGameDoc(raw: Record<string, unknown>): BatallaDePalabrasState {
  const now = Date.now();
  const rawPlayers = (raw.players as Record<string, Record<string, unknown>>) || {};
  const players: Record<string, PlayerInfo> = {};
  for (const [uid, p] of Object.entries(rawPlayers)) {
    players[uid] = {
      uid: typeof p.uid === 'string' ? p.uid : uid,
      name: typeof p.name === 'string' ? p.name : 'Jugador',
      score: typeof p.score === 'number' ? p.score : 0,
      isHost: Boolean(p.isHost),
      isAnonymous: Boolean(p.isAnonymous),
      color: typeof p.color === 'string' ? p.color : '#10b981',
      joinedAt: timestampToMillis(p.joinedAt, now),
      wordsSolved: typeof p.wordsSolved === 'number' ? p.wordsSolved : 0,
      turnsPlayed: typeof p.turnsPlayed === 'number' ? p.turnsPlayed : 0,
    };
  }

  const rawEvent = raw.lastEvent as Record<string, unknown> | null | undefined;
  return {
    status:
      raw.status === 'playing' || raw.status === 'finished' ? raw.status : 'waiting',
    players,
    playerOrder: Array.isArray(raw.playerOrder)
      ? raw.playerOrder.filter((id): id is string => typeof id === 'string')
      : [],
    boards: Array.isArray(raw.boards)
      ? (raw.boards as BatallaDePalabrasState['boards'])
      : createInitialBoards(),
    currentTurnIndex: typeof raw.currentTurnIndex === 'number' ? raw.currentTurnIndex : 0,
    currentTurnUid: typeof raw.currentTurnUid === 'string' ? raw.currentTurnUid : null,
    turnStartedAt: timestampToMillis(raw.turnStartedAt, now),
    turnDurationSec: typeof raw.turnDurationSec === 'number' ? raw.turnDurationSec : TURN_SECONDS,
    consecutiveTimeouts:
      typeof raw.consecutiveTimeouts === 'number' ? raw.consecutiveTimeouts : 0,
    roundNumber: typeof raw.roundNumber === 'number' ? raw.roundNumber : 0,
    pendingGuess: normalizePendingGuess(raw.pendingGuess),
    lastEvent: rawEvent
      ? {
          type: rawEvent.type as NonNullable<BatallaDePalabrasState['lastEvent']>['type'],
          playerName: typeof rawEvent.playerName === 'string' ? rawEvent.playerName : 'Jugador',
          ...(typeof rawEvent.boardIndex === 'number' ? { boardIndex: rawEvent.boardIndex } : {}),
          ...(typeof rawEvent.word === 'string' ? { word: rawEvent.word } : {}),
          ...(typeof rawEvent.points === 'number' ? { points: rawEvent.points } : {}),
          at: timestampToMillis(rawEvent.at, now),
        }
      : null,
    updatedAt: timestampToMillis(raw.updatedAt, now),
  };
}

export function subscribeToBatallaDePalabras(
  roomCode: string,
  onData: (state: BatallaDePalabrasState, exists: boolean) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const firestore = requireDb();
  const code = sanitizeRoomCode(roomCode);
  return onSnapshot(
    doc(firestore, 'rooms', code, 'games', 'batalla-de-palabras'),
    (snap) => {
      if (!snap.exists()) {
        onData(createWaitingGameState(), false);
        return;
      }
      onData(normalizeGameDoc(snap.data({ serverTimestamps: 'estimate' })), true);
    },
    (err) => onError?.(err),
  );
}

export async function ensureBatallaDePalabrasDoc(
  roomCode: string,
  turnDurationSec = TURN_SECONDS,
): Promise<void> {
  const firestore = requireDb();
  const code = sanitizeRoomCode(roomCode);
  const ref = doc(firestore, 'rooms', code, 'games', 'batalla-de-palabras');
  try {
    await setDoc(ref, {
      status: 'waiting',
      players: {},
      playerOrder: [],
      boards: createInitialBoards(),
      currentTurnIndex: 0,
      currentTurnUid: null,
      turnStartedAt: serverTimestamp(),
      turnDurationSec,
      consecutiveTimeouts: 0,
      roundNumber: 0,
      pendingGuess: null,
      lastEvent: null,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `rooms/${code}/games/batalla-de-palabras`);
  }
}

export async function updateBatallaDePalabrasDuration(
  roomCode: string,
  turnDurationSec: number,
): Promise<void> {
  const firestore = requireDb();
  const code = sanitizeRoomCode(roomCode);
  const clamped = Math.max(20, Math.min(120, Math.round(turnDurationSec)));
  const ref = doc(firestore, 'rooms', code, 'games', 'batalla-de-palabras');
  try {
    await runTransaction(firestore, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) {
        tx.set(ref, {
          status: 'waiting',
          players: {},
          playerOrder: [],
          boards: createInitialBoards(),
          currentTurnIndex: 0,
          currentTurnUid: null,
          turnStartedAt: serverTimestamp(),
          turnDurationSec: clamped,
          consecutiveTimeouts: 0,
          roundNumber: 0,
          pendingGuess: null,
          lastEvent: null,
          updatedAt: serverTimestamp(),
        });
        return;
      }
      tx.update(ref, {
        turnDurationSec: clamped,
        updatedAt: serverTimestamp(),
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `rooms/${code}/games/batalla-de-palabras`);
  }
}

export async function startBatallaDePalabrasMatch(
  roomCode: string,
  roomPlayers: RoomPlayerDoc[],
  turnDurationSec: number,
): Promise<void> {
  const firestore = requireDb();
  const code = sanitizeRoomCode(roomCode);
  const ref = doc(firestore, 'rooms', code, 'games', 'batalla-de-palabras');
  const clampedDuration = Math.max(20, Math.min(120, Math.round(turnDurationSec)));

  const participants = roomPlayers.slice(0, MAX_PLAYERS);
  if (participants.length === 0) {
    throw new Error('Se necesita al menos 1 jugador en la sala.');
  }

  const playersMap: Record<string, PlayerInfo> = {};
  participants.forEach((p, idx) => {
    playersMap[p.uid] = {
      uid: p.uid,
      name: p.name,
      score: 0,
      isHost: p.isHost,
      isAnonymous: p.isAnonymous,
      color: p.color || pickPlayerColor(idx),
      joinedAt: p.joinedAt,
      wordsSolved: 0,
      turnsPlayed: 0,
    };
  });

  const order = participants.map((p) => p.uid);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }

  const firstUid = order[0];
  const firstPlayerName = playersMap[firstUid]?.name || 'Jugador';

  try {
    await setDoc(ref, {
      status: 'playing',
      players: playersMap,
      playerOrder: order,
      boards: createInitialBoards(),
      currentTurnIndex: 0,
      currentTurnUid: firstUid,
      turnStartedAt: serverTimestamp(),
      turnDurationSec: clampedDuration,
      consecutiveTimeouts: 0,
      roundNumber: 1,
      pendingGuess: null,
      lastEvent: {
        type: 'start',
        playerName: firstPlayerName,
        at: serverTimestamp(),
      },
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `rooms/${code}/games/batalla-de-palabras`);
  }
}

export async function resetBatallaDePalabrasMatch(
  roomCode: string,
  turnDurationSec: number,
): Promise<void> {
  await ensureBatallaDePalabrasDoc(roomCode, turnDurationSec);
}

/**
 * Host submits their own guess authoritatively in one transaction.
 */
export async function submitBatallaDePalabrasGuessAsHost(
  roomCode: string,
  playerUid: string,
  boardIndex: number,
  word: string,
): Promise<{ points: number; isSolved: boolean }> {
  const firestore = requireDb();
  const code = sanitizeRoomCode(roomCode);
  const ref = doc(firestore, 'rooms', code, 'games', 'batalla-de-palabras');

  try {
    return await runTransaction(firestore, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) throw new Error('La partida no existe.');
      const current = normalizeGameDoc(snap.data({ serverTimestamps: 'estimate' }));
      const { nextGame, breakdown } = applyGuessToGame(
        current,
        playerUid,
        boardIndex,
        word,
        Date.now(),
      );

      tx.update(ref, {
        boards: nextGame.boards,
        players: nextGame.players,
        status: nextGame.status,
        currentTurnIndex: nextGame.currentTurnIndex,
        currentTurnUid: nextGame.currentTurnUid,
        turnStartedAt: serverTimestamp(),
        consecutiveTimeouts: 0,
        roundNumber: nextGame.roundNumber,
        pendingGuess: null,
        lastEvent: nextGame.lastEvent
          ? {
              ...nextGame.lastEvent,
              at: serverTimestamp(),
            }
          : null,
        updatedAt: serverTimestamp(),
      });

      return { points: breakdown.total, isSolved: breakdown.isSolved };
    });
  } catch (err) {
    if (err instanceof Error && !err.message.includes('Missing or insufficient permissions')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, `rooms/${code}/games/batalla-de-palabras`);
  }
}

/**
 * Non-host active turn holder submits ONLY their pending guess (boardIndex + word);
 * the verified host client authoritatively evaluates clues, revealedCounts, and scores.
 */
export async function submitBatallaDePalabrasPendingGuess(
  roomCode: string,
  playerUid: string,
  boardIndex: number,
  rawWord: string,
): Promise<void> {
  const firestore = requireDb();
  const code = sanitizeRoomCode(roomCode);
  const ref = doc(firestore, 'rooms', code, 'games', 'batalla-de-palabras');

  try {
    await runTransaction(firestore, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) throw new Error('La partida no existe.');
      const current = normalizeGameDoc(snap.data({ serverTimestamps: 'estimate' }));
      if (current.status !== 'playing') throw new Error('La partida no está en curso.');
      if (current.currentTurnUid !== playerUid) throw new Error('No es tu turno.');
      if (current.pendingGuess) throw new Error('Ya se envió una palabra para este turno.');
      const board = current.boards[boardIndex];
      if (!board) throw new Error('Tablero inválido.');
      const validation = validateGuessOnBoard(board, rawWord);
      if (!validation.ok) throw new Error(validation.reason);

      tx.update(ref, {
        pendingGuess: {
          boardIndex,
          word: validation.word,
          byUid: playerUid,
          roundNumber: current.roundNumber,
        },
        updatedAt: serverTimestamp(),
      });
    });
  } catch (err) {
    if (err instanceof Error && !err.message.includes('Missing or insufficient permissions')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, `rooms/${code}/games/batalla-de-palabras`);
  }
}

/**
 * Host client resolves a guest's pendingGuess authoritatively.
 */
export async function resolveBatallaDePalabrasPendingGuess(roomCode: string): Promise<void> {
  const firestore = requireDb();
  const code = sanitizeRoomCode(roomCode);
  const ref = doc(firestore, 'rooms', code, 'games', 'batalla-de-palabras');

  try {
    await runTransaction(firestore, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) return;
      const current = normalizeGameDoc(snap.data({ serverTimestamps: 'estimate' }));
      const pending = current.pendingGuess;
      if (!pending || current.status !== 'playing') return;

      if (
        pending.byUid !== current.currentTurnUid ||
        pending.roundNumber !== current.roundNumber
      ) {
        tx.update(ref, { pendingGuess: null, updatedAt: serverTimestamp() });
        return;
      }

      try {
        const { nextGame } = applyGuessToGame(
          current,
          pending.byUid,
          pending.boardIndex,
          pending.word,
          Date.now(),
        );
        tx.update(ref, {
          boards: nextGame.boards,
          players: nextGame.players,
          status: nextGame.status,
          currentTurnIndex: nextGame.currentTurnIndex,
          currentTurnUid: nextGame.currentTurnUid,
          turnStartedAt: serverTimestamp(),
          consecutiveTimeouts: 0,
          roundNumber: nextGame.roundNumber,
          pendingGuess: null,
          lastEvent: nextGame.lastEvent
            ? {
                ...nextGame.lastEvent,
                at: serverTimestamp(),
              }
            : null,
          updatedAt: serverTimestamp(),
        });
      } catch {
        // Clear invalid pending guess so the turn can continue cleanly
        tx.update(ref, { pendingGuess: null, updatedAt: serverTimestamp() });
      }
    });
  } catch {
    // Ignore transient contention
  }
}

export async function advanceBatallaDePalabrasTimeout(
  roomCode: string,
  expectedRound: number,
): Promise<void> {
  const firestore = requireDb();
  const code = sanitizeRoomCode(roomCode);
  const ref = doc(firestore, 'rooms', code, 'games', 'batalla-de-palabras');

  try {
    await runTransaction(firestore, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) return;
      const current = normalizeGameDoc(snap.data({ serverTimestamps: 'estimate' }));
      if (current.status !== 'playing' || current.roundNumber !== expectedRound) return;
      if (current.pendingGuess !== null) return;

      const elapsedSec = (Date.now() - current.turnStartedAt) / 1000;
      if (elapsedSec < current.turnDurationSec) return;

      const nextGame = applyTimeoutToGame(current, Date.now());
      tx.update(ref, {
        status: nextGame.status,
        currentTurnIndex: nextGame.currentTurnIndex,
        currentTurnUid: nextGame.currentTurnUid,
        turnStartedAt: serverTimestamp(),
        consecutiveTimeouts: nextGame.consecutiveTimeouts,
        roundNumber: nextGame.roundNumber,
        pendingGuess: null,
        lastEvent: nextGame.lastEvent
          ? {
              ...nextGame.lastEvent,
              at: serverTimestamp(),
            }
          : null,
        updatedAt: serverTimestamp(),
      });
    });
  } catch {
    // Ignore contention or slight clock-skew rejection
  }
}
