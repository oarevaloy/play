import { describe, expect, it } from 'vitest';
import { calculateRoundScores, validateCue } from './rules';
import { applyCue1, applyGuess, createStartedMatch } from './transitions';
import { INITIAL_MATCH_STATE } from './types';

describe('Loyolas rules & transitions', () => {
  it('validates cues and blocks basic color names and coordinates', () => {
    expect(validateCue('Flamenco', 1).valid).toBe(true);
    expect(validateCue('Atardecer coral', 1).valid).toBe(false);
    expect(validateCue('Atardecer coral', 2).valid).toBe(true);
    expect(validateCue('rojo', 1).valid).toBe(false);
    expect(validateCue('G14', 1).valid).toBe(false);
  });

  it('computes Chebyshev distance scoring and cue giver bonus', () => {
    const summary = calculateRoundScores(1, 'p1', 'E5', 'Flamenco', 'Sol', [
      { playerId: 'p2', cellId: 'E5', round: 1, placedAt: 1 }, // exact: 3
      { playerId: 'p3', cellId: 'D4', round: 1, placedAt: 2 }, // dist 1: 2
      { playerId: 'p4', cellId: 'C3', round: 1, placedAt: 3 }, // dist 2: 1
      { playerId: 'p5', cellId: 'A1', round: 1, placedAt: 4 }, // dist 4: 0
    ]);
    expect(summary.pointsAwarded.p2).toBe(3);
    expect(summary.pointsAwarded.p3).toBe(2);
    expect(summary.pointsAwarded.p4).toBe(1);
    expect(summary.pointsAwarded.p5).toBeUndefined();
    expect(summary.pointsAwarded.p1).toBe(2); // 2 markers inside 3x3 frame
    expect(summary.exactHits).toEqual(['p2']);
  });

  it('waits for all players in simultaneous mode even when players guess out of order', () => {
    const base = {
      ...INITIAL_MATCH_STATE,
      settings: { roundsPerPlayer: 1, turnMode: 'simultaneous' as const },
    };
    const started = createStartedMatch(base, ['p1', 'p2', 'p3', 'p4']);
    const afterCue = applyCue1(started, started.cardChoices[0], 'Menta');
    expect(afterCue.phase).toBe('guess1');
    expect(afterCue.guessQueue).toEqual(['p2', 'p3', 'p4']);

    // p4 guesses first (out of order) — should NOT advance to cue2 prematurely
    const g1 = applyGuess(afterCue, 'p4', 'A1');
    expect(g1.phase).toBe('guess1');
    expect(g1.markers).toHaveLength(1);

    const g2 = applyGuess(g1, 'p3', 'A2');
    expect(g2.phase).toBe('guess1');
    expect(g2.markers).toHaveLength(2);

    const g3 = applyGuess(g2, 'p2', 'A3');
    expect(g3.phase).toBe('cue2');
    expect(g3.markers).toHaveLength(3);
  });
});
