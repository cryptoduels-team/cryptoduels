import { MOCK_TIERS } from '@/lobby/data/mock-lobby';
import { interpretResult as coinFlipInterpret } from '@/games/coin-flip/resolver';
import type { DuelResult } from '@/duels/types';

export const RESOLVE_DURATION_MS = 3000;

export const MOCK_OPPONENT_ADDRESS = '0xB2e14a8c91f3d4E6789aAbB0123456789aBcDeF0';

// Placeholder player address used when no wallet is connected.
const MOCK_PLAYER_ADDRESS = '0x7a3F0000000000000000000000000000000000012';

// Non-coin-flip games: static value pools for games without plugins yet.
const MOCK_RESULTS_BY_GAME: Record<number, { playerValues: string[]; opponentValues: string[] }> = {
  // Dice Roll: 1–6
  1: {
    playerValues: ['1', '2', '3', '4', '5', '6'],
    opponentValues: ['1', '2', '3', '4', '5', '6'],
  },
  // Higher/Lower: 1–100 (sample values)
  2: {
    playerValues: ['87', '34', '65', '12', '91', '47', '73', '28'],
    opponentValues: ['42', '78', '19', '56', '83', '31', '62', '95'],
  },
};

function randomFrom<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function mockTxHash(): string {
  const hex = '0123456789abcdef';
  return '0x' + Array.from({ length: 64 }, () => randomFrom(hex.split(''))).join('');
}

export function generateMockResult(gameId: number, tierId: number): DuelResult {
  const tier = MOCK_TIERS.find((t) => t.id === tierId) ?? MOCK_TIERS[0];

  if (gameId === 0) {
    // Coin Flip — derive outcome from resolver so mock stays consistent with animation.
    const seed = BigInt(Date.now());
    const resolved = coinFlipInterpret(seed, [MOCK_PLAYER_ADDRESS, MOCK_OPPONENT_ADDRESS]);
    const outcome: 'win' | 'lose' =
      resolved.winnerId === MOCK_PLAYER_ADDRESS ? 'win' : 'lose';

    return {
      outcome,
      playerResult: outcome === 'win' ? resolved.winnerDisplay : resolved.loserDisplay,
      opponentResult: outcome === 'win' ? resolved.loserDisplay : resolved.winnerDisplay,
      prizeAmount: tier.prizePool,
      entryAmount: tier.amount,
      feeAmount: tier.fee,
      txHash: mockTxHash(),
    };
  }

  // Fallback for unimplemented games
  const outcome: 'win' | 'lose' = Math.random() > 0.5 ? 'win' : 'lose';
  const gameValues = MOCK_RESULTS_BY_GAME[gameId] ?? MOCK_RESULTS_BY_GAME[1];
  const playerResult = randomFrom(gameValues.playerValues);
  const opponentResult = randomFrom(gameValues.opponentValues);

  return {
    outcome,
    playerResult,
    opponentResult,
    prizeAmount: tier.prizePool,
    entryAmount: tier.amount,
    feeAmount: tier.fee,
    txHash: mockTxHash(),
  };
}
