export const WORD_LENGTH = 5;
export const MAX_TRIES = 6;
export const BOARD_COUNT = 4;
export const TURN_SECONDS = 35;
export const MAX_PLAYERS = 8;
export const MAX_CONSECUTIVE_TIMEOUTS = 6;

export type LetterState = 'correct' | 'present' | 'absent';
export type GameStatus = 'waiting' | 'playing' | 'finished';

export interface GuessEntry {
  word: string;
  clues: LetterState[];
  byUid: string;
  byName: string;
  points: number;
  at: number;
}

export interface BoardState {
  index: number;
  secret: string;
  guesses: GuessEntry[];
  solvedByUid: string | null;
  solvedByName: string | null;
  exhausted: boolean;
  revealedExact: Record<string, string>;
  revealedCounts: Record<string, number>;
}

export interface PlayerInfo {
  uid: string;
  name: string;
  score: number;
  isHost: boolean;
  isAnonymous: boolean;
  color: string;
  joinedAt: number;
  wordsSolved: number;
  turnsPlayed: number;
}

export interface LastEvent {
  type: 'guess' | 'solve' | 'exhaust' | 'timeout' | 'start' | 'finish';
  playerName: string;
  boardIndex?: number;
  word?: string;
  points?: number;
  at: number;
}

export interface PendingGuess {
  boardIndex: number;
  word: string;
  byUid: string;
  roundNumber: number;
}

export interface BatallaDePalabrasState {
  status: GameStatus;
  players: Record<string, PlayerInfo>;
  playerOrder: string[];
  boards: BoardState[];
  currentTurnIndex: number;
  currentTurnUid: string | null;
  turnStartedAt: number;
  turnDurationSec: number;
  consecutiveTimeouts: number;
  roundNumber: number;
  pendingGuess: PendingGuess | null;
  lastEvent: LastEvent | null;
  updatedAt: number;
}

export interface ScoreBreakdown {
  exactNew: number;
  exactKnown: number;
  presentNew: number;
  solveBonus: number;
  total: number;
  isSolved: boolean;
}
