/**
 * Pure verifier for `DuelResolved` event logs.
 *
 * Extracted from `apps/web/src/duels/hooks/useDuelResultVerification.ts` so
 * it can be exercised by property-based tests independent of React/Wagmi.
 *
 * Contract:
 *   - Filters logs by `duelId` (exact bigint match).
 *   - Skips incomplete logs (any of `winner`, `prize`, `seed`, `gameType` missing).
 *   - Compares `winner` against `wsWinner` case-insensitively (EVM addresses are
 *     hex but Wagmi/viem may return mixed case — comparison MUST be canonical).
 *   - When `wsWinner` is undefined, every well-formed matching log is `verified`
 *     (no cross-validation possible without a hint).
 *
 * @security CRITICAL: this function decides whether a duel result agrees with
 *   on-chain truth. A bug here masks fund-loss-adjacent state. Property tests
 *   pin down the contract under arbitrary Wagmi log shapes.
 */

export type VerificationOutcome =
  | { state: 'verified'; verifiedResult: VerifiedResult }
  | { state: 'mismatch'; verifiedResult: VerifiedResult };

export interface VerifiedResult {
  winner: `0x${string}`;
  prize: bigint;
  seed: bigint;
  gameType: number;
}

/**
 * Shape of a Wagmi `DuelResolved` log as observed by `useWatchContractEvent`.
 * Indexed-arg fields may arrive `undefined` when viem partially decodes.
 */
export interface DuelResolvedLog {
  args: {
    duelId?: bigint;
    winner?: `0x${string}`;
    prize?: bigint;
    seed?: bigint;
    gameType?: number;
  };
}

/**
 * Walks `logs` looking for the FIRST well-formed entry that matches `duelId`.
 *
 * Returns:
 *   - `null` if no matching well-formed log is found.
 *   - `{ state: 'verified', verifiedResult }` if the matching log's winner
 *     equals `wsWinner` (case-insensitive) OR `wsWinner` is undefined.
 *   - `{ state: 'mismatch', verifiedResult }` if winners disagree.
 *
 * The matching log's `verifiedResult` is ALWAYS the chain truth — even on
 * mismatch the caller receives the on-chain winner, not the WS hint.
 */
export function extractAndVerifyDuelLog(
  logs: ReadonlyArray<DuelResolvedLog>,
  duelId: bigint,
  wsWinner: `0x${string}` | undefined,
): VerificationOutcome | null {
  for (const log of logs) {
    if (log.args.duelId !== duelId) continue;
    const { winner, prize, seed, gameType } = log.args;
    if (!winner || prize === undefined || seed === undefined || gameType === undefined) {
      continue;
    }
    const verifiedResult: VerifiedResult = { winner, prize, seed, gameType };
    if (wsWinner && winner.toLowerCase() !== wsWinner.toLowerCase()) {
      return { state: 'mismatch', verifiedResult };
    }
    return { state: 'verified', verifiedResult };
  }
  return null;
}
