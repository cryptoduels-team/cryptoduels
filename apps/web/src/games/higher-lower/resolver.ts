import { createVrfResolver } from '../shared/vrf-resolver';

/**
 * Higher/Lower resolver — each player draws 0-99, displayed as 1-100.
 *
 * The contract guarantees a distinct pair, so `isTie` is always false.
 *
 * @security PARITY: identical results to GameResolver.sol, via the canonical
 * `GamePluginRegistry` (see `createVrfResolver`).
 */
export const interpretResult = createVrfResolver(2);
