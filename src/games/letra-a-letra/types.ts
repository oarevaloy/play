import type { DifficultyMode, WordCard } from './words';

export type LetraGameStatus = 'waiting' | 'playing' | 'finished';
export type LetraRoundStatus = 'active' | 'won' | 'skipped';

export interface LetraPlayerScore {
  score: number;
  cardsWon: number;
  streak: number;
}

export interface LetraALetraState {
  status: LetraGameStatus;
  roundStatus: LetraRoundStatus;
  roundIndex: number;
  totalRounds: number;
  difficulty: DifficultyMode;
  currentCard: WordCard;
  roundStartedAt: number;
  roundWinnerId: string;
  roundWinnerName: string;
  roundWinPoints: number;
  roundWinWord: string;
  usedWords: string[];
  scores: Record<string, LetraPlayerScore>;
  updatedAt: number;
}
