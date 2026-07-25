import { describe, expect, it } from 'vitest';
import { REROLL_LOSER_FACE, REROLL_WINNER_FACE, resolveDiceFaces } from '@/games/dice/dice-faces';
import type { DicePhase } from '@/games/dice/useDicePhaseSequence';

const baseInput = {
  myRoll: 5 as const,
  opponentRoll: 3 as const,
  tiedValue: 4 as const,
  isTie: false,
  isPlayerWinner: true,
};

describe('resolveDiceFaces', () => {
  it.each<DicePhase>(['suspense', 'rolling'])(
    'shows raw rolls before any reveal (phase=%s)',
    (phase) => {
      const out = resolveDiceFaces({ ...baseInput, phase });
      expect(out).toEqual({
        myFace: 5,
        opponentFace: 3,
        displayMy: 5,
        displayOpponent: 3,
      });
    },
  );

  it.each<DicePhase>(['tied-reveal', 'tie-text'])(
    'collapses both dice to the tied value (phase=%s)',
    (phase) => {
      const out = resolveDiceFaces({ ...baseInput, isTie: true, phase });
      expect(out).toEqual({
        myFace: 4,
        opponentFace: 4,
        displayMy: 4,
        displayOpponent: 4,
      });
    },
  );

  it('non-tie reveal shows the actual rolls', () => {
    const out = resolveDiceFaces({ ...baseInput, phase: 'reveal' });
    expect(out).toEqual({
      myFace: 5,
      opponentFace: 3,
      displayMy: 5,
      displayOpponent: 3,
    });
  });

  it('tie reveal with player winner: my face=6, opponent face=1', () => {
    const out = resolveDiceFaces({
      ...baseInput,
      isTie: true,
      isPlayerWinner: true,
      phase: 'reroll-reveal',
    });
    expect(out.myFace).toBe(REROLL_WINNER_FACE);
    expect(out.opponentFace).toBe(REROLL_LOSER_FACE);
    expect(out.displayMy).toBe(REROLL_WINNER_FACE);
    expect(out.displayOpponent).toBe(REROLL_LOSER_FACE);
  });

  it('tie reveal with opponent winner: my face=1, opponent face=6', () => {
    const out = resolveDiceFaces({
      ...baseInput,
      isTie: true,
      isPlayerWinner: false,
      phase: 'reveal',
    });
    expect(out.myFace).toBe(REROLL_LOSER_FACE);
    expect(out.opponentFace).toBe(REROLL_WINNER_FACE);
  });

  it('feedback phase mirrors reveal logic (tie + non-tie)', () => {
    const nonTie = resolveDiceFaces({ ...baseInput, phase: 'feedback' });
    expect(nonTie).toEqual({
      myFace: 5,
      opponentFace: 3,
      displayMy: 5,
      displayOpponent: 3,
    });

    const tie = resolveDiceFaces({
      ...baseInput,
      isTie: true,
      isPlayerWinner: true,
      phase: 'feedback',
    });
    expect(tie.myFace).toBe(REROLL_WINNER_FACE);
    expect(tie.opponentFace).toBe(REROLL_LOSER_FACE);
  });

  it('reroll-tumble (mid-tumble pre-reveal) shows raw rolls, not reroll faces', () => {
    const out = resolveDiceFaces({
      ...baseInput,
      isTie: true,
      isPlayerWinner: true,
      phase: 'reroll-tumble',
    });
    expect(out.myFace).toBe(5);
    expect(out.opponentFace).toBe(3);
  });
});
