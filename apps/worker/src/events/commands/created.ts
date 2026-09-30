/**
 * Command: handleDuelCreated — registers a new duel from on-chain DuelCreated event.
 *
 * Extracted from EventProcessor.handleDuelCreated (CQRS lite).
 * Responsibilities: state mutation + bus emit + WS notification + VRF tracking.
 */

import { generateUlidBranded } from '@cryptoduels/shared/lib/ulid';
import type { GameType } from '@cryptoduels/shared/types/duel';
import type { PublicClient } from 'viem';
import type { DuelStateManager, WorkerDuelStatus } from '../../duels/state.js';
import { logger } from '../../logger.js';
import { DUEL_FIELD, vaultAbi } from '../../operator/abi.js';
import type { DeliveryManager } from '../../ws/delivery-manager.js';
import type { SessionManager } from '../../ws/sessions.js';
import { FundAction } from '../fund-action.js';
import type { DuelCreatedArgs } from '../types.js';

export interface DuelCreatedCtx {
  readonly txHash: string;
  readonly logIndex: number;
}

export interface DuelCreatedDeps {
  readonly duelState: DuelStateManager;
  readonly sessions: Pick<SessionManager, 'notifyPlayer'>;
  readonly bus?: { emit(event: string, payload: Record<string, unknown>): void };
  readonly deliveryManager?: DeliveryManager;
  readonly publicClient?: PublicClient;
  readonly vaultAddress?: `0x${string}`;
}

const EMPTY_BYTES32 = `0x${'0'.repeat(64)}`;

export async function handleDuelCreated(
  args: Readonly<DuelCreatedArgs>,
  ctx: Readonly<DuelCreatedCtx>,
  deps: Readonly<DuelCreatedDeps>,
): Promise<void> {
  const duelId = args.duelId.toString();
  const player1 = args.player1.toLowerCase() as `0x${string}`;
  const player2 = args.player2.toLowerCase() as `0x${string}`;
  const gameType = args.gameType as GameType;

  // Idempotency: if this duel is already tracked (e.g., the saga's
  // onReceiptSuccess materialized it before the slow EventProcessor),
  // skip re-register and re-notify.
  if (deps.duelState.hasDuel(args.duelId)) {
    logger.debug('event:duel_created_skip', { duelId });
    return;
  }

  logger.info('event:duel_created', {
    action: FundAction.duel_creation,
    duelId,
    player1,
    player2,
    gameType,
    tierId: args.tierId,
    entryAmount: args.entryAmount.toString(),
    txHash: ctx.txHash,
  });

  deps.duelState.addDuel({
    duelId: args.duelId,
    player1,
    player2,
    gameType,
    tierId: Number(args.tierId),
    entryAmount: args.entryAmount,
    status: 'ACTIVE' as WorkerDuelStatus,
    seed: null,
    winner: null,
    createdAt: Date.now(),
    resolvedAt: null,
  });

  // Track VRF request for timeout monitoring
  if (deps.publicClient && deps.vaultAddress) {
    try {
      const onChainDuel = await deps.publicClient.readContract({
        address: deps.vaultAddress,
        abi: vaultAbi,
        functionName: 'duels',
        args: [args.duelId],
      });
      const tuple = onChainDuel as readonly unknown[];
      const vrfRequestHash = tuple[DUEL_FIELD.VRF_REQUEST_HASH] as string;

      if (vrfRequestHash && vrfRequestHash !== EMPTY_BYTES32) {
        deps.duelState.trackVrfRequest(vrfRequestHash, duelId);
        logger.debug('event:vrf_tracked', { duelId, vrfRequestHash });
      }
    } catch (err) {
      logger.warn('event:vrf_track_failed', {
        duelId,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  // Emit domain event
  deps.bus?.emit('DuelCreated', {
    duelId,
    player1,
    player2,
    gameType,
    entryAmount: args.entryAmount.toString(),
    txHash: ctx.txHash,
  });

  // Notify players — match:found is critical, route via DeliveryManager
  const matchFoundP1 = {
    type: 'match:found' as const,
    correlationId: generateUlidBranded(),
    payload: {
      duelId,
      opponent: player2,
      gameType,
      entryAmount: args.entryAmount.toString(),
    },
  };
  const matchFoundP2 = {
    type: 'match:found' as const,
    correlationId: generateUlidBranded(),
    payload: {
      duelId,
      opponent: player1,
      gameType,
      entryAmount: args.entryAmount.toString(),
    },
  };

  if (deps.deliveryManager) {
    deps.deliveryManager.trackCritical(player1, matchFoundP1);
    deps.deliveryManager.trackCritical(player2, matchFoundP2);
  } else {
    deps.sessions.notifyPlayer(player1, matchFoundP1);
    deps.sessions.notifyPlayer(player2, matchFoundP2);
  }
}
