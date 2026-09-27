import { GameType } from '@cryptoduels/shared/src/types/duel';
import { MOCK_PLAYER_ADDRESS } from '@/duels/data/duel-constants';
import type { DuelResult } from '@/duels/types';
import type { GameResult } from '@/games/types';
import { MOCK_TIERS, type MockTier } from '@/lobby/data/lobby-types';
import { assertMockMode } from '@/shared/lib/env';

// Re-export constants so existing mock-internal consumers still work.
export {
  MOCK_OPPONENT_ADDRESS,
  MOCK_PLAYER_ADDRESS,
  RESOLVE_DURATION_MS,
} from '@/duels/data/duel-constants';

// @security Mock data must never execute in production.
assertMockMode('mock-duel');

const HEX_CHARS = '0123456789abcdef'.split('');

// Non-coin-flip games: static value pools for games without plugins yet.
const MOCK_RESULTS_BY_GAME: Record<number, { playerValues: string[]; opponentValues: string[] }> = {
  [GameType.DICE]: {
    playerValues: ['1', '2', '3', '4', '5', '6'],
    opponentValues: ['1', '2', '3', '4', '5', '6'],
  },
  [GameType.HIGHER_LOWER]: {
    playerValues: ['87', '34', '65', '12', '91', '47', '73', '28'],
    opponentValues: ['42', '78', '19', '56', '83', '31', '62', '95'],
  },
  [GameType.ROCK_PAPER_SCISSORS]: {
    playerValues: ['Piedra', 'Papel', 'Tijera'],
    opponentValues: ['Piedra', 'Papel', 'Tijera'],
  },
};

function randomFrom<T>(arr: T[]): T {
  const bytes = new Uint8Array(1);
  crypto.getRandomValues(bytes);
  return arr[bytes[0] % arr.length];
}

function mockTxHash(): string {
  return `0x${Array.from({ length: 64 }, () => randomFrom(HEX_CHARS)).join('')}`;
}

/**
 * @security Generate a cryptographically unbiased mock seed via crypto.getRandomValues.
 *
 * Date.now() is biased toward even numbers (millisecond resolution produces seeds where
 * bit 0 cycles slowly) and is unsuitable as a randomness source. This function produces
 * a uniform 256-bit value matching the entropy range of the on-chain VRF seed.
 *
 * In production this seed MUST come from the `DuelResolved` on-chain event — never
 * generated client-side. This helper is ONLY for mock/development mode.
 */
export function generateMockSeed(): bigint {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return bytes.reduce((acc, byte, i) => acc | (BigInt(byte) << BigInt(i * 8)), 0n);
}

/**
 * Build a DuelResult from an already-resolved GameResult and a shared seed.
 *
 * Accepts the seed and gameResult produced by `generateMockSeed` + `interpretResult`
 * so that the mock outcome and the animation seed are always identical — no divergence.
 *
 * @param seed       - The seed used to produce gameResult (for non-plugin games).
 * @param gameResult - The resolved GameResult from the plugin, or null for unimplemented games.
 * @param gameId     - The gameType integer.
 * @param tierId     - The tier index.
 * @param playerAddress - The current player's address.
 */
export function generateMockResultFromSeed(
  seed: bigint,
  gameResult: GameResult | null,
  gameId: number,
  tierId: number,
  playerAddress: string = MOCK_PLAYER_ADDRESS,
): DuelResult {
  const tier = MOCK_TIERS.find((t: MockTier) => t.id === tierId) ?? MOCK_TIERS[0];

  // When a game plugin resolved the result, use it directly (not the fallback pool).
  // This ensures animation and result screen show the same values.
  if (gameResult !== null) {
    const outcome: 'win' | 'lose' =
      gameResult.winnerId.toLowerCase() === playerAddress.toLowerCase() ? 'win' : 'lose';

    // When there is a tie (Dice/Higher-Lower), the animation shows a re-roll with
    // cosmetic values (6 vs 1 for Dice, 99 vs 1 for H/L). The result screen must
    // match what the animation last showed — the re-roll values, not the tied originals.
    let playerDisplay = outcome === 'win' ? gameResult.winnerDisplay : gameResult.loserDisplay;
    let opponentDisplay = outcome === 'win' ? gameResult.loserDisplay : gameResult.winnerDisplay;

    if (gameResult.isTie) {
      // Re-roll display values must match the animation constants:
      // Dice: REROLL_WINNER=6, REROLL_LOSER=1 (DiceAnimation.tsx)
      // Higher/Lower: REROLL_WINNER=99, REROLL_LOSER=1 (HigherLowerAnimation.tsx)
      const isHigherLower = gameId === GameType.HIGHER_LOWER;
      const rerollWinner = isHigherLower ? '99' : '6';
      const rerollLoser = '1';
      playerDisplay = outcome === 'win' ? rerollWinner : rerollLoser;
      opponentDisplay = outcome === 'win' ? rerollLoser : rerollWinner;
    }

    return {
      outcome,
      playerResult: playerDisplay,
      opponentResult: opponentDisplay,
      prizeAmount: tier.prizePool,
      entryAmount: tier.amount,
      feeAmount: tier.fee,
      txHash: mockTxHash(),
    };
  }

  // Fallback for games WITHOUT a plugin. If a plugin exists, gameResult should never be null.
  console.error(JSON.stringify({ action: 'generateMockResult', error: 'fallback_used', gameId }));
  const outcome: 'win' | 'lose' = seed % 2n === 0n ? 'win' : 'lose';
  if (!(gameId in MOCK_RESULTS_BY_GAME)) {
    console.error(
      JSON.stringify({ action: 'generateMockResult', error: 'no_result_pool', gameId }),
    );
  }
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
