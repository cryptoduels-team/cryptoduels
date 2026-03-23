import { MOCK_TIERS } from '@/lobby/data/mock-lobby';
import type { DuelResult } from '@/duels/types';

export const RESOLVE_DURATION_MS = 3000;

export const MOCK_OPPONENT_ADDRESS = '0xB2e14a8c91f3d4E6789aAbB0123456789aBcDeF0';

const MOCK_RESULTS_BY_GAME: Record<number, { playerValues: string[]; opponentValues: string[] }> = {
  // Coin Flip: HEADS or TAILS
  0: {
    playerValues: ['HEADS', 'TAILS'],
    opponentValues: ['HEADS', 'TAILS'],
  },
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
  const outcome: 'win' | 'lose' = Math.random() > 0.5 ? 'win' : 'lose';
  const gameValues = MOCK_RESULTS_BY_GAME[gameId] ?? MOCK_RESULTS_BY_GAME[0];

  const playerResult = randomFrom(gameValues.playerValues);
  // Opponent gets a different-looking value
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
