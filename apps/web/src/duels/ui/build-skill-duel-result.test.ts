/**
 * Unit tests for buildSkillDuelResult — pure helper that maps GameResult to DuelResult.
 *
 * TDD RED phase: this test is written BEFORE the helper exists.
 * Covers:
 *  - win (result.winnerId === playerAddress)
 *  - lose (result.winnerId !== playerAddress)
 *  - draw (result.isTie === true)
 *  - playerResult/opponentResult display mapping for each outcome
 *  - prize/entry/fee pulled from tier
 *  - '0.00' fallback when tier is undefined
 *  - txHash is always ''
 */

import { describe, expect, it } from 'vitest';
import { buildSkillDuelResult } from '@/duels/ui/build-skill-duel-result';
import type { GameResult } from '@/games/types';

const PLAYER = '0xplayer000000000000000000000000000000000a' as const;
const OPPONENT = '0xopponentbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb' as const;

const mockTier = {
  id: 1,
  amount: '1.00',
  prizePool: '1.94',
  fee: '0.06',
  feeLabel: '3% comisión',
  feeBps: 300,
} as const;

function makeResult(overrides: Partial<GameResult> = {}): GameResult {
  return {
    winnerId: PLAYER,
    loserId: OPPONENT,
    winnerDisplay: 'Jaque mate',
    loserDisplay: 'Derrota',
    isTie: false,
    ...overrides,
  };
}

describe('buildSkillDuelResult — outcome mapping', () => {
  it('BSR.1 — win: winnerId === playerAddress → outcome=win', () => {
    const result = buildSkillDuelResult(makeResult({ winnerId: PLAYER }), PLAYER, mockTier);
    expect(result.outcome).toBe('win');
  });

  it('BSR.2 — lose: winnerId !== playerAddress, not tie → outcome=lose', () => {
    const result = buildSkillDuelResult(
      makeResult({ winnerId: OPPONENT, loserId: PLAYER }),
      PLAYER,
      mockTier,
    );
    expect(result.outcome).toBe('lose');
  });

  it('BSR.3 — draw: isTie === true → outcome=draw', () => {
    const result = buildSkillDuelResult(
      makeResult({ isTie: true, winnerDisplay: 'Tablas', loserDisplay: 'Tablas' }),
      PLAYER,
      mockTier,
    );
    expect(result.outcome).toBe('draw');
  });

  it('BSR.10 — win with case-mismatched winnerId: worker sends lowercase, playerAddress is EIP-55 checksummed → outcome=win', () => {
    // Regression for the chess result inversion: the worker emits chess:game_over.winner
    // lowercased, while useAccount() returns the EIP-55 checksummed form. A strict ===
    // made the on-chain WINNER render "Perdiste". Address comparison MUST be case-insensitive.
    const checksummed = '0x70997970C51812dc3A010C7d01b50e0d17dc79C8' as const;
    const lowercased = '0x70997970c51812dc3a010c7d01b50e0d17dc79c8' as const;
    const result = buildSkillDuelResult(
      makeResult({ winnerId: lowercased }),
      checksummed,
      mockTier,
    );
    expect(result.outcome).toBe('win');
  });
});

describe('buildSkillDuelResult — display mapping (playerResult/opponentResult)', () => {
  it('BSR.4 — win: playerResult=winnerDisplay, opponentResult=loserDisplay', () => {
    const result = buildSkillDuelResult(
      makeResult({ winnerId: PLAYER, winnerDisplay: 'Jaque mate', loserDisplay: 'Derrota' }),
      PLAYER,
      mockTier,
    );
    expect(result.playerResult).toBe('Jaque mate');
    expect(result.opponentResult).toBe('Derrota');
  });

  it('BSR.5 — lose: playerResult=loserDisplay, opponentResult=winnerDisplay', () => {
    const result = buildSkillDuelResult(
      makeResult({
        winnerId: OPPONENT,
        loserId: PLAYER,
        winnerDisplay: 'Jaque mate',
        loserDisplay: 'Derrota',
      }),
      PLAYER,
      mockTier,
    );
    expect(result.playerResult).toBe('Derrota');
    expect(result.opponentResult).toBe('Jaque mate');
  });

  it('BSR.6 — draw: playerResult=winnerDisplay, opponentResult=loserDisplay (distinct strings pin the asymmetric mapping)', () => {
    // A real tie still has DISTINCT displays — e.g. Dice resolves a tie via a
    // tiebreaker, so winnerDisplay/loserDisplay differ. Identical strings would
    // make this test tautological and miss a swapped-branch regression.
    const result = buildSkillDuelResult(
      makeResult({
        isTie: true,
        winnerDisplay: 'Gana en desempate',
        loserDisplay: 'Pierde en desempate',
      }),
      PLAYER,
      mockTier,
    );
    expect(result.playerResult).toBe('Gana en desempate');
    expect(result.opponentResult).toBe('Pierde en desempate');
  });
});

describe('buildSkillDuelResult — tier values', () => {
  it('BSR.7 — prize comes from tier.prizePool (even on a lose)', () => {
    const result = buildSkillDuelResult(
      makeResult({ winnerId: OPPONENT, loserId: PLAYER }),
      PLAYER,
      mockTier,
    );
    expect(result.prizeAmount).toBe('1.94');
    expect(result.entryAmount).toBe('1.00');
    expect(result.feeAmount).toBe('0.06');
  });

  it('BSR.8 — tier undefined → all amounts default to "0.00"', () => {
    const result = buildSkillDuelResult(makeResult(), PLAYER, undefined);
    expect(result.prizeAmount).toBe('0.00');
    expect(result.entryAmount).toBe('0.00');
    expect(result.feeAmount).toBe('0.00');
  });

  it('BSR.9 — txHash is always empty string', () => {
    const result = buildSkillDuelResult(makeResult(), PLAYER, mockTier);
    expect(result.txHash).toBe('');
  });
});
