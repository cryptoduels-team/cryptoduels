/**
 * Handle the "bot already in queue" path during bot matchmaking.
 *
 */

import type { GameType } from '@cryptoduels/shared/src/types/duel.js';
import type { PublicClient } from 'viem';
import type { Config } from '../config.js';
import type { DuelCreator } from '../duels/creator.js';
import type { DuelStateManager } from '../duels/state.js';
import type { IMatchmakingQueue, ISessionManager } from '../infra/interfaces.js';
import { logger } from '../logger.js';
import type { DeliveryManager } from '../ws/delivery-manager.js';
import { createDuelSaga, generateMatchEventKey } from '../ws/saga/create-duel-saga.js';
import { BOT_RETRY_DELAY_MS, MAX_BOT_RETRIES, MAX_DESYNC_RECOVERIES } from './bot-constants.js';
import { buildBotSagaDeps } from './bot-saga-deps.js';
import { queueKey } from './queue-keys.js';

export type BotMatchDeps = Readonly<{
  matchmaking: IMatchmakingQueue;
  duelCreator: DuelCreator;
  sessions: ISessionManager;
  publicClient: PublicClient;
  config: Config;
  bus?: { emit(event: string, payload: Record<string, unknown>): void };
  /** Optional — lets the bot materialize DuelCreated immediately on receipt success (no listener lag). */
  duelState?: DuelStateManager;
  /** Optional — critical message delivery (match:found) via at-least-once. */
  deliveryManager?: DeliveryManager;
  /** Optional — vault address for parsing the DuelCreated event from receipts. */
  vaultAddress?: `0x${string}`;
}>;

/**
 * Handle "bot already in queue" path.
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
): Promise<void> {
  const { matchmaking } = botDeps;
  const key = queueKey(tierId, gameType);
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
      // Single saga-wiring owner (buildBotSagaDeps) — receipt-check trust-chain (Decision #3).
      const sagaDeps = buildBotSagaDeps(botDeps, retryCounters, scheduleBotMatch);

      const eventKey = generateMatchEventKey(match.player1, match.player2, match.gameType, tierId);
      await createDuelSaga(match, match.gameType, tierId, sagaDeps, { eventKey });
      return;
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
        return;
      }
      await matchmaking.removePlayer(botAddress);
      scheduleBotMatch(tierId, gameType, botDeps);
      return;
    }
  } else {
    logger.debug('bot:skip_busy', { tierId, gameType });
    return;
  }
}

/**
 * Handle "bot in duel" retry path.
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
): void {
  const retryKey = queueKey(tierId, gameType);
  if (
    isRetryExhausted(
      retryCounters,
      retryKey,
      tierId,
      gameType,
      'bot:stale_induel_retries_exhausted',
      deps.bus,
    )
  ) {
    return;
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
}

/**
 * Retry-cap guard shared by the bot retry paths. Emits BotMatchExhausted when
 * the counter hits MAX_BOT_RETRIES so monitoring can observe the give-up.
 */
export function isRetryExhausted(
  retryCounters: Map<string, number>,
  key: string,
  tierId: number,
  gameType: GameType | undefined,
  logTag: string,
  bus?: { emit(event: string, payload: Record<string, unknown>): void },
): boolean {
  const currentRetries = retryCounters.get(key) ?? 0;
  if (currentRetries >= MAX_BOT_RETRIES) {
    logger.error(logTag, {
      tierId,
      gameType,
      retries: currentRetries,
      maxRetries: MAX_BOT_RETRIES,
    });
    bus?.emit('BotMatchExhausted', { tierId, gameType });
    return true;
  }
  return false;
}
