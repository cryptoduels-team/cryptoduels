import { describe, expect, it } from 'vitest';
import { resolveDiceFaces } from '@/games/dice/dice-faces';

const baseInput = {
  myRoll: 5 as const,
  opponentRoll: 3 as const,
};

describe('resolveDiceFaces', () => {
  it('returns raw rolls for every phase', () => {
    const out = resolveDiceFaces(baseInput);
    expect(out).toEqual({
      myFace: 5,
      opponentFace: 3,
      displayMy: 5,
      displayOpponent: 3,
    });
  });
});
