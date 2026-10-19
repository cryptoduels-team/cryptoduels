import { createVrfResolver } from '../shared/vrf-resolver';

/** Registry value for a coin side: 0 = heads, 1 = tails. */
const SIDE_NAMES = ['CARA', 'CRUZ'] as const;

const displaySides = (winnerValue: bigint, loserValue: bigint) =>
  [SIDE_NAMES[Number(winnerValue)], SIDE_NAMES[Number(loserValue)]] as const;

/**
 * Coin Flip resolver — both the face each player holds and the winner come from
 * the same VRF callback; there is no per-player choice phase on-chain.
 *
 * @security PARITY: identical results to GameResolver.sol, via the canonical
 * `GamePluginRegistry` (see `createVrfResolver`).
 */
export const interpretResult = createVrfResolver(0, displaySides);
