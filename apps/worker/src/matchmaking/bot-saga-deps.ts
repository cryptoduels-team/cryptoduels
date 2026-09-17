import type { GameType } from '@cryptoduels/shared/src/types/duel.js';
import { logger } from '../logger.js';
import type { SagaDeps } from '../ws/saga/create-duel-saga.js';
import { buildOnReceiptSuccess } from '../ws/saga/materialize-duel-from-receipt.js';
import type { BotMatchDeps } from './bot-queue-handler.js';
import { queueKey } from './queue-keys.js';

/**
 * Build the SagaDeps shared by both bot matchmaking paths (fresh match and
 * already-in-queue recovery). Single owner of the receipt-check trust-chain
 * rule (Decision #3): never resolve on unknown on-chain state.
 */
export function buildBotSagaDeps(
  botDeps: BotMatchDeps,
  retryCounters: Map<string, number>,
  scheduleBotMatch: (tierId: number, gameType: GameType | undefined, deps: BotMatchDeps) => void,
): SagaDeps {
  const onReceiptSuccess = buildOnReceiptSuccess({
    ...botDeps,
    fulfillPendingVrf:
      botDeps.config.testnetVrfAddress && botDeps.config.vrfAutoFulfillQa
        ? (txHash: string) => botDeps.duelCreator.fulfillPendingVrf(txHash as `0x${string}`)
        : undefined,
  });

  return {
    duelCreator: botDeps.duelCreator,
    matchmaking: botDeps.matchmaking,
    sessions: botDeps.sessions,
    bus: botDeps.bus,
    config: botDeps.config,
    // Receipt-check guard: verify the on-chain tx before compensating.
    // If createDuel throws but the tx actually mined (RPC timeout/circuit),
    // compensating locally would strand player escrow on-chain. Bounded
    // timeout so the saga can never hang; a thrown error = trust-chain
    // (the saga skips compensation on unknown on-chain state, Decision #3).
    receiptCheck: async (txHash: string) => {
      try {
        const receipt = await botDeps.publicClient.waitForTransactionReceipt({
          hash: txHash as `0x${string}`,
          timeout: 15_000,
        });
        return receipt.status === 'success'
          ? { status: 'success' as const }
          : { status: 'failure' as const };
      } catch (err) {
        // Trust-chain (Decision #3): never resolve on unknown on-chain
        // state — a null result would be read as "not success" and the
        // saga would compensate while the duel may be live on-chain.
        logger.error('saga:receipt_check_rpc_error', {
          txHash,
          error: err instanceof Error ? err.message : String(err),
        });
        throw err;
      }
    },
    onCompensationRequeue: (tid: number, gt: GameType | undefined) => {
      const rk = queueKey(tid, gt);
      retryCounters.set(rk, (retryCounters.get(rk) ?? 0) + 1);
      scheduleBotMatch(tid, gt, botDeps);
    },
    // Materialize the duel immediately on receipt success (no EventProcessor
    // lag) when the bot has the needed state — same fast-path as humans.
    // Falls back to undefined (EventProcessor catch-up + idempotency) when
    // duelState isn't available.
    ...(onReceiptSuccess ? { onReceiptSuccess } : {}),
  };
}
