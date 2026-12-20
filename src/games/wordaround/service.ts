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
  generateCard,
  getActiveWord,
  RING_META,
  type DifficultyMode,
  type WordCard,
} from './words';
import type { WordARoundState, WordARoundPlayerScore } from './types';

function requireDb() {
  if (!db) throw new Error('Firebase no está configurado.');
  return db;
}

export function calculateRoundPoints(
  card: WordCard,
  elapsedSec: number,
  useBasePointsOnly = false,
): number {
  const base = RING_META[card.activeRing].basePoints;
  if (useBasePointsOnly) return base;
  const speedBonus = Math.max(0, Math.round(50 * Math.max(0, 1 - elapsedSec / 20)));
  return Math.min(150, Math.max(base, base + speedBonus));
}

export function createWaitingWordARoundState(
  totalRounds = 10,
  difficulty: DifficultyMode = 'mixto',
): WordARoundState {
  const now = Date.now();
  return {
    status: 'waiting',
    roundStatus: 'active',
    roundIndex: 0,
    totalRounds,
    difficulty,
    currentCard: generateCard(difficulty, []),
    roundStartedAt: now,
    roundWinnerId: '',
    roundWinnerName: '',
    roundWinPoints: 0,
    roundWinWord: '',
    usedWords: [],
    scores: {},
    updatedAt: now,
  };
}

function normalizeWordARoundState(raw: Record<string, unknown>): WordARoundState {
  const now = Date.now();
  const difficulty: DifficultyMode =
    raw.difficulty === 'facil' ||
    raw.difficulty === 'medio' ||
    raw.difficulty === 'dificil'
      ? raw.difficulty
      : 'mixto';
  const rawScores = (raw.scores as Record<string, Record<string, unknown>>) || {};
  const scores: Record<string, WordARoundPlayerScore> = {};
  for (const [uid, entry] of Object.entries(rawScores)) {
    if (entry && typeof entry === 'object') {
      scores[uid] = {
        score: typeof entry.score === 'number' ? entry.score : 0,
        cardsWon: typeof entry.cardsWon === 'number' ? entry.cardsWon : 0,
        streak: typeof entry.streak === 'number' ? entry.streak : 0,
      };
    }
  }

  return {
    status:
      raw.status === 'playing' || raw.status === 'finished' ? raw.status : 'waiting',
    roundStatus:
      raw.roundStatus === 'won' || raw.roundStatus === 'skipped'
        ? raw.roundStatus
        : 'active',
    roundIndex: typeof raw.roundIndex === 'number' ? raw.roundIndex : 0,
    totalRounds: typeof raw.totalRounds === 'number' ? raw.totalRounds : 10,
    difficulty,
    currentCard: (raw.currentCard as WordCard) || generateCard(difficulty, []),
    roundStartedAt: timestampToMillis(raw.roundStartedAt, now),
    roundWinnerId: typeof raw.roundWinnerId === 'string' ? raw.roundWinnerId : '',
    roundWinnerName: typeof raw.roundWinnerName === 'string' ? raw.roundWinnerName : '',
    roundWinPoints: typeof raw.roundWinPoints === 'number' ? raw.roundWinPoints : 0,
    roundWinWord: typeof raw.roundWinWord === 'string' ? raw.roundWinWord : '',
    usedWords: Array.isArray(raw.usedWords)
      ? raw.usedWords.filter((w): w is string => typeof w === 'string')
      : [],
    scores,
    updatedAt: timestampToMillis(raw.updatedAt, now),
  };
}

export function subscribeToWordARound(
  roomCode: string,
  onData: (state: WordARoundState, exists: boolean) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const firestore = requireDb();
  const code = sanitizeRoomCode(roomCode);
  return onSnapshot(
    doc(firestore, 'rooms', code, 'games', 'wordaround'),
    (snap) => {
      if (!snap.exists()) {
        onData(createWaitingWordARoundState(), false);
        return;
      }
      onData(normalizeWordARoundState(snap.data({ serverTimestamps: 'estimate' })), true);
    },
    (err) => onError?.(err),
  );
}

