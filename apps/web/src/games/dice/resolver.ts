import { createVrfResolver } from '../shared/vrf-resolver';

/**
 * Dice resolver — each player rolls 0-5, displayed as 1-6.
 *
 * The contract guarantees a distinct pair, so `isTie` is always false.
 *
 * @security PARITY: identical results to GameResolver.sol, via the canonical
 * `GamePluginRegistry` (see `createVrfResolver`).
 */
export const interpretResult = createVrfResolver(1);
