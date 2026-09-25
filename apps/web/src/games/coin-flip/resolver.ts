import { createDefaultRegistry } from '@cryptoduels/shared/src/types/game-plugin';
import type { GameResult } from '../types';

const registry = createDefaultRegistry();

/**
 * Coin Flip resolver — delegates to the shared canonical registry.
 *
 * The contract resolves the seed in a single VRF callback: both the face
 * each player holds AND the winner come from `getAssignment` + `resolve` on the
 * shared `CoinFlipPlugin`. There is no per-player choice phase on-chain.
 *
 * @security PARITY: this resolver MUST produce identical results to GameResolver.sol.
 * Parity is guaranteed by delegating to the canonical `GamePluginRegistry` which
 * is the single source of truth — the contract's logic is mirrored there and tested
 * via the property test in `game-resolver.property.test.ts`.
 */
export function interpretResult(seed: bigint, players: [string, string]): GameResult {
  const [p1Side, p2Side] = registry.getAssignment(0, seed);
  const winnerId = registry.resolve(
    0,
    seed,
    players[0] as `0x${string}`,
    players[1] as `0x${string}`,
  );

  const sides: readonly bigint[] = [p1Side, p2Side];
  const p1Idx = players[0] === winnerId ? 0 : 1;
  const p2Idx = 1 - p1Idx;

  const winnerDisplay = sides[p1Idx] === 0n ? 'CARA' : 'CRUZ';
  const loserDisplay = sides[p2Idx] === 0n ? 'CARA' : 'CRUZ';

  return {
    winnerId,
    loserId: winnerId === players[0] ? players[1] : players[0],
    winnerDisplay,
    loserDisplay,
    isTie: false,
  };
}
