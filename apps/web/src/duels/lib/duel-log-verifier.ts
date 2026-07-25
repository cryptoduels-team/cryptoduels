/**
 * Pure verifier for `DuelResolved` event logs.
 *
 * Extracted from `apps/web/src/duels/hooks/useDuelResultVerification.ts` so
 * it can be exercised by property-based tests independent of React/Wagmi.
 *
 * Contract:
 *   - Filters logs by `duelId` (exact bigint match).
 *   - Skips logs whose `args` is missing entirely (defensive against viem
 *     decode failures that omit the wrapper).
 *   - Skips incomplete logs (any of `winner`, `prize`, `seed`, `gameType` missing).
 *   - Compares `winner` against `wsWinner` case-insensitively (EVM addresses are
 *     hex but Wagmi/viem may return mixed case — comparison MUST be canonical).
 *   - When `wsWinner` is undefined, every well-formed matching log is `verified`
 *     (no cross-validation possible without a hint).
 *   - When skipping, surfaces a structured reason via the optional `onSkip`
 *     callback when provided (caller receives skip details for observability).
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
  blockNumber: bigint;
}

/**
 * Shape of a Wagmi `DuelResolved` log as observed by `useWatchContractEvent`.
 * Indexed-arg fields may arrive `undefined` when viem partially decodes.
 * `args` itself MAY be missing on full decode failures — defensive optionality.
 */
export interface DuelResolvedLog {
  args?: {
    duelId?: bigint;
    winner?: `0x${string}`;
    prize?: bigint;
    seed?: bigint;
    gameType?: number;
  };
  blockNumber?: bigint;
}

/**
 * Reason a log was skipped — surfaced to callers via `onSkip` for observability.
 * `partial-decode` is the failure mode FIX-4 in `useDuelOnChainResolver.ts`
 * documents: viem may return logs with some `args` `undefined` after partial
 * ABI match. We skip-not-throw, but the caller MUST be able to alert on it.
 */
type SkipReason = 'missing-args' | 'partial-decode' | 'unrelated-duel';

export interface SkipEvent {
  reason: SkipReason;
  duelId: bigint;
  missing: ReadonlyArray<'winner' | 'prize' | 'seed' | 'gameType' | 'args'>;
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
 *
 * Skip semantics — `onSkip` is called when:
 *   - `log.args` is missing entirely → `reason: 'missing-args'`, `duelId: <watched>`
 *   - log args incomplete AT the watched duelId → `reason: 'partial-decode'`
 *   - log args complete BUT `args.duelId !== watched duelId` → `reason: 'unrelated-duel'`
 *
 * `SkipEvent.duelId` carries the LOG'S duelId (or watched id when args is
 * absent / no duelId in args). Callers can compare against the watched id
 * to surface cross-duel leakage attempts. Forward to logs/alerts by passing an `onSkip` callback.
 */
export function extractAndVerifyDuelLog(
  logs: ReadonlyArray<DuelResolvedLog>,
  duelId: bigint,
  wsWinner: `0x${string}` | undefined,
  onSkip?: (event: SkipEvent) => void,
): VerificationOutcome | null {
  for (const log of logs) {
    if (!log.args) {
      onSkip?.({ reason: 'missing-args', duelId, missing: ['args'] });
      continue;
    }
    if (log.args.duelId !== duelId) {
      // Surface cross-duel logs for observability — caller can filter by id.
      onSkip?.({
        reason: 'unrelated-duel',
        duelId: log.args.duelId ?? duelId,
        missing: [],
      });
      continue;
    }
    const { winner, prize, seed, gameType } = log.args;
    if (!winner || prize === undefined || seed === undefined || gameType === undefined) {
      const missing: Array<'winner' | 'prize' | 'seed' | 'gameType'> = [];
      if (!winner) missing.push('winner');
      if (prize === undefined) missing.push('prize');
      if (seed === undefined) missing.push('seed');
      if (gameType === undefined) missing.push('gameType');
      onSkip?.({ reason: 'partial-decode', duelId, missing });
      continue;
    }
    const verifiedResult: VerifiedResult = {
      winner,
      prize,
      seed,
      gameType,
      blockNumber: log.blockNumber ?? 0n,
    };
    if (wsWinner && winner.toLowerCase() !== wsWinner.toLowerCase()) {
      return { state: 'mismatch', verifiedResult };
    }
    return { state: 'verified', verifiedResult };
  }
  return null;
}
