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
 */

import type { GameType } from '@cryptoduels/shared/types/duel';
import { logger } from '../../logger.js';
import { notifyDuelResolved } from '../notify-helpers.js';
import type { DuelResolvedArgs } from '../types.js';
import type { DuelResolvedCtx, DuelResolvedDeps } from './resolved-types.js';

export type { DuelResolvedCtx, DuelResolvedDeps } from './resolved-types.js';

export async function handleDuelResolved(
  args: Readonly<DuelResolvedArgs>,
  ctx: Readonly<DuelResolvedCtx>,
  deps: Readonly<DuelResolvedDeps>,
): Promise<void> {
  const duelId = args.duelId.toString();
  const winner = args.winner.toLowerCase() as `0x${string}`;
  const gameType = args.gameType as GameType;

  const duel = deps.duelState.getDuel(duelId);

  // Guard: skip only if already RESOLVED (truly duplicate VRF callback).
  // CANCELLED duels are allowed through — DuelStateManager.resolveDuel has
  // explicit logic to override CANCELLED → RESOLVED because on-chain state
  // is authoritative (late VRF callback means the duel actually resolved).
  if (!duel || duel.status === 'RESOLVED') {
    logger.info('vrf_duplicate_ignored', {
      action: 'vrf_duplicate_ignored',
      duelId,
      status: duel?.status ?? 'unknown',
      timestamp: new Date().toISOString(),
    });
    return;
  }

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
      { duelId, seed: args.seed.toString(), winner, gameType },
      { sessions: deps.sessions, deliveryManager: deps.deliveryManager },
    );
  }
}
