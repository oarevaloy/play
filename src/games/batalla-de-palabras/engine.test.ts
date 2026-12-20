import { describe, expect, it } from 'vitest';
import { isValidSpanishWord, normalizeSpanishWord } from './dictionary';
import {
  applyGuessToGame,
  applyTimeoutToGame,
  computeScoreAndDiscovery,
  createInitialBoards,
  createWaitingGameState,
  evaluateGuess,
  getSortedLeaderboard,
} from './engine';
import type { BatallaDePalabrasState } from './types';

describe('Batalla de Palabras dictionary & normalization', () => {
  it('strips Spanish accents while preserving Ñ', () => {
    expect(normalizeSpanishWord('árbol')).toBe('ARBOL');
    expect(normalizeSpanishWord('sueño')).toBe('SUEÑO');
    expect(normalizeSpanishWord('piñón')).toBe('PIÑON');
    expect(normalizeSpanishWord('pingü')).toBe('PINGU');
  });

  it('validates 5-letter Spanish words', () => {
    expect(isValidSpanishWord('libro')).toBe(true);
    expect(isValidSpanishWord('perro')).toBe(true);
    expect(isValidSpanishWord('árbol')).toBe(true);
    expect(isValidSpanishWord('sueño')).toBe(true);
    expect(isValidSpanishWord('zzzzz')).toBe(false);
    expect(isValidSpanishWord('sol')).toBe(false);
  });
});

describe('Batalla de Palabras evaluateGuess', () => {
  it('evaluates exact, present, and absent letters accurately', () => {
    expect(evaluateGuess('CASAS', 'CASAS')).toEqual([
      'correct',
      'correct',
      'correct',
      'correct',
      'correct',
    ]);
    expect(evaluateGuess('BARRO', 'PERAS')).toEqual([
      'absent',
      'present',
      'correct',
      'absent',
      'absent',
    ]);
    expect(evaluateGuess('CARRO', 'MOROS')).toEqual([
      'absent',
      'absent',
      'correct',
      'absent',
      'present',
    ]);
  });
});

describe('Batalla de Palabras computeScoreAndDiscovery', () => {
  it('awards 95 points for solving a board on the first turn', () => {
    const board = createInitialBoards(['PERRO', 'CASAS', 'ARBOL', 'NUBES'])[0];
    const clues = evaluateGuess('PERRO', 'PERRO');
    const { breakdown } = computeScoreAndDiscovery(board, 'PERRO', clues);
    expect(breakdown.exactNew).toBe(75);
    expect(breakdown.solveBonus).toBe(20);
    expect(breakdown.total).toBe(95);
    expect(breakdown.isSolved).toBe(true);
  });

  it('scores yellow-to-green promotion as known exact (+10) instead of new exact (+15)', () => {
    const board = createInitialBoards(['PERRO', 'CASAS', 'ARBOL', 'NUBES'])[0];
    const clues1 = evaluateGuess('ROSAS', 'PERRO');
    const step1 = computeScoreAndDiscovery(board, 'ROSAS', clues1);
    expect(step1.breakdown.presentNew).toBe(10); // R and O present

    const boardAfter1 = {
      ...board,
      revealedExact: step1.nextRevealedExact,
      revealedCounts: step1.nextRevealedCounts,
    };
    const clues2 = evaluateGuess('PERRO', 'PERRO');
    const step2 = computeScoreAndDiscovery(boardAfter1, 'PERRO', clues2);
    // 2 known exact (1 R + 1 O = 20), 3 new exact (P, E, 2nd R = 45), solve bonus (20) => 85
    expect(step2.breakdown.exactKnown).toBe(20);
    expect(step2.breakdown.exactNew).toBe(45);
    expect(step2.breakdown.solveBonus).toBe(20);
    expect(step2.breakdown.total).toBe(85);
  });

  it('gives zero points for re-evaluating already-revealed exact letters', () => {
    const board = createInitialBoards(['PERRO', 'CASAS', 'ARBOL', 'NUBES'])[0];
    board.revealedExact = { '0': 'P', '1': 'E' };
    board.revealedCounts = { P: 1, E: 1 };
    const clues = evaluateGuess('PECES', 'PERRO');
    const { breakdown } = computeScoreAndDiscovery(board, 'PECES', clues);
    expect(breakdown.total).toBe(0);
  });
});

describe('Batalla de Palabras room transitions', () => {
  const makePlayingGame = (): BatallaDePalabrasState => ({
    ...createWaitingGameState(35, 1000),
    status: 'playing',
    boards: createInitialBoards(['PERRO', 'CASAS', 'ARBOL', 'NUBES']),
    players: {
      u1: {
        uid: 'u1',
        name: 'Ana',
        score: 0,
        isHost: true,
        isAnonymous: false,
        color: '#10b981',
        joinedAt: 1000,
        wordsSolved: 0,
        turnsPlayed: 0,
      },
      u2: {
        uid: 'u2',
        name: 'Luis',
        score: 0,
        isHost: false,
        isAnonymous: true,
        color: '#38bdf8',
        joinedAt: 1001,
        wordsSolved: 0,
        turnsPlayed: 0,
      },
    },
    playerOrder: ['u1', 'u2'],
    currentTurnIndex: 0,
    currentTurnUid: 'u1',
    roundNumber: 1,
  });

  it('advances round-robin turns, updates score & solvedBy, and sorts leaderboard', () => {
    const game = makePlayingGame();
    const { nextGame, breakdown } = applyGuessToGame(game, 'u1', 0, 'PERRO', 2000);
    expect(breakdown.total).toBe(95);
    expect(nextGame.boards[0].solvedByUid).toBe('u1');
    expect(nextGame.currentTurnUid).toBe('u2');
    expect(nextGame.players.u1.score).toBe(95);
    expect(getSortedLeaderboard(nextGame)[0].uid).toBe('u1');
  });

  it('finishes match after 6 consecutive timeouts', () => {
    let game = makePlayingGame();
    for (let i = 0; i < 6; i++) {
      game = applyTimeoutToGame(game, 2000 + i * 35000);
    }
    expect(game.status).toBe('finished');
    expect(game.currentTurnUid).toBeNull();
    expect(game.consecutiveTimeouts).toBe(6);
  });
});
