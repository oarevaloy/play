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
import { INITIAL_MATCH_STATE, type MatchState } from './types';

function requireDb() {
  if (!db) {
    throw new Error('Firebase no está configurado.');
  }
  return db;
}

export function hydrateLoyolasState(raw: Partial<MatchState> | null | undefined): MatchState {
  if (!raw || typeof raw !== 'object') {
    return INITIAL_MATCH_STATE;
  }
  return {
    ...INITIAL_MATCH_STATE,
    ...raw,
    settings: {
      ...INITIAL_MATCH_STATE.settings,
      ...(raw.settings || {}),
    },
    bots: Array.isArray(raw.bots) ? raw.bots : [],
    playerOrder: Array.isArray(raw.playerOrder) ? raw.playerOrder : [],
    cardChoices: Array.isArray(raw.cardChoices) ? raw.cardChoices : [],
    guessQueue: Array.isArray(raw.guessQueue) ? raw.guessQueue : [],
    placedThisRound: Array.isArray(raw.placedThisRound) ? raw.placedThisRound : [],
    markers: Array.isArray(raw.markers) ? raw.markers : [],
    occupiedCells: Array.isArray(raw.occupiedCells)
      ? raw.occupiedCells
      : Array.isArray(raw.markers)
        ? raw.markers.map((m) => m.cellId)
        : [],
    scores: raw.scores && typeof raw.scores === 'object' ? raw.scores : {},
    exactHitCounts:
      raw.exactHitCounts && typeof raw.exactHitCounts === 'object' ? raw.exactHitCounts : {},
    cueGiverPoints:
      raw.cueGiverPoints && typeof raw.cueGiverPoints === 'object' ? raw.cueGiverPoints : {},
    usedTargets: Array.isArray(raw.usedTargets) ? raw.usedTargets : [],
    lastSummary: raw.lastSummary
      ? {
          ...raw.lastSummary,
          pointsAwarded: raw.lastSummary.pointsAwarded || {},
          exactHits: Array.isArray(raw.lastSummary.exactHits) ? raw.lastSummary.exactHits : [],
          frameHits: Array.isArray(raw.lastSummary.frameHits) ? raw.lastSummary.frameHits : [],
          outerHits: Array.isArray(raw.lastSummary.outerHits) ? raw.lastSummary.outerHits : [],
        }
      : null,
  };
}

function cleanMatchPayload(match: MatchState): Record<string, unknown> {
  return JSON.parse(JSON.stringify(match)) as Record<string, unknown>;
}

export function subscribeToLoyolasGame(
  roomCode: string,
  onData: (state: MatchState, exists: boolean) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const firestore = requireDb();
  const code = sanitizeRoomCode(roomCode);
  return onSnapshot(
    doc(firestore, 'rooms', code, 'games', 'loyolas'),
    (snap) => {
      if (!snap.exists()) {
        onData(INITIAL_MATCH_STATE, false);
        return;
      }
      onData(hydrateLoyolasState(snap.data() as Partial<MatchState>), true);
    },
    (err) => onError?.(err),
  );
}

export async function ensureLoyolasGameDoc(roomCode: string): Promise<void> {
  const firestore = requireDb();
  const code = sanitizeRoomCode(roomCode);
  const gameRef = doc(firestore, 'rooms', code, 'games', 'loyolas');
  try {
    await setDoc(
      gameRef,
      {
        ...cleanMatchPayload(INITIAL_MATCH_STATE),
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `rooms/${code}/games/loyolas`);
  }
}

export async function mutateLoyolasMatch(
  roomCode: string,
  updater: (current: MatchState) => MatchState,
): Promise<MatchState> {
  const firestore = requireDb();
  const code = sanitizeRoomCode(roomCode);
  const gameRef = doc(firestore, 'rooms', code, 'games', 'loyolas');

  try {
    return await runTransaction(firestore, async (tx) => {
      const snap = await tx.get(gameRef);
      const current = snap.exists()
        ? hydrateLoyolasState(snap.data() as Partial<MatchState>)
        : INITIAL_MATCH_STATE;
      const next = updater(current);
      if (next === current && snap.exists()) {
        return current;
      }
      tx.set(gameRef, {
        ...cleanMatchPayload(next),
        updatedAt: serverTimestamp(),
      });
      return next;
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `rooms/${code}/games/loyolas`);
  }
}