export async function ensureWordARoundDoc(
  roomCode: string,
  totalRounds = 10,
  difficulty: DifficultyMode = 'mixto',
): Promise<void> {
  const firestore = requireDb();
  const code = sanitizeRoomCode(roomCode);
  const ref = doc(firestore, 'rooms', code, 'games', 'wordaround');
  try {
    await setDoc(ref, {
      status: 'waiting',
      roundStatus: 'active',
      roundIndex: 0,
      totalRounds,
      difficulty,
      currentCard: generateCard(difficulty, []),
      roundStartedAt: serverTimestamp(),
      roundWinnerId: '',
      roundWinnerName: '',
      roundWinPoints: 0,
      roundWinWord: '',
      usedWords: [],
      scores: {},
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `rooms/${code}/games/wordaround`);
  }
}

export async function updateWordARoundSettings(
  roomCode: string,
  patch: { totalRounds?: number; difficulty?: DifficultyMode },
): Promise<void> {
  const firestore = requireDb();
  const code = sanitizeRoomCode(roomCode);
  const ref = doc(firestore, 'rooms', code, 'games', 'wordaround');
  try {
    await runTransaction(firestore, async (tx) => {
      const snap = await tx.get(ref);
      const current = snap.exists()
        ? normalizeWordARoundState(snap.data({ serverTimestamps: 'estimate' }))
        : createWaitingWordARoundState();
      const nextRounds = patch.totalRounds
        ? Math.max(3, Math.min(30, Math.round(patch.totalRounds)))
        : current.totalRounds;
      const nextDiff = patch.difficulty ?? current.difficulty;
      tx.set(ref, {
        status: 'waiting',
        roundStatus: 'active',
        roundIndex: 0,
        totalRounds: nextRounds,
        difficulty: nextDiff,
        currentCard: current.currentCard,
        roundStartedAt: serverTimestamp(),
        roundWinnerId: '',
        roundWinnerName: '',
        roundWinPoints: 0,
        roundWinWord: '',
        usedWords: [],
        scores: {},
        updatedAt: serverTimestamp(),
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `rooms/${code}/games/wordaround`);
  }
}

export async function startWordARoundMatch(
  roomCode: string,
  totalRounds: number,
  difficulty: DifficultyMode,
): Promise<void> {
  const firestore = requireDb();
  const code = sanitizeRoomCode(roomCode);
  const ref = doc(firestore, 'rooms', code, 'games', 'wordaround');
  const clampedRounds = Math.max(3, Math.min(30, Math.round(totalRounds)));

  try {
    await runTransaction(firestore, async (tx) => {
      const snap = await tx.get(ref);
      const prevUsed = snap.exists()
        ? normalizeWordARoundState(snap.data({ serverTimestamps: 'estimate' })).usedWords
        : [];
      const firstCard = generateCard(difficulty, prevUsed);
      const firstWords = [firstCard.outerWord, firstCard.middleWord, firstCard.innerWord];

      tx.set(ref, {
        status: 'playing',
        roundStatus: 'active',
        roundIndex: 1,
        totalRounds: clampedRounds,
        difficulty,
        currentCard: firstCard,
        roundStartedAt: serverTimestamp(),
        roundWinnerId: '',
        roundWinnerName: '',
        roundWinPoints: 0,
        roundWinWord: '',
        usedWords: firstWords,
        scores: {},
        updatedAt: serverTimestamp(),
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `rooms/${code}/games/wordaround`);
  }
}

export async function advanceWordARoundRound(roomCode: string): Promise<void> {
  const firestore = requireDb();
  const code = sanitizeRoomCode(roomCode);
  const ref = doc(firestore, 'rooms', code, 'games', 'wordaround');

  try {
    await runTransaction(firestore, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) return;
      const current = normalizeWordARoundState(snap.data({ serverTimestamps: 'estimate' }));
      if (current.status !== 'playing' || current.roundStatus === 'active') return;

      if (current.roundIndex >= current.totalRounds) {
        tx.update(ref, {
          status: 'finished',
          updatedAt: serverTimestamp(),
        });
        return;
      }

      const nextCard = generateCard(current.difficulty, current.usedWords);
      const nextWords = [nextCard.outerWord, nextCard.middleWord, nextCard.innerWord];
      tx.update(ref, {
        roundIndex: current.roundIndex + 1,
        roundStatus: 'active',
        currentCard: nextCard,
        roundStartedAt: serverTimestamp(),
        roundWinnerId: '',
        roundWinnerName: '',
        roundWinPoints: 0,
        roundWinWord: '',
        usedWords: [...current.usedWords, ...nextWords].slice(-90),
        updatedAt: serverTimestamp(),
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `rooms/${code}/games/wordaround`);
  }
}

async function runClaimTransaction(
  roomCode: string,
  playerUid: string,
  playerName: string,
  useBasePointsOnly: boolean,
): Promise<{ won: boolean; points: number }> {
  const firestore = requireDb();
  const code = sanitizeRoomCode(roomCode);
  const ref = doc(firestore, 'rooms', code, 'games', 'wordaround');

  return await runTransaction(firestore, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) return { won: false, points: 0 };
    const current = normalizeWordARoundState(snap.data({ serverTimestamps: 'estimate' }));
    if (
      current.status !== 'playing' ||
      current.roundStatus !== 'active' ||
      current.roundWinnerId !== ''
    ) {
      return { won: false, points: 0 };
    }

    const activeWord = getActiveWord(current.currentCard);
    // Add 1s conservative latency margin so server-clock speed bonus rules never reject
    const elapsedSec = Math.max(0, (Date.now() + 1000 - current.roundStartedAt) / 1000);
    const points = calculateRoundPoints(current.currentCard, elapsedSec, useBasePointsOnly);

    const prevScore = current.scores[playerUid] || { score: 0, cardsWon: 0, streak: 0 };
    const nextScores: Record<string, WordARoundPlayerScore> = {
      ...current.scores,
      [playerUid]: {
        score: prevScore.score + points,
        cardsWon: prevScore.cardsWon + 1,
        streak: prevScore.streak + 1,
      },
    };

    tx.update(ref, {
      roundStatus: 'won',
      roundWinnerId: playerUid,
      roundWinnerName: playerName.slice(0, 40) || 'Jugador',
      roundWinPoints: points,
      roundWinWord: activeWord,
      scores: nextScores,
      updatedAt: serverTimestamp(),
    });

    return { won: true, points };
  });
}

export async function claimWordARoundWin(
  roomCode: string,
  playerUid: string,
  playerName: string,
): Promise<{ won: boolean; points: number }> {
  try {
    return await runClaimTransaction(roomCode, playerUid, playerName, false);
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg.includes('permission-denied') || msg.includes('Missing or insufficient permissions')) {
      // Clock-skew fallback: retry with base points only (bonus = 0)
      return await runClaimTransaction(roomCode, playerUid, playerName, true);
    }
    throw err;
  }
}
