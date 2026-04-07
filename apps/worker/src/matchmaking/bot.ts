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

import type { PublicClient } from 'viem';
import type { GameType } from '@cryptoduels/shared/src/types/duel.js';
import { vaultAbi } from '../operator/abi.js';
import { logger } from '../logger.js';
import type { Config } from '../config.js';
import type { IMatchmakingQueue, PlayerEntry } from '../infra/interfaces.js';
import type { DuelCreator } from '../duels/creator.js';
import type { SessionManager } from '../ws/sessions.js';
import { TIERS } from '@cryptoduels/shared/src/constants/tiers.js';
import crypto from 'node:crypto';
import {
  attemptBotRecovery,
  isBotDisabledByRecovery,
  resetBotRecoveryState as resetRecoveryState,
} from './bot-recovery.js';

/** Delay before retrying bot matchmaking after a successful recovery (ms) */
const RECOVERY_RETRY_DELAY_MS = 1_500;

/** Pending bot timer per queue key — prevents duplicate bot joins */
const pendingTimers = new Map<string, ReturnType<typeof setTimeout>>();

export interface BotDeps {
  readonly matchmaking: IMatchmakingQueue;
  readonly duelCreator: DuelCreator;
  readonly sessions: SessionManager;
  readonly publicClient: PublicClient;
  readonly config: Config;
}

/**
 * Schedule a bot join for a queue. Idempotent per queue key.
 * Called after a real player joins — fires after BOT_MATCH_DELAY_MS.
 */
export function scheduleBotMatch(
  tierId: number,
  gameType: GameType,
  deps: Readonly<BotDeps>,
): void {
  if (!deps.config.botEnabled || !deps.config.botAddress || !deps.config.botAddress.startsWith('0x')) return;
  if (isBotDisabledByRecovery()) return;

  const key = `${tierId}:${gameType}`;

  // Already scheduled for this queue — skip
  if (pendingTimers.has(key)) return;

  const timer = setTimeout(() => {
    pendingTimers.delete(key);
    void botJoinQueue(tierId, gameType, deps);
  }, deps.config.botMatchDelayMs);

  // Do not keep the process alive just for the bot timer
  timer.unref();
  pendingTimers.set(key, timer);

  logger.debug('bot:scheduled', {
    tierId,
    gameType,
    delayMs: deps.config.botMatchDelayMs,
  });
}

/** Cancel a pending bot join for a queue (real match found or player left). */
export function cancelBotMatch(tierId: number, gameType: GameType): void {
  const key = `${tierId}:${gameType}`;
  const timer = pendingTimers.get(key);
  if (timer) {
    clearTimeout(timer);
    pendingTimers.delete(key);
    logger.debug('bot:cancelled', { tierId, gameType });
  }
}

/** Cancel all pending bot timers (graceful shutdown). */
export function cancelAllBotTimers(): void {
  for (const [key, timer] of pendingTimers) {
    clearTimeout(timer);
  }
  pendingTimers.clear();
}

/** Reset recovery state — exposed for testing (delegates to bot-recovery) */
export function resetBotRecoveryState(): void {
  resetRecoveryState();
}

