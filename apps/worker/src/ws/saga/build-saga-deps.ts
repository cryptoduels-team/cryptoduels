/**
 * Build SagaDeps with requeue callbacks for the join-queue path.
 *
 * Extracted from join-queue.ts to keep that file under the 400-line
 * AGENTS cap. Returns a SagaDeps with onCompensationRequeue, onRequeuedTimeout,
 * receiptCheck, and onReceiptSuccess wired up.
 */

import type { GameType } from '@cryptoduels/shared/types/duel';
import { withAbortTimeout } from '../../concurrency/abort-signal-timeout.js';
import type { Config } from '../../config.js';
import { logger } from '../../logger.js';
import { cancelBotMatch, scheduleBotMatch } from '../../matchmaking/bot.js';
import { restartQueueTimeout } from '../../matchmaking/queue-timeout.js';
import { vaultAbi } from '../../operator/abi.js';
import type { HandlerDeps } from '../handlers.js';
import type { SagaDeps } from '../saga/create-duel-saga.js';
import { buildOnReceiptSuccess } from '../saga/materialize-duel-from-receipt.js';
import type { AuthenticatedWebSocket } from '../types.js';

export interface BuildSagaDepsOptions {
  ws: AuthenticatedWebSocket;
  deps: HandlerDeps;
  sharedDeps: {
    matchmaking: HandlerDeps['matchmaking'];
    duelCreator: HandlerDeps['duelCreator'];
    sessions: HandlerDeps['sessions'];
    publicClient: HandlerDeps['publicClient'];
    config: HandlerDeps['config'];
    duelState: HandlerDeps['duelState'];
    deliveryManager: HandlerDeps['deliveryManager'];
    vaultAddress: Config['vaultAddress'];
  };
}

/**
 * Build SagaDeps with requeue callbacks wired up.
 * Called in the matched path of doJoinQueue.
 */
export function buildSagaDeps(opts: BuildSagaDepsOptions): SagaDeps {
  const { deps, sharedDeps } = opts;

  return {
    ...deps,
    onChainDuelCheck: async (address: `0x${string}`): Promise<boolean> => {
      try {
        const inDuel = await withAbortTimeout(
          deps.publicClient.readContract({
            address: sharedDeps.config.vaultAddress as `0x${string}`,
            abi: vaultAbi,
            functionName: 'inDuel',
            args: [address],
          }),
          3_000,
        );
        return Boolean(inDuel);
      } catch {
        logger.warn('saga:inDuel_check_failed', {
          address,
          note: 'continuing without on-chain check',
        });
        return false;
      }
    },
    onCompensationRequeue: (tid: number, gt: GameType | undefined) =>
      scheduleBotMatch(tid, gt, sharedDeps),
    onRequeuedTimeout: async (address) => {
      // H2: restart the player's max-wait timeout after a successful requeue so
      // the anti-starvation invariant holds (nobody waits in queue indefinitely).
      // The timeout callback uses the queue's current tier/gameType at fire time.
      restartQueueTimeout(
        address,
        async () => {
          const info = await deps.matchmaking.getPlayerQueueInfo(address);
          if (!info) return;
          await deps.matchmaking.removePlayer(address);
          cancelBotMatch(info.tierId, info.gameType);
          deps.sessions.notifyPlayers([address], {
            type: 'queue:timeout',
            payload: { tier: info.tierId, gameType: info.gameType },
          });
        },
        deps.config.maxQueueWaitMs,
      );
    },
    receiptCheck: async (txHash: string) => {
      try {
        const receipt = await deps.publicClient.waitForTransactionReceipt({
          hash: txHash as `0x${string}`,
          timeout: 15_000, // bounded — never hang the saga
        });
        return receipt.status === 'success'
          ? { status: 'success' as const }
          : { status: 'failure' as const };
      } catch (err) {
        // RPC unavailable — trust-chain: saga must NOT compensate (Decision #3).
        // Rethrow (never resolve to null): a null result would be read as
        // "not success" and the saga would compensate with unknown on-chain state.
        logger.error('saga:receipt_check_rpc_error', { txHash });
        throw err;
      }
    },
    // On receipt success, materialize the duel immediately by parsing the
    // DuelCreated event from the tx receipt and reusing handleDuelCreated.
    // This avoids the ~3.5 min EventProcessor lag in Saigon dRPC.
    // If this fails, the slow EventProcessor will catch up later and the
    // idempotency guard in handleDuelCreated prevents duplication.
    onReceiptSuccess: buildOnReceiptSuccess({
      publicClient: deps.publicClient,
      duelState: deps.duelState,
      vaultAddress: deps.config.vaultAddress,
      sessions: deps.sessions,
      bus: deps.bus,
      deliveryManager: deps.deliveryManager,
      fulfillPendingVrf:
        sharedDeps.config.testnetVrfAddress && sharedDeps.config.vrfAutoFulfillQa
          ? (txHash: string) => sharedDeps.duelCreator.fulfillPendingVrf(txHash as `0x${string}`)
          : undefined,
    }),
  };
}
