import {
  BOARD_COUNT,
  type BoardState,
  type GuessEntry,
  type LetterState,
  MAX_CONSECUTIVE_TIMEOUTS,
  MAX_TRIES,
  type BatallaDePalabrasState,
  type PlayerInfo,
  type ScoreBreakdown,
  TURN_SECONDS,
  WORD_LENGTH,
} from './types';
import { isValidSpanishWord, normalizeSpanishWord, pickSecretWords } from './dictionary';

/** Scoring constants matching Batalla de Palabras rules */
export const SCORE_RULES = {
  NEW_EXACT: 15,
  KNOWN_EXACT: 10,
  NEW_PRESENT: 5,
  SOLVE_BONUS: 20,
} as const;

export const PLAYER_COLORS = [
  '#10b981',
  '#38bdf8',
  '#f59e0b',
  '#a78bfa',
  '#f472b6',
  '#fb923c',
  '#2dd4bf',
  '#e879f9',
] as const;

export function pickPlayerColor(index: number): string {
  return PLAYER_COLORS[index % PLAYER_COLORS.length];
}

export function createInitialBoards(secrets?: string[]): BoardState[] {
  const chosen =
    secrets && secrets.length === BOARD_COUNT ? secrets : pickSecretWords(BOARD_COUNT);
  return chosen.map((secret, index) => ({
    index,
    secret: normalizeSpanishWord(secret),
    guesses: [],
    solvedByUid: null,
    solvedByName: null,
    exhausted: false,
    revealedExact: {},
    revealedCounts: {},
  }));
}

/**
 * Standard two-pass Wordle clue evaluation (handles duplicate letters accurately).
 */
export function evaluateGuess(guessRaw: string, secretRaw: string): LetterState[] {
  const guess = normalizeSpanishWord(guessRaw);
  const secret = normalizeSpanishWord(secretRaw);
  const clues: LetterState[] = Array(WORD_LENGTH).fill('absent');
  const remaining: Record<string, number> = {};

  for (let i = 0; i < WORD_LENGTH; i++) {
    if (guess[i] === secret[i]) {
      clues[i] = 'correct';
    } else {
      remaining[secret[i]] = (remaining[secret[i]] || 0) + 1;
    }
  }

  for (let i = 0; i < WORD_LENGTH; i++) {
    if (clues[i] === 'correct') continue;
    const ch = guess[i];
    if ((remaining[ch] || 0) > 0) {
      clues[i] = 'present';
      remaining[ch] -= 1;
    }
  }

  return clues;
}

/**
 * Computes Batalla de Palabras first-to-reveal scoring for a guess on a board.
 */
export function computeScoreAndDiscovery(
  board: BoardState,
  guess: string,
  clues: LetterState[],
): {
  breakdown: ScoreBreakdown;
  nextRevealedExact: Record<string, string>;
  nextRevealedCounts: Record<string, number>;
} {
  const nextExact: Record<string, string> = { ...board.revealedExact };
  const nextCounts: Record<string, number> = { ...board.revealedCounts };

  const matchedInGuess: Record<string, number> = {};
  let exactNew = 0;
  let exactKnown = 0;
  let presentNew = 0;

  const availableKnownCopies: Record<string, number> = { ...board.revealedCounts };
  for (const pos of Object.keys(board.revealedExact)) {
    const ch = board.revealedExact[pos];
    if ((availableKnownCopies[ch] || 0) > 0) {
      availableKnownCopies[ch] -= 1;
    }
  }

  for (let i = 0; i < WORD_LENGTH; i++) {
    const ch = guess[i];
    if (clues[i] === 'correct') {
      matchedInGuess[ch] = (matchedInGuess[ch] || 0) + 1;
      const posKey = String(i);
      if (!board.revealedExact[posKey]) {
        if ((availableKnownCopies[ch] || 0) > 0) {
          exactKnown += SCORE_RULES.KNOWN_EXACT;
          availableKnownCopies[ch] -= 1;
        } else {
          exactNew += SCORE_RULES.NEW_EXACT;
        }
        nextExact[posKey] = ch;
      }
    } else if (clues[i] === 'present') {
      matchedInGuess[ch] = (matchedInGuess[ch] || 0) + 1;
    }
  }

  for (const ch of Object.keys(matchedInGuess)) {
    const prevCount = board.revealedCounts[ch] || 0;
    const totalNow = matchedInGuess[ch];
    if (totalNow > prevCount) {
      const prevExactCount = Object.values(board.revealedExact).filter((l) => l === ch).length;
      const newlyLockedExact =
        Object.values(nextExact).filter((l) => l === ch).length - prevExactCount;
      const alreadyCountedNewExact = Math.max(
        0,
        newlyLockedExact - ((board.revealedCounts[ch] || 0) - prevExactCount),
      );
      const additionalNewPresent = Math.max(
        0,
        totalNow - prevCount - Math.max(0, alreadyCountedNewExact),
      );
      presentNew += additionalNewPresent * SCORE_RULES.NEW_PRESENT;
      nextCounts[ch] = totalNow;
    }
  }

  const isSolved = clues.every((c) => c === 'correct');
  const solveBonus = isSolved ? SCORE_RULES.SOLVE_BONUS : 0;

  return {
    breakdown: {
      exactNew,
      exactKnown,
      presentNew,
      solveBonus,
      total: exactNew + exactKnown + presentNew + solveBonus,
      isSolved,
    },
    nextRevealedExact: nextExact,
    nextRevealedCounts: nextCounts,
  };
}

