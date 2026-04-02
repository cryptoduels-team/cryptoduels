/**
 * Transparent bot opponent for matchmaking.
 *
 * When a real player joins the queue and no human opponent is found within
 * BOT_MATCH_DELAY_MS, the bot "joins" the same tier+gameType queue so the
 * normal matchmaking flow pairs them. The bot uses a real on-chain wallet
 * with deposited USDC — all transactions (createDuel, VRF, escrow) are real.
 *
 * The bot is TRANSPARENT: the frontend shows "Bot" as the opponent name.
 * The bot never connects via WebSocket — it has no session. Server-side
 * messages sent to the bot address are silently dropped by SessionManager
 * (notifyPlayer returns false for unknown addresses).
 *
 * Bot wallet requirements:
 *   - Must have USDC deposited in the Vault (covers entry amount)
 *   - Must NOT be inDuel on-chain when joining (enforced by the contract)
 *   - Vault balance checked before joining to avoid revert on createDuel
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
 * Schedule a bot join for a specific tier+gameType queue.
 *
 * Called after a real player joins the queue. If no match is found
 * within BOT_MATCH_DELAY_MS, the bot joins and triggers a match.
 *
 * Idempotent: if a timer is already pending for this queue, it's a no-op.
 */
export function scheduleBotMatch(
  tierId: number,
  gameType: GameType,
  deps: BotDeps,
): void {
  if (!deps.config.botEnabled || !deps.config.botAddress || !deps.config.botAddress.startsWith('0x')) return;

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

/**
 * Cancel a pending bot join for a queue.
 *
 * Called when a real player matches before the bot timer fires,
 * or when the waiting player leaves the queue.
 */
export function cancelBotMatch(tierId: number, gameType: GameType): void {
  const key = `${tierId}:${gameType}`;
  const timer = pendingTimers.get(key);
  if (timer) {
    clearTimeout(timer);
    pendingTimers.delete(key);
    logger.debug('bot:cancelled', { tierId, gameType });
  }
}

/**
 * Cancel all pending bot timers.
 * Called during graceful shutdown.
 */
export function cancelAllBotTimers(): void {
  for (const [key, timer] of pendingTimers) {
    clearTimeout(timer);
  }
  pendingTimers.clear();
}

/**
 * Bot joins the queue and triggers matchmaking.
 *
 * Pre-checks:
 * 1. Queue still has a waiting player (someone didn't leave/match already)
 * 2. Bot is not already in a duel (on-chain check)
 * 3. Bot has enough vault balance for this tier
 */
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

  // Check: bot is not already in a queue or duel
  if (await deps.matchmaking.isInQueue(botAddress) || await deps.matchmaking.isInDuel(botAddress)) {
    logger.debug('bot:skip_busy', { tierId, gameType });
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
      args: [botAddress as `0x${string}`],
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
      args: [botAddress as `0x${string}`],
    }) as boolean;

    if (inDuel) {
      logger.debug('bot:skip_in_duel_onchain', { tierId, gameType });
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
    try {
      await deps.matchmaking.clearDuel(match.player1);
    } catch (clearErr) {
      logger.error('bot:compensate:clear_p1_failed', {
        player: match.player1,
        error: clearErr instanceof Error ? clearErr.message : String(clearErr),
      });
    }
    try {
      await deps.matchmaking.clearDuel(match.player2);
    } catch (clearErr) {
      logger.error('bot:compensate:clear_p2_failed', {
        player: match.player2,
        error: clearErr instanceof Error ? clearErr.message : String(clearErr),
      });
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
  }
}
