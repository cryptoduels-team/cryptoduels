/**
 * Handle the "bot already in queue" path during bot matchmaking.
 *
 */

import type { GameType } from '@cryptoduels/shared/types/duel';
import type { PublicClient } from 'viem';
import type { Config } from '../config.js';
import type { DuelCreator } from '../duels/creator.js';
import type { IMatchmakingQueue, ISessionManager } from '../infra/interfaces.js';
import { logger } from '../logger.js';
import { createDuelSaga, generateMatchEventKey } from '../ws/saga/create-duel-saga.js';
import { MAX_DESYNC_RECOVERIES } from './bot-constants.js';
import type { BotEnterQueueDeps } from './bot-enter-queue.js';
import { buildBotSagaDeps } from './bot-saga-deps.js';
import { queueKey } from './queue-keys.js';

export type BotMatchDeps = Readonly<{
  matchmaking: IMatchmakingQueue;
  duelCreator: DuelCreator;
  sessions: ISessionManager;
  publicClient: PublicClient;
  config: Config;
  bus?: { emit(event: string, payload: Record<string, unknown>): void };
  /**
   * Test seam for the saga's inDuel pre-flight. Production leaves it unset:
   * buildBotSagaDeps then wires the real `vault.inDuel` publicClient read
   * (S6) — the saga never runs without a check in production.
   */
  onChainDuelCheck?: (address: `0x${string}`) => Promise<boolean>;
  /**
   * Test seam for the bot's on-chain queue-entry pre-flight (B1). Production
   * reads `queueEntryOf(bot)`; null = no live entry.
   */
  onChainQueueEntry?: BotEnterQueueDeps['onChainQueueEntry'];
  /**
   * Test seam — injects the bot wallet client (client + account). Production
   * creates it from BOT_PRIVATE_KEY via getBotWalletClient.
   */
  botWalletClient?: BotEnterQueueDeps['walletClient'];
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

  // S4c (bot-consent-settlement-fix): the retryCounters / skip_busy gate is
  // DELETED. With the scheduled-inject retired (scheduleBotMatch is a logged
  // no-op), an incremented counter never unlocked — one compensation
  // permanently disarmed the bot for the queue key while it kept consuming
  // human consents at debug level (the R2-1 livelock, confirmed by three
  // independent agents). The bot is always retried here: the only re-entry
  // is the next queue:timeout fire, and the desync branch below stays
  // bounded by MAX_DESYNC_RECOVERIES.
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
    const sagaDeps = buildBotSagaDeps(botDeps, scheduleBotMatch);

    const eventKey = generateMatchEventKey(match.player1, match.player2, match.gameType, tierId);
    await createDuelSaga(match, match.gameType, tierId, sagaDeps, { eventKey });
    return;
  }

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
}
