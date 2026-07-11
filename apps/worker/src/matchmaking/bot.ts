/**
 * Transparent bot opponent for matchmaking.
 *
 * Joins the queue after BOT_MATCH_DELAY_MS when no human match found.
 * Uses a real on-chain wallet with deposited USDC. The bot has no WS session
 * — messages to the bot address are silently dropped by SessionManager.
 *
 * Self-healing: when the bot's on-chain `inDuel` is stuck true from a previous
 * unresolved duel, delegates to `bot-recovery.ts` which creates a WalletClient
 * from BOT_PRIVATE_KEY and calls `cancelDuel(duelId)` as the bot participant.
 *
 * Requirements: USDC in Vault, NOT inDuel on-chain, valid bot address config.
 */

import { TIERS } from '@cryptoduels/shared/src/constants/tiers.js';
import type { GameType } from '@cryptoduels/shared/src/types/duel.js';
import type { PublicClient } from 'viem';
import type { Config } from '../config.js';
import type { DuelCreator } from '../duels/creator.js';
import type { IMatchmakingQueue, ISessionManager } from '../infra/interfaces.js';
import { logger } from '../logger.js';
import { vaultAbi } from '../operator/abi.js';
import type { SagaDeps } from '../ws/saga/create-duel-saga.js';
import { createDuelSaga } from '../ws/saga/create-duel-saga.js';
import {
  attemptBotRecovery,
  isBotDisabledByRecovery,
  resetBotRecoveryState as resetRecoveryState,
} from './bot-recovery.js';
import { pickRandomInstantGame, queueGameSuffix } from './instant-game-picker.js';
import { cancelQueueTimeout } from './queue-timeout.js';

/** Delay before retrying bot matchmaking after a successful recovery (ms) */
const RECOVERY_RETRY_DELAY_MS = 1_500;

/** Delay before retrying bot matchmaking when in-memory inDuel is stale (ms) */
const BOT_RETRY_DELAY_MS = 3_000;

/** Pending bot timer per queue key — prevents duplicate bot joins */
const pendingTimers = new Map<string, ReturnType<typeof setTimeout>>();

/**
 * Human address tracked per queue key when scheduling a bot match — needed
 * to dispatch the consent offer to the right player when the timer fires
 * (Property #8). Only set by join-queue path; retry/recovery paths leave
 * it unset and fall back to the legacy auto-inject flow.
 */
const pendingHumans = new Map<string, `0x${string}`>();

/** Retry counters per queue key — prevents infinite retry/reschedule loops */
const retryCounters = new Map<string, number>();
export const MAX_BOT_RETRIES = 5;

/**
 * Cap on bot:queue_state_desync recovery cycles per (tierId, gameType).
 * Each cycle costs one scheduled bot tick (~5s) + Redis round-trips. Without a
 * cap, a permanent Redis-pipeline failure (removePlayer leaves PLAYER_KEY in
 * place → isInQueue stays true → tryMatch keeps returning null) would loop
 * forever, monopolising bot scheduling for that pairing.
 */
const desyncRecoveryCounters = new Map<string, number>();
export const MAX_DESYNC_RECOVERIES = 3;

/** Build queue key from tier and game type (undefined → 'instant' bucket) */
function queueKey(tierId: number, gameType: GameType | undefined): string {
  return `${tierId}:${queueGameSuffix(gameType)}`;
}

/** Deterministic event key for match deduplication. */
function generateMatchEventKey(p1: `0x${string}`, p2: `0x${string}`, gameType: number, tierId: number): string {
  const [first, second] = [p1.toLowerCase(), p2.toLowerCase()].sort();
  return `match:${first}:${second}:${gameType}:${tierId}`;
}

