import { describe, expect, it } from 'vitest';
import {
  generateCard,
  getActiveWord,
  INNER_WORDS,
  MIDDLE_WORDS,
  OUTER_WORDS,
  toRingLetters,
} from './words';
import { calculateRoundPoints } from './service';

describe('Letra a Letra deck & scoring', () => {
  it('loads 5,000 Spanish words across the three rings', () => {
    expect(INNER_WORDS.length + MIDDLE_WORDS.length + OUTER_WORDS.length).toBe(5000);
  });

  it('generates valid cards with non-zero offsets and ring letters preserving Ñ', () => {
    const card = generateCard('mixto', []);
    expect(card.outerOffset).toBeGreaterThan(0);
    expect(card.middleOffset).toBeGreaterThan(0);
    expect(card.innerOffset).toBeGreaterThan(0);
    expect(getActiveWord(card).length).toBeGreaterThanOrEqual(5);
    expect(toRingLetters('montaña')).toEqual(['M', 'O', 'N', 'T', 'A', 'Ñ', 'A']);
  });

  it('computes speed bonus decaying linearly over 20s and respects base-only fallback', () => {
    const outerCard = generateCard('dificil', []);
    expect(calculateRoundPoints(outerCard, 0)).toBe(150);
    expect(calculateRoundPoints(outerCard, 10)).toBe(125);
    expect(calculateRoundPoints(outerCard, 25)).toBe(100);
    expect(calculateRoundPoints(outerCard, 0, true)).toBe(100);
  });
});
