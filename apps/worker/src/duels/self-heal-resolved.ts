/**
 * Self-heal a duel that is RESOLVED on-chain but stale in-memory.
 *
 * The winner and seed live ONLY in the DuelResolved event log — the on-chain
 * `duels(duelId)` struct does not store them. Fetch the real event and notify
 * players with the true outcome: writing a zero-winner resolution here would
 * poison the state and make the later DuelResolved event a no-op in
 * handleDuelResolved (vrf_duplicate guard), so players would never learn the
 * result. Live evidence: duel 206 on Saigon (2026-09-08) — the old self-heal
 * wrote winner=0x0 at ~100s, the real event arrived ~6min later and was
 * dropped by the guard.
 *
 * Fallback: when the event cannot be found within the bounded sweep window,
 * resolve with a zero winner to keep the state consistent (no notification —
 * there is nothing truthful to announce), preserving liveness for the next
 * reconciliation.
 */

import { generateUlidBranded } from '@cryptoduels/shared/lib/ulid';
import type { ServerMessage } from '@cryptoduels/shared/types/message';
import type { PublicClient } from 'viem';
import type { IMatchmakingQueue, ISessionManager } from '../infra/interfaces.js';
import { logger } from '../logger.js';
import { vaultAbi } from '../operator/abi.js';
import type { DuelStateManager, WorkerDuel } from './state.js';

export interface SelfHealDeps {
  /** Recovery budget/state; defaults to a process-wide tracker. */
  readonly recovery?: RecoveryTracker;
  readonly duelState: DuelStateManager;
  readonly sessions: ISessionManager;
  readonly matchmaking: IMatchmakingQueue;
  readonly publicClient: PublicClient;
  readonly vaultAddress: `0x${string}`;
}

/** Ronin RPC rejects getLogs ranges beyond 200 blocks (post-L2 split). */
const EVENT_CHUNK = 200n;

/** Bounded sweep: at most 10 chunks (2000 blocks) forward from the creation block. */
const MAX_CHUNKS = 10;

interface ResolvedEventArgs {
  winner: `0x${string}`;
  seed: bigint;
}

/**
 * Fetch the DuelResolved event for a duel, sweeping forward from the creation
 * block in 200-block chunks. Returns null when no event is found within the
 * bounded window.
 */
async function fetchResolvedEvent(
  publicClient: PublicClient,
  vaultAddress: `0x${string}`,
  duelId: bigint,
  createdBlock: bigint,
): Promise<ResolvedEventArgs | null> {
  const head = await publicClient.getBlockNumber();
  let from = createdBlock;
  for (let chunk = 0; chunk < MAX_CHUNKS && from <= head; chunk++) {
    const to = from + EVENT_CHUNK - 1n > head ? head : from + EVENT_CHUNK - 1n;
    const logs = await publicClient.getContractEvents({
      address: vaultAddress,
      abi: vaultAbi,
      eventName: 'DuelResolved',
      args: { duelId },
      fromBlock: from,
      toBlock: to,
      strict: true,
    });
    const match = logs[0];
    if (match) {
      const args = match.args as { winner: `0x${string}`; seed: bigint };
      return { winner: args.winner, seed: args.seed };
    }
    from = to + 1n;
  }
  return null;
}

/** Send the real `duel:resolved` outcome to both players (fire-and-forget). */
function notifyResolved(
  sessions: ISessionManager,
  duel: WorkerDuel,
  duelIdStr: string,
  winner: `0x${string}`,
  seed: bigint,
): void {
  const message: ServerMessage = {
    type: 'duel:resolved',
    correlationId: generateUlidBranded(),
    payload: {
      duelId: duelIdStr,
      seed: seed.toString(),
      winner,
      gameType: duel.gameType,
      resolutionSource: 'fallback',
    },
  };
  const p1 = sessions.notifyPlayer(duel.player1, message);
  const p2 = sessions.notifyPlayer(duel.player2, message);
  if (!p1 || !p2) {
    logger.warn('reaper:notification_undelivered', {
      duelId: duelIdStr,
      player1Delivered: p1,
      player2Delivered: p2,
    });
  }
}

/**
 * How many ticks a duel may fail event recovery before we give up on it.
 *
 * Without a cap a missing event would re-sweep logs every 30 s forever, which is
 * pure RPC spend; with a cap that is too small, a transient RPC blip would turn
 * into a fabricated winner. 20 ticks is roughly ten minutes — the same order as
 * the duel window itself.
 */
