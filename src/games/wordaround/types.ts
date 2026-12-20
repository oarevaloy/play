import type { DifficultyMode, WordCard } from './words';

export type WordARoundGameStatus = 'waiting' | 'playing' | 'finished';
export type WordARoundRoundStatus = 'active' | 'won' | 'skipped';

export interface WordARoundPlayerScore {
  score: number;
  cardsWon: number;
  streak: number;
}

export interface WordARoundState {
  status: WordARoundGameStatus;
  roundStatus: WordARoundRoundStatus;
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
  scores: Record<string, WordARoundPlayerScore>;
  updatedAt: number;
}
