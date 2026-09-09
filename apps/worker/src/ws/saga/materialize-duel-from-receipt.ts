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

import crypto from 'node:crypto';
import type { GameType } from '@cryptoduels/shared/src/types/duel.js';
import { Effect } from 'effect';
import { type PublicClient, parseEventLogs } from 'viem';
import type { DuelStateManager } from '../../duels/state.js';
import { type DuelCreatedDeps, handleDuelCreated } from '../../events/commands/created.js';
import { withEffectRetry } from '../../infra/effect-retry.js';
import { logger } from '../../logger.js';
import { vaultAbi } from '../../operator/abi.js';
import {
  checkReceipt,
  isReceiptNotYetMined,
  isValidTxHash,
  receiptRetryShouldRetry,
} from './receipt-check.js';

// Re-export for test compat (D3.1a–e, D5.1b–d)
export { checkReceipt, isReceiptNotYetMined, isValidTxHash, receiptRetryShouldRetry };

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
  readonly fulfillPendingVrf?: (txHash: string) => Promise<void>;
};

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
  return async (txHash: string) => {
    await materializeDuelFromReceipt(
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
    await deps.fulfillPendingVrf?.(txHash);
  };
}

export async function materializeDuelFromReceipt(
  deps: MaterializeDeps,
  txHash: string,
): Promise<void> {
  if (!isValidTxHash(txHash)) {
    throw new Error(`Invalid txHash: must be 0x followed by 64 hex characters`);
  }
  // Parsed DuelCreated args, captured as soon as the receipt decodes. If
  // handleDuelCreated fails afterwards (e.g. Redis down), the duelId is
  // already known and the match:found fallback in the catch below can
  // deliver it directly — the frontend's 15s search timeout must not fire
  // while the duel is live on-chain.
  let parsedDuel:
    | {
        duelId: bigint;
        player1: `0x${string}`;
        player2: `0x${string}`;
        gameType: GameType;
        entryAmount: bigint;
      }
    | undefined;
  try {
    const receipt = await Effect.runPromise(
      withEffectRetry(
        Effect.tryPromise({
          try: async () => {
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
          catch: (e) => e,
        }),
        {
          maxRetries: 3,
          baseDelayMs: 200,
          maxDelayMs: 1500,
          shouldRetry: receiptRetryShouldRetry,
        },
      ),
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
    parsedDuel = {
      duelId: duelEvent.args.duelId,
      player1: duelEvent.args.player1 as `0x${string}`,
      player2: duelEvent.args.player2 as `0x${string}`,
      gameType: duelEvent.args.gameType as GameType,
      entryAmount: duelEvent.args.entryAmount as bigint,
    };
    await handleDuelCreated(
      {
        duelId: parsedDuel.duelId,
        player1: parsedDuel.player1,
        player2: parsedDuel.player2,
        gameType: parsedDuel.gameType,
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
    if (parsedDuel) {
      // The DuelCreated event decoded but registration/notification failed
      // (e.g. Redis down). Deliver match:found directly — the players must
      // not stare at "No se pudo emparejar" while their duel is live. A
      // duplicate (handleDuelCreated already notified before failing) is
      // benign: the client reducer sets the same duelId idempotently. The
      // EventProcessor still registers the duel state later (idempotency
      // guard prevents double-registration).
      try {
        const correlationId = crypto.randomUUID();
        const notifyFailures: string[] = [];
        for (const [player, opponent] of [
          [parsedDuel.player1, parsedDuel.player2],
          [parsedDuel.player2, parsedDuel.player1],
        ] as const) {
          // Per-player wrap: one player's WS failure must not skip the
          // other's delivery (same defense-in-depth as clearDuelWithRetry).
          try {
            deps.sessions.notifyPlayer(player, {
              type: 'match:found',
              correlationId,
              payload: {
                duelId: parsedDuel.duelId.toString(),
                opponent,
                gameType: parsedDuel.gameType,
                entryAmount: parsedDuel.entryAmount.toString(),
              },
            });
          } catch (notifyErr) {
            notifyFailures.push(
              `${player}: ${notifyErr instanceof Error ? notifyErr.message : String(notifyErr)}`,
            );
          }
        }
        if (notifyFailures.length > 0) {
          // Stryker disable next-line CallExpression: log line; removal alters no behavior
          logger.error('saga:onReceiptSuccess_fallback_failed', {
            txHash,
            duelId: parsedDuel.duelId.toString(),
            error: err instanceof Error ? err.message : String(err),
            notifyFailures,
            note: 'match:found fallback partially failed — EventProcessor remains the only recovery',
          });
        } else {
          // Stryker disable next-line CallExpression: log line; removal alters no behavior
          logger.warn('saga:onReceiptSuccess_fallback_delivered', {
            txHash,
            duelId: parsedDuel.duelId.toString(),
            error: err instanceof Error ? err.message : String(err),
            note: 'handleDuelCreated failed — match:found delivered directly; EventProcessor registers the duel later',
          });
        }
      } catch (fallbackErr) {
        // Stryker disable next-line CallExpression: log line; removal alters no behavior
        logger.error('saga:onReceiptSuccess_fallback_failed', {
          txHash,
          duelId: parsedDuel.duelId.toString(),
          error: err instanceof Error ? err.message : String(err),
          notifyError: fallbackErr instanceof Error ? fallbackErr.message : String(fallbackErr),
          note: 'match:found fallback also failed — EventProcessor remains the only recovery',
        });
      }
    } else {
      // Loud failure with an unknown duelId — never fabricate an empty
      // duelId message. EventProcessor remains authoritative; the frontend
      // may hit its search timeout for this edge.
      // Stryker disable next-line CallExpression: log-only — removal alters no behavior
      logger.error('saga:onReceiptSuccess_failed', {
        txHash,
        error: err instanceof Error ? err.message : String(err),
        note: 'DuelCreated not parsed — EventProcessor fallback will catch up',
      });
    }
  }
}
