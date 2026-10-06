/**
 * Public activity-feed types — on-chain duel resolution snapshots.
 *
 * Used by the worker's activity-feed producer and the /activityz HTTP
 * endpoint to surface recent duel outcomes for social-proof dashboards.
 *
 * Addresses and prizes are chain-public by design — no seed, no fee
 * breakdown beyond the prize field.
 */

import type { GameType } from './duel.js';

/**
 * A resolved-duel activity record.
 *
 * `prize` — decimal USDC whole units as string (e.g. "5000000" for 5 USDC
 * with 6 decimals). Matches the `args.prize.toString()` convention in the
 * handler — the raw bigint is already in USDC's native 6-decimal precision,
 * so string-ifying preserves the exact amount without scaling.
 *
 * `blockNumber` — the block number where the DuelResolved event was emitted,
 * as decimal string.
 *
 * `resolvedAt` — the Unix timestamp (ms) when the block containing the
 * event was produced. Copied from `log.blockTimestamp` when present (viem
 * provides it on RPCs that support eth_getBlockByNumber), otherwise
 * `Date.now()`.
 *
 * `loser` — present only when the processor's duel state included both
 * player addresses before resolution; omitted when unavailable (e.g.
 * replay from a late VRF callback where the local duel was already pruned).
 */
export interface ResolvedDuelActivity {
  readonly duelId: string;
  readonly gameType: GameType;
  readonly winner: `0x${string}`;
  readonly loser?: `0x${string}`;
  readonly prize: string;
  readonly blockNumber: string;
  readonly resolvedAt: number;
  readonly txHash: string;
}
