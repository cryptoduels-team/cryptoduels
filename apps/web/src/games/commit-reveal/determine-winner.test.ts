import { describe, expect, it } from 'vitest';
import {
  beats,
  CHOICE_LABELS,
  type Choice,
  determineWinner,
  getChoiceLabel,
} from './determine-winner.js';

describe('determineWinner', () => {
  // All 9 pairs of RPS choices
  const pairs: [Choice, Choice, 1 | 2][] = [
    // Rock(0) matchups
    [0, 0, 1], // tie → 1
    [0, 1, 2], // Rock vs Paper → P2 wins
    [0, 2, 1], // Rock vs Scissors → P1 wins

    // Paper(1) matchups
    [1, 0, 1], // Paper vs Rock → P1 wins
    [1, 1, 1], // tie → 1
    [1, 2, 2], // Paper vs Scissors → P2 wins

    // Scissors(2) matchups
    [2, 0, 2], // Scissors vs Rock → P2 wins
    [2, 1, 1], // Scissors vs Paper → P1 wins
    [2, 2, 1], // tie → 1
  ];

  it.each(pairs)('determineWinner(%s, %s) → %s', (c1, c2, expected) => {
    expect(determineWinner(c1, c2)).toBe(expected);
  });

  // Verify the parity property: (c2 + 1) % 3 === c1 ↔ P1 wins
  it('parity property: P1 wins iff (c2+1)%3 === c1', () => {
    for (let c1 = 0; c1 <= 2; c1++) {
      for (let c2 = 0; c2 <= 2; c2++) {
        const winner = determineWinner(c1 as Choice, c2 as Choice);
        const parity = (c2 + 1) % 3 === c1;
        if (c1 === c2) {
          // Tie: always returns 1
          expect(winner).toBe(1);
        } else {
          if (parity) {
            expect(winner).toBe(1);
          } else {
            expect(winner).toBe(2);
          }
        }
      }
    }
  });

  // Non-tie cases: verify (c2 + 1) % 3 === c1 for all non-tie pairs
  it('non-tie: (c2+1)%3 === c1 implies P1 wins', () => {
    for (let c1 = 0; c1 <= 2; c1++) {
      for (let c2 = 0; c2 <= 2; c2++) {
        if (c1 === c2) continue;
        const winner = determineWinner(c1 as Choice, c2 as Choice);
        const expectedP1Wins = (c2 + 1) % 3 === c1;
        expect(winner).toBe(expectedP1Wins ? 1 : 2);
      }
    }
  });

  // Deterministic tiebreak
  it('ties always return 1 (deterministic)', () => {
    expect(determineWinner(0, 0)).toBe(1);
    expect(determineWinner(1, 1)).toBe(1);
    expect(determineWinner(2, 2)).toBe(1);
  });
});

describe('beats', () => {
  it('Rock beats Scissors', () => expect(beats(0, 2)).toBe(true));
  it('Paper beats Rock', () => expect(beats(1, 0)).toBe(true));
  it('Scissors beats Paper', () => expect(beats(2, 1)).toBe(true));

  it('Rock does not beat Paper', () => expect(beats(0, 1)).toBe(false));
  it('Paper does not beat Scissors', () => expect(beats(1, 2)).toBe(false));
  it('Scissors does not beat Rock', () => expect(beats(2, 0)).toBe(false));

  it('same choice is not "beats"', () => {
    expect(beats(0, 0)).toBe(false);
    expect(beats(1, 1)).toBe(false);
    expect(beats(2, 2)).toBe(false);
  });
});

describe('getChoiceLabel', () => {
  it('returns "Piedra" for 0', () => expect(getChoiceLabel(0)).toBe('Piedra'));
  it('returns "Papel" for 1', () => expect(getChoiceLabel(1)).toBe('Papel'));
  it('returns "Tijeras" for 2', () => expect(getChoiceLabel(2)).toBe('Tijeras'));

  it('CHOICE_LABELS has 3 entries', () => expect(CHOICE_LABELS.length).toBe(3));
});