const MAX_EVENT_RECOVERY_ATTEMPTS = 20;

/** Per-reaper bookkeeping for resolution-event recovery. */
export interface RecoveryTracker {
  /** Ticks spent trying to recover one duel's resolution event. */
  readonly attempts: Map<string, number>;
  /** Duels whose give-up has already been reported. */
  readonly gaveUp: Set<string>;
}

/** A fresh tracker. One per reaper instance, so budgets never leak between them. */
export function createRecoveryTracker(): RecoveryTracker {
  return { attempts: new Map(), gaveUp: new Set() };
}

/** Fallback for callers that do not carry a tracker. */
const defaultTracker = createRecoveryTracker();

/**
 * Reconcile an in-memory ACTIVE duel whose on-chain status is RESOLVED.
 *
 * Notifies players with the real outcome recovered from the event log. If the
 * event cannot be read yet, the duel is left ACTIVE so the next tick retries:
 * resolving it with a zero address and seed 0 would poison the local state with
 * a winner that does not exist, and the duplicate guard would then drop the real
 * event when it did arrive, so the players would never learn the result.
 *
 * After MAX_EVENT_RECOVERY_ATTEMPTS the sweeps stop — they cannot succeed and
 * every tick costs RPC — and the duel stays ACTIVE with one error logged. That
 * leaves a visible, alertable condition (it counts in activeDuels) instead of a
 * fabricated record nobody can tell from a real one.
 *
 * Returns true only when the local state was reconciled with real data.
 */
export async function selfHealResolvedDuel(
  deps: SelfHealDeps,
  duel: WorkerDuel,
  duelIdStr: string,
  ageMs: number,
  createdBlock: bigint,
): Promise<boolean> {
  logger.warn('reaper:self_heal_resolved', {
    action: 'duel:reaper_self_heal',
    duelId: duelIdStr,
    ageMs,
  });

  const recovery = deps.recovery ?? defaultTracker;

  if ((recovery.attempts.get(duelIdStr) ?? 0) >= MAX_EVENT_RECOVERY_ATTEMPTS) {
    // Budget spent: the log has been unreadable for ~10 minutes. Stop paying for
    // sweeps that cannot succeed, keep the duel ACTIVE so operators see it, and
    // say it once.
    if (!recovery.gaveUp.has(duelIdStr)) {
      recovery.gaveUp.add(duelIdStr);
      logger.error('reaper:resolved_event_unrecoverable', {
        action: 'duel:reaper_self_heal',
        duelId: duelIdStr,
        attempts: recovery.attempts.get(duelIdStr),
        note: 'on-chain RESOLVED but the DuelResolved log never became readable — duel left ACTIVE for manual reconciliation',
      });
    }
    return false;
  }

  const resolved = await fetchResolvedEvent(
    deps.publicClient,
    deps.vaultAddress,
    duel.duelId,
    createdBlock,
  );

  if (!resolved) {
    const attempts = (recovery.attempts.get(duelIdStr) ?? 0) + 1;
    recovery.attempts.set(duelIdStr, attempts);
    logger.warn('reaper:resolved_event_pending', {
      action: 'duel:reaper_self_heal',
      duelId: duelIdStr,
      attempts,
      maxAttempts: MAX_EVENT_RECOVERY_ATTEMPTS,
      note: 'on-chain RESOLVED but the DuelResolved log is not readable yet — retrying next tick',
    });
    return false;
  }

  const winner = resolved.winner;
  const seed = resolved.seed;
  recovery.attempts.delete(duelIdStr);
  recovery.gaveUp.delete(duelIdStr);

  deps.duelState.resolveDuel(duelIdStr, winner, seed);
  if (resolved) {
    notifyResolved(deps.sessions, duel, duelIdStr, winner, seed);
  }
  const results = await Promise.allSettled([
    deps.matchmaking.clearDuel(duel.player1),
    deps.matchmaking.clearDuel(duel.player2),
  ]);
  for (const r of results) {
    if (r.status === 'rejected') {
      logger.error('reaper:clear_matchmaking_failed', {
        duelId: duelIdStr,
        error: r.reason instanceof Error ? r.reason.message : String(r.reason),
      });
    }
  }
  return true;
}