/** Check if retry counter is exhausted, emitting event if so. Returns true if exhausted. */
function isRetryExhausted(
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

export interface BotDeps {
  readonly matchmaking: IMatchmakingQueue;
  readonly duelCreator: DuelCreator;
  readonly sessions: ISessionManager;
  readonly publicClient: PublicClient;
  readonly config: Config;
  readonly bus?: { emit(event: string, payload: Record<string, unknown>): void };
}

/**
 * Schedule a bot join for a queue. Idempotent per queue key.
 * Called after a real player joins — fires after BOT_MATCH_DELAY_MS.
 */
export function scheduleBotMatch(
  tierId: number,
  gameType: GameType | undefined,
  deps: Readonly<BotDeps>,
  humanAddress?: `0x${string}`,
): void {
  if (!deps.config.botEnabled || !deps.config.botAddress?.startsWith('0x')) return;
  if (isBotDisabledByRecovery()) return;

  const key = queueKey(tierId, gameType);

  // Check retry counter — prevents infinite compensation reschedule loops
  if (isRetryExhausted(key, tierId, gameType, 'bot:compensation_retries_exhausted', deps.bus))
    return;

  // Already scheduled for this queue — skip
  if (pendingTimers.has(key)) return;

  if (humanAddress) pendingHumans.set(key, humanAddress);

  const timer = setTimeout(() => {
    pendingTimers.delete(key);
    const human = pendingHumans.get(key);
    pendingHumans.delete(key);

    if (deps.config.botConsentEnabled && human) {
      // Lazy import avoids circular dependency: bot-consent-wiring re-imports
      // executeBotMatch from this module.
      // For instant-mode (gameType undefined), resolve a concrete game at
      // offer time — the bot consent UX surfaces a specific game to the human.
      // The full instant-pool randomization at pair time still applies for
      // human-human pairs (engram #1681).
      const gameTypeForOffer: GameType = gameType ?? pickRandomInstantGame();
      void (async () => {
        const { dispatchBotOffer } = await import('./bot-consent-wiring.js');
        await dispatchBotOffer(human, tierId, gameTypeForOffer, deps);
      })();
    } else {
      void executeBotMatch(tierId, gameType, deps);
    }
  }, deps.config.botMatchDelayMs);

  // Do not keep the process alive just for the bot timer
  timer.unref();
  pendingTimers.set(key, timer);

  logger.debug('bot:scheduled', {
    tierId,
    gameType,
    delayMs: deps.config.botMatchDelayMs,
    consentGated: deps.config.botConsentEnabled && Boolean(humanAddress),
  });
}


/** Cancel a pending bot join for a queue (real match found or player left). */
export function cancelBotMatch(tierId: number, gameType: GameType | undefined): void {
  const key = queueKey(tierId, gameType);
  const timer = pendingTimers.get(key);
  if (timer) {
    clearTimeout(timer);
    pendingTimers.delete(key);
    pendingHumans.delete(key);
    logger.debug('bot:cancelled', { tierId, gameType });
  }
}

/** Cancel all pending bot timers (graceful shutdown). */
export function cancelAllBotTimers(): void {
  for (const timer of pendingTimers.values()) {
    clearTimeout(timer);
  }
  pendingTimers.clear();
  pendingHumans.clear();
  retryCounters.clear();
  desyncRecoveryCounters.clear();
}

/** Reset retry counters — exposed for testing. */
export function resetBotRetryCounters(): void {
  retryCounters.clear();
  desyncRecoveryCounters.clear();
}

/** Reset recovery state — exposed for testing (delegates to bot-recovery) */
export function resetBotRecoveryState(): void {
  resetRecoveryState();
}

// @security Reads vault balance and triggers duel creation (escrow). Pre-checks: vault balance >= tier entry,
// bot not inDuel on-chain. Failure triggers compensation (clear inDuel + requeue human).
/**
 * Execute a bot match attempt: pre-checks, join queue, tryMatch, run createDuelSaga.
 * Exported because the upcoming bot-consent module (Property #8) will invoke it
 * after explicit player consent. Idempotent per (tierId, gameType) via pendingTimers
 * and retryCounters.
 */
export async function executeBotMatch(
  tierId: number,
  gameType: GameType | undefined,
  deps: BotDeps,
): Promise<void> {
  const botAddress = deps.config.botAddress.toLowerCase() as `0x${string}`;

  // Check: queue still has someone waiting
  const depth = await deps.matchmaking.queueDepth(tierId, gameType);
  if (depth === 0) {
    logger.debug('bot:skip_empty_queue', { tierId, gameType });
    return;
  }

  // Check: bot is already in a queue.
  // In multi-instance setups, another worker may have added the bot to the
  // shared queue. When retry counter is 0 (no prior compensation on this
  // instance), attempt tryMatch directly — a human may be stuck waiting.
  // When counter > 0, this is a compensation retry that will be handled by
  // the scheduled timer from onCompensationRequeue.
  if (await deps.matchmaking.isInQueue(botAddress)) {
    // Verify the bot's stored queue info matches THIS pairing. The Redis
    // backend can desync: `isInQueue` checks PLAYER_KEY (a hash with TTL)
    // while `tryMatch` does ZPOPMIN on the sorted set (no TTL). The
    // post-atomicPair pipeline that DELs PLAYER_KEY is a separate non-atomic
    // step — a partial failure leaves PLAYER_KEY pointing at a queue the bot
    // is no longer in. Without the check below, `tryMatch` would return null
    // silently (no log, no pair, no recovery) and the player times out at 60s.
    const botQueueInfo = await deps.matchmaking.getPlayerQueueInfo(botAddress);
    const botInThisQueue =
      botQueueInfo !== null &&
      botQueueInfo.tierId === tierId &&
      botQueueInfo.gameType === gameType;

    if (!botInThisQueue) {
      logger.warn('bot:stale_player_key_different_queue', {
        tierId,
        gameType,
        storedTier: botQueueInfo?.tierId ?? null,
        storedGame: botQueueInfo?.gameType ?? null,
      });
      await deps.matchmaking.removePlayer(botAddress);
      // Fall through to the "bot not in queue" path so the bot is added fresh.
    } else {
      const key = queueKey(tierId, gameType);
      const currentRetries = retryCounters.get(key) ?? 0;
      if (currentRetries === 0) {
        logger.info('bot:already_in_queue_trying_match', { tierId, gameType });
        const match = await deps.matchmaking.tryMatch(tierId, gameType);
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
            duelCreator: deps.duelCreator,
            matchmaking: deps.matchmaking,
            sessions: deps.sessions,
            bus: deps.bus,
            config: deps.config,
            onCompensationRequeue: (tid: number, gt: GameType | undefined) => {
              const rk = queueKey(tid, gt);
              retryCounters.set(rk, (retryCounters.get(rk) ?? 0) + 1);
              scheduleBotMatch(tid, gt, deps);
            },
          };
          const eventKey = generateMatchEventKey(match.player1, match.player2, match.gameType, tierId);
          await createDuelSaga(match, match.gameType, tierId, sagaDeps, { eventKey });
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
          await deps.matchmaking.removePlayer(botAddress);
          scheduleBotMatch(tierId, gameType, deps);
        }
      } else {
        logger.debug('bot:skip_busy', { tierId, gameType });
      }
      return;
    }
  }

  // Check: bot is not in a duel (in-memory state may lag behind on-chain)
  if (await deps.matchmaking.isInDuel(botAddress)) {
    // In-memory inDuel may be stale (DuelResolved event not yet processed).
    // Re-schedule a retry after event processing lag (capped at MAX_BOT_RETRIES).
    const retryKey = queueKey(tierId, gameType);
    if (
      isRetryExhausted(retryKey, tierId, gameType, 'bot:stale_induel_retries_exhausted', deps.bus)
    )
      return;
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
    return;
  }

  // Check: bot has sufficient vault balance
  const tier = TIERS.find((t) => t.id === tierId);
  if (!tier) {
    logger.warn('bot:invalid_tier', { tierId });
    return;
  }

  try {
    const botBalance = (await deps.publicClient.readContract({
      address: deps.config.vaultAddress,
      abi: vaultAbi,
      functionName: 'balances',
      args: [botAddress],
    })) as bigint;

    if (botBalance < tier.entryAmount) {
      logger.warn('bot:insufficient_balance', {
        tierId,
        required: tier.entryAmount.toString(),
        available: botBalance.toString(),
      });
      return;
    }
  } catch (err) {
    logger.error('bot:balance_check_failed', {
      error: err instanceof Error ? err.message : String(err),
    });
    return;
  }

  // Check: bot is not inDuel on-chain
  try {
    const inDuel = (await deps.publicClient.readContract({
      address: deps.config.vaultAddress,
      abi: vaultAbi,
      functionName: 'inDuel',
      args: [botAddress],
    })) as boolean;

    if (inDuel) {
      logger.warn('bot:skip_in_duel_onchain', { tierId, gameType, botAddress });
      // Attempt self-healing via bot-recovery module
      const recovered = await attemptBotRecovery(botAddress, deps);
      if (recovered) {
        // Reset retry counter after successful recovery so the bot doesn't
        // permanently stop after 5 recovery cycles across process lifetime.
        retryCounters.delete(queueKey(tierId, gameType));

        // Re-trigger bot matchmaking after a short delay to let on-chain state settle
        logger.info('bot:recovery:scheduling_retry', {
          tierId,
          gameType,
          delayMs: RECOVERY_RETRY_DELAY_MS,
        });
        setTimeout(() => {
          scheduleBotMatch(tierId, gameType, deps);
        }, RECOVERY_RETRY_DELAY_MS).unref();
      }
      return;
    }
  } catch (err) {
    logger.error('bot:induel_check_failed', {
      error: err instanceof Error ? err.message : String(err),
    });
    return;
  }

  // Join the queue as the bot
  const result = await deps.matchmaking.addPlayer(botAddress, tierId, gameType);
  if (!result.success) {
    logger.warn('bot:join_failed', {
      tierId,
      gameType,
      errorCode: result.errorCode,
    });
    return;
  }

  logger.info('bot:joined_queue', {
    action: 'bot_join',
    tierId,
    gameType,
    botAddress,
  });

  // Try to match immediately
  const match = await deps.matchmaking.tryMatch(tierId, gameType);
  if (!match) {
    logger.warn('bot:no_match_after_join', { tierId, gameType });
    return;
  }

  // Successful match — cancel queue timeouts for both players and reset retry counter
  cancelQueueTimeout(match.player1);
  cancelQueueTimeout(match.player2);
  retryCounters.delete(queueKey(tierId, gameType));

  logger.info('bot:match_found', {
    action: 'bot_match',
    player1: match.player1,
    player2: match.player2,
    tierId,
    gameType,
  });

  // Build SagaDeps from BotDeps and delegate to createDuelSaga
  const sagaDeps: SagaDeps = {
    duelCreator: deps.duelCreator,
    matchmaking: deps.matchmaking,
    sessions: deps.sessions,
    bus: deps.bus,
    config: deps.config,
    onCompensationRequeue: (tid: number, gt: GameType | undefined) => {
      const rk = queueKey(tid, gt);
      retryCounters.set(rk, (retryCounters.get(rk) ?? 0) + 1);
      scheduleBotMatch(tid, gt, deps);
    },
  };

  // Use match.gameType (concrete) for the saga — instant-mode pairs receive
  // their resolved random game from tryMatch (engram #1681).
  const eventKey = generateMatchEventKey(match.player1, match.player2, match.gameType, tierId);
  await createDuelSaga(match, match.gameType, tierId, sagaDeps, { eventKey });
}
