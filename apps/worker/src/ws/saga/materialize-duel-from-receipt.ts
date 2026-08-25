/**
 * Materialize a duel immediately after on-chain receipt success.
 *
 * Shared helper used by BOTH the human path (join-queue) and the bot path
 * (bot.ts / bot-queue-handler). Parses the DuelCreated event from the tx
 * receipt and reuses handleDuelCreated so the duel is registered and the
 * players notified (match:found) WITHOUT waiting for the slow EventProcessor
 * polling loop (which in Saigon dRPC can lag ~3.5 min, blowing the 15s
 * frontend search timeout).
 *
 * The receipt fetch retries with backoff while the tx is still being mined/
 * indexed (viem TransactionReceiptNotFoundError or transient RPC/network errors),
 * so a normal post-submit delay no longer loses match:found. Final failure is
 * graceful: warn + return — the EventProcessor will catch up later and the
 * idempotency guard in handleDuelCreated prevents duplication.
 */

import type { GameType } from '@cryptoduels/shared/src/types/duel.js';
import { parseEventLogs, type PublicClient } from 'viem';
import type { DuelStateManager } from '../../duels/state.js';
import { vaultAbi } from '../../operator/abi.js';
import { logger } from '../../logger.js';
import { withRetry, isTransientError } from '../../infra/retry.js';
import { handleDuelCreated, type DuelCreatedDeps } from '../../events/commands/created.js';

/** Minimal dependency shape — satisfies both HandlerDeps and BotMatchDeps callers. */
export interface MaterializeDeps {
  readonly publicClient: PublicClient;
  readonly duelState: DuelStateManager;
  readonly vaultAddress?: `0x${string}`;
  readonly sessions: DuelCreatedDeps['sessions'];
  readonly bus?: DuelCreatedDeps['bus'];
  readonly deliveryManager?: DuelCreatedDeps['deliveryManager'];
}

/**
 * Source shape for building the fast-path callback. duelState/vaultAddress are
 * optional at the source (BotDeps may lack them) — but the builder only emits
 * a fast-path when BOTH are present. A fast-path without vaultAddress would
 * register the duel and then block the EventProcessor via hasDuel, silently
 * skipping VRF timeout tracking forever.
 */
export type OnReceiptSource = Omit<MaterializeDeps, 'duelState' | 'vaultAddress'> & {
  readonly duelState?: DuelStateManager;
  readonly vaultAddress?: `0x${string}`;
};

/**
 * Check if an error indicates the transaction receipt has not been indexed yet.
 * Matches the viem `TransactionReceiptNotFoundError` prod log message.
 */
export function isReceiptNotYetMined(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const msg = err.message.toLowerCase();
  return msg.includes('could not be found') && msg.includes('may not be processed on a block yet');
}

/**
 * Decide whether a failure from `getTransactionReceipt` is retryable.
 * Retries on receipt-not-yet-indexed and transient network/RPC errors.
 */
export function receiptRetryShouldRetry(err: unknown, _attempt: number): boolean {
  return isReceiptNotYetMined(err) || isTransientError(err);
}

/**
 * Emits the fast-path callback only when the caller can materialize fully
 * (duelState + vaultAddress present — VRF tracking included). Without both,
 * returns undefined and the saga relies on EventProcessor catch-up +
 * idempotency. Shared by join-queue and both bot paths so the fast-path
 * contract lives in one place.
 */
export function buildOnReceiptSuccess(
  deps: OnReceiptSource,
): ((txHash: string) => Promise<void>) | undefined {
  const { duelState, vaultAddress } = deps;
  if (!duelState || !vaultAddress) return undefined;
  return (txHash: string) =>
    materializeDuelFromReceipt(
      {
        publicClient: deps.publicClient,
        duelState,
        vaultAddress,
        sessions: deps.sessions,
        bus: deps.bus,
        deliveryManager: deps.deliveryManager,
      },
      txHash,
    );
}

export async function materializeDuelFromReceipt(
  deps: MaterializeDeps,
  txHash: string,
): Promise<void> {
  try {
    const receipt = await withRetry(
      async () => {
        const r = await deps.publicClient.getTransactionReceipt({
          hash: txHash as `0x${string}`,
        });
        if (!r) {
          throw new Error(
            `Transaction receipt with hash ${txHash} could not be found. The Transaction may not be processed on a block yet.`,
          );
        }
        return r;
      },
      {
        maxRetries: 3,
        baseDelayMs: 200,
        maxDelayMs: 1500,
        shouldRetry: receiptRetryShouldRetry,
        action: 'saga:onReceiptSuccess',
      },
    );
    const parsed = parseEventLogs({
      abi: vaultAbi,
      eventName: 'DuelCreated',
      logs: receipt.logs,
    });
    const duelEvent = parsed[0];
    if (!duelEvent?.args) {
      logger.warn('saga:onReceiptSuccess_noDuelCreated', { txHash });
      return;
    }
    await handleDuelCreated(
      {
        duelId: duelEvent.args.duelId,
        player1: duelEvent.args.player1 as `0x${string}`,
        player2: duelEvent.args.player2 as `0x${string}`,
        gameType: duelEvent.args.gameType as GameType,
        tierId: duelEvent.args.tierId as number,
        entryAmount: duelEvent.args.entryAmount as bigint,
      },
      { txHash, logIndex: duelEvent.logIndex },
      {
        duelState: deps.duelState,
        sessions: deps.sessions,
        bus: deps.bus,
        deliveryManager: deps.deliveryManager,
        publicClient: deps.publicClient,
        vaultAddress: deps.vaultAddress,
      },
    );
  } catch (err) {
    // Graceful degradation — EventProcessor will catch up later;
    // idempotency guard prevents duplication if both run.
    logger.warn('saga:onReceiptSuccess_failed', {
      txHash,
      error: err instanceof Error ? err.message : String(err),
      note: 'EventProcessor fallback will catch up',
    });
  }
}