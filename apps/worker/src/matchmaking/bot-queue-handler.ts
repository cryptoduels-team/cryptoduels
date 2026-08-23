/**
 * Handle the "bot already in queue" path during bot matchmaking.
 *
 * When the bot is found in a queue, this function:
 * 1. Verifies the bot is in the correct queue (tierId + gameType)
 * 2. Attempts a direct tryMatch
 * 3. Handles queue state desync (PLAYER_KEY points to wrong queue)
 * 4. Manages retry/desync recovery counters
 *
 * No behavior changes — pure extraction from executeBotMatch.
 */

import type { GameType } from '@cryptoduels/shared/src/types/duel.js';
import type { PublicClient } from 'viem';
import type { Config } from '../config.js';
import type { DuelCreator } from '../duels/creator.js';
import type { IMatchmakingQueue, ISessionManager } from '../infra/interfaces.js';
import { logger } from '../logger.js';
import type { SagaDeps } from '../ws/saga/create-duel-saga.js';
import { createDuelSaga, generateMatchEventKey } from '../ws/saga/create-duel-saga.js';
import { materializeDuelFromReceipt } from '../ws/saga/materialize-duel-from-receipt.js';
import { BOT_RETRY_DELAY_MS } from './bot.js';
import { queueGameSuffix } from './instant-game-picker.js';

/** Maximum desync recovery attempts before giving up */
const MAX_DESYNC_RECOVERIES = 3;

/** Shared dependency type for bot matchmaking operations. */
export type BotMatchDeps = Readonly<{
  matchmaking: IMatchmakingQueue;
  duelCreator: DuelCreator;
  sessions: ISessionManager;
  publicClient: PublicClient;
  config: Config;
  bus?: { emit(event: string, payload: Record<string, unknown>): void };
  /** Optional — lets the bot materialize DuelCreated immediately on receipt success (no listener lag). */
  duelState?: import('../duels/state.js').DuelStateManager;
  /** Optional — critical message delivery (match:found) via at-least-once. */
  deliveryManager?: import('../ws/delivery-manager.js').DeliveryManager;
  /** Optional — vault address for parsing the DuelCreated event from receipts. */
  vaultAddress?: `0x${string}`;
}>;

/**
 * Outcome of handleBotAlreadyInQueue — a discriminated union indicating
 * which code path was taken.
 */
export type BotQueueOutcome =
  | { action: 'matched' }
  | { action: 'desync_cleaned' }
  | { action: 'busy' }
  | { action: 'retry_exhausted' };

/**
 * Handle "bot already in queue" path.
 * Pure extraction from executeBotMatch (lines 221-309).
 * Takes explicit dependencies instead of accessing module-level state.
 */