export function isBoardClosed(board: BoardState): boolean {
  return Boolean(board.solvedByUid) || board.exhausted || board.guesses.length >= MAX_TRIES;
}

export function areAllBoardsClosed(boards: BoardState[]): boolean {
  return boards.every(isBoardClosed);
}

export function getKeyboardStates(board: BoardState): Record<string, LetterState> {
  const states: Record<string, LetterState> = {};
  const priority: Record<LetterState, number> = { absent: 1, present: 2, correct: 3 };
  for (const guess of board.guesses) {
    for (let i = 0; i < WORD_LENGTH; i++) {
      const ch = guess.word[i];
      const clue = guess.clues[i];
      if (!states[ch] || priority[clue] > priority[states[ch]]) {
        states[ch] = clue;
      }
    }
  }
  return states;
}

export function validateGuessOnBoard(
  board: BoardState,
  rawWord: string,
): { ok: true; word: string } | { ok: false; reason: string } {
  const word = normalizeSpanishWord(rawWord);
  if (isBoardClosed(board)) {
    return { ok: false, reason: 'Este tablero ya está cerrado.' };
  }
  if (word.length !== WORD_LENGTH) {
    return { ok: false, reason: 'La palabra debe tener 5 letras.' };
  }
  if (!isValidSpanishWord(word)) {
    return { ok: false, reason: 'Esa palabra no está en el diccionario.' };
  }
  if (board.guesses.some((g) => g.word === word)) {
    return { ok: false, reason: 'Ya se intentó esa palabra en este tablero.' };
  }
  return { ok: true, word };
}