// @security Reads vault balance and triggers duel creation (escrow). Pre-checks: vault balance >= tier entry,
// bot not inDuel on-chain. Failure triggers compensation (clear inDuel + requeue human).
/** Bot joins the queue after pre-checks (queue depth, inDuel, vault balance). */
async function botJoinQueue(
  tierId: number,
  gameType: GameType,
  deps: BotDeps,
): Promise<void> {
  const botAddress = deps.config.botAddress.toLowerCase() as `0x${string}`;

  // Check: queue still has someone waiting
  const depth = await deps.matchmaking.queueDepth(tierId, gameType);
  if (depth === 0) {
    logger.debug('bot:skip_empty_queue', { tierId, gameType });
    return;
  }

  // Check: bot is not already in a queue
  if (await deps.matchmaking.isInQueue(botAddress)) {
    logger.debug('bot:skip_busy', { tierId, gameType });
    return;
  }

  // Check: bot is not in a duel (in-memory state may lag behind on-chain)
  if (await deps.matchmaking.isInDuel(botAddress)) {
    // In-memory inDuel may be stale (DuelResolved event not yet processed).
    // Re-schedule a single retry after event processing lag.
    const retryKey = `${tierId}:${gameType}`;
    if (!pendingTimers.has(retryKey)) {
      const BOT_RETRY_DELAY_MS = 3_000;
      logger.debug('bot:retry_stale_induel', { tierId, gameType, retryMs: BOT_RETRY_DELAY_MS });
      const retryTimer = setTimeout(() => {
        pendingTimers.delete(retryKey);
        void botJoinQueue(tierId, gameType, deps);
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
    const botBalance = await deps.publicClient.readContract({
      address: deps.config.vaultAddress,
      abi: vaultAbi,
      functionName: 'balances',
      args: [botAddress],
    }) as bigint;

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
    const inDuel = await deps.publicClient.readContract({
      address: deps.config.vaultAddress,
      abi: vaultAbi,
      functionName: 'inDuel',
      args: [botAddress],
    }) as boolean;

    if (inDuel) {
      logger.warn('bot:skip_in_duel_onchain', { tierId, gameType, botAddress });
      // Attempt self-healing via bot-recovery module
      const recovered = await attemptBotRecovery(botAddress, deps);
      if (recovered) {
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

  logger.info('bot:match_found', {
    action: 'bot_match',
    player1: match.player1,
    player2: match.player2,
    tierId,
    gameType,
  });

  // Notify both players about pending match — bot has no WS session,
  // so notifyPlayer for the bot address will silently return false.
  deps.sessions.notifyPlayers([match.player1, match.player2], {
    type: 'match:pending',
    payload: {
      gameType,
      tier: tierId,
    },
  });

  // Create duel on-chain
  try {
    await deps.duelCreator.createDuel(match.player1, match.player2, gameType, tierId);
  } catch (err) {
    logger.error('bot:create_duel_failed', {
      player1: match.player1,
      player2: match.player2,
      error: err instanceof Error ? err.message : String(err),
    });

    // Compensate: clear inDuel status so both players can re-queue
    await compensateFailedDuel(match, botAddress, tierId, gameType, deps);
  }
}

/**
 * Compensate a failed duel creation: clear both players' inDuel status,
 * re-queue the human player, and notify them.
 */
async function compensateFailedDuel(
  match: { player1: `0x${string}`; player2: `0x${string}` },
  botAddress: `0x${string}`,
  tierId: number,
  gameType: GameType,
  deps: BotDeps,
): Promise<void> {
  for (const player of [match.player1, match.player2]) {
    try {
      await deps.matchmaking.clearDuel(player);
    } catch (clearErr) {
      logger.error('bot:compensate:clear_failed', {
        player,
        error: clearErr instanceof Error ? clearErr.message : String(clearErr),
      });
    }
  }

  // Re-queue the human player (bot doesn't need re-queuing)
  const humanPlayer = match.player1 === botAddress ? match.player2 : match.player1;
  try {
    await deps.matchmaking.addPlayer(humanPlayer, tierId, gameType);
  } catch (requeueErr) {
    logger.error('bot:compensate:requeue_failed', {
      player: humanPlayer,
      error: requeueErr instanceof Error ? requeueErr.message : String(requeueErr),
    });
  }

  // Notify the human player
  deps.sessions.notifyPlayers([humanPlayer], {
    type: 'duel:cancelled',
    correlationId: crypto.randomUUID(),
    payload: {
      duelId: '0',
      reason: 'Duel creation failed — you have been re-queued',
    },
  });

  // Reschedule bot match so the human doesn't wait forever
  scheduleBotMatch(tierId, gameType, deps);
}
