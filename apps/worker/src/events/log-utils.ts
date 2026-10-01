/**
 * Deterministic log ordering utility for on-chain event processing.
 *
 * viem does not guarantee log ordering — sorting is required for correct
 * checkpointing across block boundaries.
 */

import type { Log } from 'viem';

/**
 * Sort logs by blockNumber asc, then logIndex asc.
 *
 * viem does not guarantee ordering — required for correct checkpointing.
 * Logs with missing blockNumber or logIndex are treated as 0.
 */
export function sortLogs(logs: Log[]): void {
  logs.sort((a, b) => {
    const bnA = a.blockNumber ?? 0n;
    const bnB = b.blockNumber ?? 0n;
    if (bnA !== bnB) return bnA < bnB ? -1 : 1;
    return (a.logIndex ?? 0n) < (b.logIndex ?? 0n) ? -1 : 1;
  });
}
