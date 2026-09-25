import { createDefaultRegistry } from '@cryptoduels/shared/src/types/game-plugin';
import type { GameResult } from '../types';

const registry = createDefaultRegistry();

/**
 * Dice resolver — delegates to the shared canonical registry.
 *
 * Each player gets a distinct roll from 0-5; display shows 1-6.
 * The contract guarantees no tie (distinct pair), so `isTie` is always false.
 *
 * @security PARITY: this resolver MUST produce identical results to GameResolver.sol.
 * Parity is guaranteed by delegating to the canonical `GamePluginRegistry`.
 */
export function interpretResult(seed: bigint, players: [string, string]): GameResult {
  const [p1Val, p2Val] = registry.getAssignment(1, seed);
  const winner = registry.resolve(
    1,
    seed,
    players[0] as `0x${string}`,
    players[1] as `0x${string}`,
  );

  const winnerId = winner;
  const loserId = winner === players[0] ? players[1] : players[0];

  const p1Idx = players[0] === winnerId ? 0 : 1;
  const p2Idx = 1 - p1Idx;
  const p1Vals = [p1Val, p2Val] as const;

  return {
    winnerId,
    loserId,
    winnerDisplay: String(Number(p1Vals[p1Idx]) + 1),
    loserDisplay: String(Number(p1Vals[p2Idx]) + 1),
    isTie: false,
  };
}
