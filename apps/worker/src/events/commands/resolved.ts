/**
 * Command: handleDuelResolved — resolves a duel from on-chain DuelResolved event.
 *
 * Extracted from EventProcessor.handleDuelResolved (CQRS lite).
 * Responsibilities: state mutation + matchmaking clear + bus emit + WS notification.
 *
 * VRF double-check: before resolving, verify duel is not already RESOLVED.
 * If already RESOLVED, skip and log vrf_duplicate_ignored.
 * CANCELLED duels are allowed through — DuelStateManager.resolveDuel overrides
 * CANCELLED → RESOLVED because on-chain state is authoritative.
 *
 * Flag-ON: the XState v5 VRF request machine decides whether the callback
 * fulfils the request.  Side effects (resolveDuel, clearDuel, bus, notify)
 * stay outside the machine — the machine only decides.
 */

import type { GameType } from '@cryptoduels/shared/types/duel';
import { acquireDuelLock, releaseDuelLock } from '../../duels/duel-lock.js';
import type { WorkerDuel } from '../../duels/state.js';
import { logger } from '../../logger.js';
import { createVrfRequestActor } from '../../vrf/vrf-request-machine.js';
import { notifyDuelResolved } from '../notify-helpers.js';
import type { DuelResolvedArgs } from '../types.js';
import type { DuelResolvedCtx, DuelResolvedDeps } from './resolved-types.js';

export type { DuelResolvedCtx, DuelResolvedDeps } from './resolved-types.js';

/** Execute the side-effects of resolving a duel (shared by both paths). */
async function executeResolution(
  duelId: string,
  winner: `0x${string}`,
  gameType: GameType,
  duel: WorkerDuel,
  args: Readonly<DuelResolvedArgs>,
  ctx: Readonly<DuelResolvedCtx>,
  deps: Readonly<DuelResolvedDeps>,
): Promise<void> {
  logger.info('event:duel_resolved', {
    action: 'duel_resolution',
    duelId,
    winner,
    seed: args.seed.toString(),
    gameType,
    prize: args.prize.toString(),
    fee: args.fee.toString(),
    txHash: ctx.txHash,
  });

  deps.duelState.resolveDuel(duelId, winner, args.seed);
  await deps.matchmaking.clearDuel(duel.player1);
  await deps.matchmaking.clearDuel(duel.player2);

  deps.bus?.emit('DuelResolved', {
    duelId,
    winner,
    loser: duel.player1 === winner ? duel.player2 : duel.player1,
    prize: args.prize.toString(),
    seed: args.seed.toString(),
    gameType,
    txHash: ctx.txHash ?? '',
  });

  const resolvedDuel = deps.duelState.getDuel(duelId);
  if (resolvedDuel) {
    notifyDuelResolved(
      resolvedDuel.player1,
      resolvedDuel.player2,
      {
        duelId,
        seed: args.seed.toString(),
        winner,
        gameType,
        resolutionSource: ctx.resolutionSource ?? 'vrf',
      },
      { sessions: deps.sessions, deliveryManager: deps.deliveryManager },
    );
  }
}

export async function handleDuelResolved(
  args: Readonly<DuelResolvedArgs>,
  ctx: Readonly<DuelResolvedCtx>,
  deps: Readonly<DuelResolvedDeps>,
): Promise<void> {
  const duelId = args.duelId.toString();

  // Cross-instance guard. The in-process dedup set cannot see another worker,
  // and the checkpoint can be read by two instances before either advances it,
  // so a peer may be working this same duel right now.
  //
  // Fails OPEN on anything other than a definite "a peer holds it": the contract
  // already reverts a second resolution, so standing down is an optimisation and
  // refusing to resolve at all would freeze the duel instead.
  let token: string | null = null;
  if (deps.redis) {
    const lock = await acquireDuelLock(duelId, deps.redis);
    if (lock.status === 'held') {
      logger.info('vrf:resolution_locked_by_peer', {
        action: 'vrf_resolution_locked_by_peer',
        duelId,
      });
      return;
    }
    if (lock.status === 'error') {
      logger.warn('vrf:resolution_lock_unavailable', {
        action: 'vrf_resolution_lock_unavailable',
        duelId,
        error: lock.error instanceof Error ? lock.error.message : String(lock.error),
      });
    } else {
      token = lock.token;
    }
  }

  try {
    await resolveDuelCallback(args, ctx, deps, duelId);
  } finally {
    if (deps.redis && token) await releaseDuelLock(duelId, deps.redis, token);
  }
}

async function resolveDuelCallback(
  args: Readonly<DuelResolvedArgs>,
  ctx: Readonly<DuelResolvedCtx>,
  deps: Readonly<DuelResolvedDeps>,
  duelId: string,
): Promise<void> {
  const winner = args.winner.toLowerCase() as `0x${string}`;
  const gameType = args.gameType as GameType;

  const duel = deps.duelState.getDuel(duelId);

  // ── Flag-OFF: legacy code path (unchanged) ──
  if (!deps.useXstate) {
    if (!duel || duel.status === 'RESOLVED') {
      logger.info('vrf_duplicate_ignored', {
        action: 'vrf_duplicate_ignored',
        duelId,
        status: duel?.status ?? 'unknown',
        timestamp: new Date().toISOString(),
      });
      return;
    }

    await executeResolution(duelId, winner, gameType, duel, args, ctx, deps);
    return;
  }

  // ── Flag-ON: VRF request lifecycle machine decides ──
  // Look up the VRF request that this callback corresponds to.
  const requestId = deps.duelState.getVrfRequestsForDuel(duelId).at(0);
  if (!requestId) {
    // Unknown or foreign requestId — this duel has no pending VRF.
    // Match legacy behaviour: resolve anyway (on-chain is authoritative).
    logger.info('vrf:xstate_unknown_request_id', {
      action: 'vrf_callback_unknown_request_id',
      duelId,
    });
    if (duel && duel.status !== 'RESOLVED') {
      await executeResolution(duelId, winner, gameType, duel, args, ctx, deps);
    }
    return;
  }

  // ADR-0021: skip VRF resolution for expired duels — the refund already
  // happened on-chain. A late VRF callback for an expired duel is noise.
  if (duel?.status === 'EXPIRED') {
    logger.info('vrf:callback_for_expired', { duelId });
    return;
  }

  const actor = createVrfRequestActor({
    duelId: BigInt(duelId),
    duelStatus: duel?.status ?? 'RESOLVED',
  });

  // Feed the machine: request was sent → status (double-check) → callback.
  actor.send({ type: 'REQUEST_SENT', requestId: requestId as `0x${string}` });
  actor.send({ type: 'STATUS_CHANGED', status: duel?.status ?? 'RESOLVED' });
  actor.send({ type: 'CALLBACK_RECEIVED', seed: args.seed });

  const snapshot = actor.getSnapshot();
  const decided = snapshot.value === 'FULFILLED';
  actor.stop();

  if (!decided) {
    logger.info('vrf:xstate_denied', {
      action: 'vrf_callback_denied',
      duelId,
      machineState: snapshot.value,
      duelStatus: duel?.status ?? 'unknown',
    });
    return;
  }

  // Machine decided FULFILLED → same side effects as legacy.
  if (duel) {
    await executeResolution(duelId, winner, gameType, duel, args, ctx, deps);
  }
}