export async function handleBotAlreadyInQueue(
  botAddress: `0x${string}`,
  tierId: number,
  gameType: GameType | undefined,
  depth: number,
  cancelQueueTimeout: (playerAddress: `0x${string}`) => void,
  retryCounters: Map<string, number>,
  desyncRecoveryCounters: Map<string, number>,
  botDeps: BotMatchDeps,
  scheduleBotMatch: (
    tierId: number,
    gameType: GameType | undefined,
    deps: BotMatchDeps,
    humanAddress?: `0x${string}`,
  ) => void,
): Promise<BotQueueOutcome> {
  const { matchmaking } = botDeps;
  const key = `${tierId}:${queueGameSuffix(gameType)}`;
  const currentRetries = retryCounters.get(key) ?? 0;

  if (currentRetries === 0) {
    logger.info('bot:already_in_queue_trying_match', { tierId, gameType });
    const match = await matchmaking.tryMatch(tierId, gameType);
    if (match) {
      desyncRecoveryCounters.delete(key);
      cancelQueueTimeout(match.player1);
      cancelQueueTimeout(match.player2);
      logger.info('bot:match_found', {
        action: 'bot_match',
        player1: match.player1,
        player2: match.player2,
        tierId,
        gameType,
      });
      const sagaDeps: SagaDeps = {
        duelCreator: botDeps.duelCreator,
        matchmaking,
        sessions: botDeps.sessions,
        bus: botDeps.bus,
        config: botDeps.config,
        // Receipt-check guard: verify the on-chain tx before compensating.
        // If createDuel throws but the tx actually mined (RPC timeout/circuit),
        // compensating locally would strand player escrow on-chain. Bounded
        // timeout so the saga can never hang; null return = trust-chain.
        receiptCheck: async (txHash: string) => {
          try {
            const receipt = await botDeps.publicClient.waitForTransactionReceipt({
              hash: txHash as `0x${string}`,
              timeout: 15_000,
            });
            return receipt.status === 'success'
              ? { status: 'success' as const }
              : { status: 'failure' as const };
          } catch {
            logger.error('saga:receipt_check_rpc_error', { txHash });
            return null;
          }
        },
        onCompensationRequeue: (tid: number, gt: GameType | undefined) => {
          const rk = `${tid}:${queueGameSuffix(gt)}`;
          retryCounters.set(rk, (retryCounters.get(rk) ?? 0) + 1);
          scheduleBotMatch(tid, gt, botDeps);
        },
        // Materialize the duel immediately on receipt success (no EventProcessor
        // lag) when the bot has the needed state — same fast-path as humans.
        // Falls back to undefined (EventProcessor catch-up + idempotency) when
        // duelState isn't available.
        // Materialize the duel immediately on receipt success (no EventProcessor
        // lag) when the bot has the needed state — same fast-path as humans.
        // Falls back to undefined (EventProcessor catch-up + idempotency) when
        // duelState isn't available.
        ...(botDeps.duelState
          ? {
              onReceiptSuccess: (txHash: string) =>
                materializeDuelFromReceipt(
                  {
                    publicClient: botDeps.publicClient,
                    duelState: botDeps.duelState as import('../duels/state.js').DuelStateManager,
                    vaultAddress: botDeps.vaultAddress,
                    sessions: botDeps.sessions,
                    bus: botDeps.bus,
                    deliveryManager: botDeps.deliveryManager,
                  },
                  txHash,
                ),
            }
          : {}),
      };
      const eventKey = generateMatchEventKey(match.player1, match.player2, match.gameType, tierId);
      await createDuelSaga(match, match.gameType, tierId, sagaDeps, { eventKey });
      return { action: 'matched' };
    } else {
      // `isInQueue` and `getPlayerQueueInfo` agreed the bot was here, but
      // `tryMatch` (ZPOPMIN x2) returned null — sorted-set desync. Clean
      // up the stale PLAYER_KEY and reschedule so the next attempt goes
      // through the add-to-queue path. Bounded by MAX_DESYNC_RECOVERIES to
      // avoid an infinite loop when removePlayer also fails persistently.
      const attempt = (desyncRecoveryCounters.get(key) ?? 0) + 1;
      desyncRecoveryCounters.set(key, attempt);
      logger.warn('bot:queue_state_desync', {
        tierId,
        gameType,
        botAddress,
        attempt,
        maxAttempts: MAX_DESYNC_RECOVERIES,
        queueDepth: depth,
      });
      if (attempt >= MAX_DESYNC_RECOVERIES) {
        logger.error('bot:queue_state_desync_exhausted', {
          tierId,
          gameType,
          botAddress,
          attempts: attempt,
        });
        desyncRecoveryCounters.delete(key);
        return { action: 'retry_exhausted' };
      }
      await matchmaking.removePlayer(botAddress);
      scheduleBotMatch(tierId, gameType, botDeps);
      return { action: 'desync_cleaned' };
    }
  } else {
    logger.debug('bot:skip_busy', { tierId, gameType });
    return { action: 'busy' };
  }
}

/**
 * Handle "bot in duel" retry path.
 * Pure extraction from executeBotMatch (lines 265-285).
 * When the bot's in-memory inDuel state is stale, schedules a retry.
 */
export function handleBotInDuelRetry(
  tierId: number,
  gameType: GameType | undefined,
  retryCounters: Map<string, number>,
  pendingTimers: Map<string, ReturnType<typeof setTimeout>>,
  executeBotMatch: (
    tierId: number,
    gameType: GameType | undefined,
    deps: BotMatchDeps,
  ) => Promise<void>,
  deps: BotMatchDeps,
  queueKey: (tierId: number, gameType: GameType | undefined) => string,
  isRetryExhausted: (
    key: string,
    tierId: number,
    gameType: GameType | undefined,
    logMsg: string,
    bus?: { emit(event: string, payload: Record<string, unknown>): void },
  ) => boolean,
): boolean {
  const retryKey = queueKey(tierId, gameType);
  if (
    isRetryExhausted(retryKey, tierId, gameType, 'bot:stale_induel_retries_exhausted', deps.bus)
  ) {
    return true; // exhausted
  }
  retryCounters.set(retryKey, (retryCounters.get(retryKey) ?? 0) + 1);
  if (!pendingTimers.has(retryKey)) {
    logger.debug('bot:retry_stale_induel', { tierId, gameType, retryMs: BOT_RETRY_DELAY_MS });
    const retryTimer = setTimeout(() => {
      pendingTimers.delete(retryKey);
      void executeBotMatch(tierId, gameType, deps);
    }, BOT_RETRY_DELAY_MS);
    retryTimer.unref();
    pendingTimers.set(retryKey, retryTimer);
  }
  return false; // not exhausted, retry scheduled
}