export function applyGuessToGame(
  game: BatallaDePalabrasState,
  playerUid: string,
  boardIndex: number,
  rawWord: string,
  now: number = Date.now(),
): { nextGame: BatallaDePalabrasState; breakdown: ScoreBreakdown; clues: LetterState[] } {
  if (game.status !== 'playing') {
    throw new Error('La partida no está en curso.');
  }
  if (game.currentTurnUid !== playerUid) {
    throw new Error('No es tu turno.');
  }
  const board = game.boards[boardIndex];
  if (!board) {
    throw new Error('Tablero inválido.');
  }
  const validation = validateGuessOnBoard(board, rawWord);
  if (!validation.ok) {
    throw new Error(validation.reason);
  }
  const player = game.players[playerUid];
  if (!player) {
    throw new Error('No participas en esta ronda.');
  }

  const word = validation.word;
  const clues = evaluateGuess(word, board.secret);
  const { breakdown, nextRevealedExact, nextRevealedCounts } = computeScoreAndDiscovery(
    board,
    word,
    clues,
  );

  const entry: GuessEntry = {
    word,
    clues,
    byUid: playerUid,
    byName: player.name,
    points: breakdown.total,
    at: now,
  };

  const nextGuesses = [...board.guesses, entry];
  const nextExhausted = !breakdown.isSolved && nextGuesses.length >= MAX_TRIES;

  const updatedBoard: BoardState = {
    ...board,
    guesses: nextGuesses,
    solvedByUid: breakdown.isSolved ? playerUid : board.solvedByUid,
    solvedByName: breakdown.isSolved ? player.name : board.solvedByName,
    exhausted: nextExhausted,
    revealedExact: nextRevealedExact,
    revealedCounts: nextRevealedCounts,
  };

  const nextBoards = game.boards.map((b, i) => (i === boardIndex ? updatedBoard : b));
  const finished = areAllBoardsClosed(nextBoards);

  const nextOrder = game.playerOrder.length > 0 ? game.playerOrder : Object.keys(game.players);
  const nextTurnIndex = finished
    ? game.currentTurnIndex
    : (game.currentTurnIndex + 1) % nextOrder.length;
  const nextTurnUid = finished ? null : nextOrder[nextTurnIndex];

  const updatedPlayer: PlayerInfo = {
    ...player,
    score: player.score + breakdown.total,
    wordsSolved: player.wordsSolved + (breakdown.isSolved ? 1 : 0),
    turnsPlayed: player.turnsPlayed + 1,
  };

  const lastEvent = breakdown.isSolved
    ? {
        type: 'solve' as const,
        playerName: player.name,
        boardIndex,
        word,
        points: breakdown.total,
        at: now,
      }
    : nextExhausted
      ? {
          type: 'exhaust' as const,
          playerName: player.name,
          boardIndex,
          word,
          points: breakdown.total,
          at: now,
        }
      : {
          type: 'guess' as const,
          playerName: player.name,
          boardIndex,
          word,
          points: breakdown.total,
          at: now,
        };

  const nextGame: BatallaDePalabrasState = {
    ...game,
    boards: nextBoards,
    players: { ...game.players, [playerUid]: updatedPlayer },
    status: finished ? 'finished' : 'playing',
    currentTurnIndex: nextTurnIndex,
    currentTurnUid: nextTurnUid,
    turnStartedAt: now,
    consecutiveTimeouts: 0,
    roundNumber: game.roundNumber + 1,
    pendingGuess: null,
    lastEvent,
    updatedAt: now,
  };

  return { nextGame, breakdown, clues };
}

export function applyTimeoutToGame(
  game: BatallaDePalabrasState,
  now: number = Date.now(),
): BatallaDePalabrasState {
  if (game.status !== 'playing') return game;
  const activeUid = game.currentTurnUid;
  const activeName = activeUid ? game.players[activeUid]?.name || 'Jugador' : 'Jugador';
  const nextTimeouts = game.consecutiveTimeouts + 1;
  const finished = nextTimeouts >= MAX_CONSECUTIVE_TIMEOUTS;

  const nextOrder = game.playerOrder.length > 0 ? game.playerOrder : Object.keys(game.players);
  const nextTurnIndex = finished
    ? game.currentTurnIndex
    : (game.currentTurnIndex + 1) % nextOrder.length;
  const nextTurnUid = finished ? null : nextOrder[nextTurnIndex];

  return {
    ...game,
    status: finished ? 'finished' : 'playing',
    currentTurnIndex: nextTurnIndex,
    currentTurnUid: nextTurnUid,
    turnStartedAt: now,
    consecutiveTimeouts: nextTimeouts,
    roundNumber: game.roundNumber + 1,
    pendingGuess: null,
    lastEvent: {
      type: finished ? 'finish' : 'timeout',
      playerName: activeName,
      at: now,
    },
    updatedAt: now,
  };
}

export function getSortedLeaderboard(game: BatallaDePalabrasState): PlayerInfo[] {
  return Object.values(game.players).sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (b.wordsSolved !== a.wordsSolved) return b.wordsSolved - a.wordsSolved;
    return a.joinedAt - b.joinedAt;
  });
}

export function createWaitingGameState(
  turnDurationSec = TURN_SECONDS,
  now = Date.now(),
): BatallaDePalabrasState {
  return {
    status: 'waiting',
    players: {},
    playerOrder: [],
    boards: createInitialBoards(),
    currentTurnIndex: 0,
    currentTurnUid: null,
    turnStartedAt: now,
    turnDurationSec,
    consecutiveTimeouts: 0,
    roundNumber: 0,
    pendingGuess: null,
    lastEvent: null,
    updatedAt: now,
  };
}
