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

import { TIERS } from '@cryptoduels/shared/constants/tiers';
import type { GameType } from '@cryptoduels/shared/types/duel';
import { logger } from '../logger.js';
import { vaultAbi } from '../operator/abi.js';
import { createDuelSaga, generateMatchEventKey } from '../ws/saga/create-duel-saga.js';
import { botEnterQueue } from './bot-enter-queue.js';
import { type BotMatchDeps, handleBotAlreadyInQueue } from './bot-queue-handler.js';
import {
  attemptBotRecovery,
  isBotDisabledByRecovery,
  resetBotRecoveryState as resetRecoveryState,
} from './bot-recovery.js';
import { buildBotSagaDeps } from './bot-saga-deps.js';
import { queueKey } from './queue-keys.js';
import { cancelQueueTimeout } from './queue-timeout.js';

/** Pending bot timer per queue key — prevents duplicate bot joins */
const pendingTimers = new Map<string, ReturnType<typeof setTimeout>>();

/** Retry counters per queue key — prevents infinite retry/reschedule loops */
const retryCounters = new Map<string, number>();

/**
 * Cap on bot:queue_state_desync recovery cycles per (tierId, gameType).
 * Each cycle costs one scheduled bot tick (~5s) + Redis round-trips. Without a
 * cap, a permanent Redis-pipeline failure (removePlayer leaves PLAYER_KEY in
 * place → isInQueue stays true → tryMatch keeps returning null) would loop
 * forever, monopolising bot scheduling for that pairing.
 */
const desyncRecoveryCounters = new Map<string, number>();

export type BotDeps = BotMatchDeps;

/**
 * Retired scheduler — bot auto-inject is GONE (odd/tasks/bot-fallback-liveness.md
 * T1/S3). The bot joins only via the liveness path: the queue-timeout handler
 * calls executeBotMatch when a waiting human's max-wait fires. A scheduled
 * timer must never pair the bot inside the dynamic-window race, so this is a
 * logged no-op kept for the call sites (saga compensation, recovery) until
 * they are re-pointed in this commit.
 *
 * @security The empty body is the fix: any accidental call site fails the
 * bot-liveness tests (L1.1/L1.4) instead of silently pairing a bot.
 */
export function scheduleBotMatch(
  tierId: number,
  gameType: GameType | undefined,
  deps: Readonly<BotDeps>,
): void {
  if (!deps.config.botEnabled || !deps.config.botAddress?.startsWith('0x')) return;
  logger.debug('bot:schedule_retired', {
    tierId,
    gameType,
    note: 'bot auto-inject removed — executeBotMatch fires only from the queue-timeout path',
  });
}

/** Cancel a pending bot join for a queue (real match found or player left). */
export function cancelBotMatch(tierId: number, gameType: GameType | undefined): void {
  const key = queueKey(tierId, gameType);
  const timer = pendingTimers.get(key);
  if (timer) {
    clearTimeout(timer);
    pendingTimers.delete(key);
    logger.debug('bot:cancelled', { tierId, gameType });
  }
}

/** Cancel all pending bot timers (graceful shutdown). */
export function cancelAllBotTimers(): void {
  for (const timer of pendingTimers.values()) {
    clearTimeout(timer);
  }
  pendingTimers.clear();
  retryCounters.clear();
  desyncRecoveryCounters.clear();
}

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
 * Idempotent per (tierId, gameType) via pendingTimers and retryCounters; invoked
 * Called ONLY from the liveness path — the queue-timeout handler in
 * join-queue.ts fires it when a waiting human's max-wait expires. The old
 * auto-inject (5s timer + ~2s retries) let the bot intercept the dynamic
 * rating window before two humans could pair (live defect: duels 28-31 on
 * Saigon — see odd/tasks/bot-fallback-liveness.md S1).
 */
export async function executeBotMatch(
  tierId: number,
  gameType: GameType | undefined,
  deps: BotDeps,
): Promise<void> {
  // Liveness gate: config gate first (disabled bot = no-op), then address.
  if (!deps.config.botEnabled || !deps.config.botAddress?.startsWith('0x')) return;
  if (isBotDisabledByRecovery()) return;
  const botAddress = deps.config.botAddress.toLowerCase() as `0x${string}`;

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
    const botMatchesQueue =
      botQueueInfo !== null && botQueueInfo.tierId === tierId && botQueueInfo.gameType === gameType;

    if (!botMatchesQueue) {
      logger.warn('bot:stale_player_key_different_queue', {
        tierId,
        gameType,
        storedTier: botQueueInfo?.tierId ?? null,
        storedGame: botQueueInfo?.gameType ?? null,
      });
      await deps.matchmaking.removePlayer(botAddress);
      // Fall through to the "bot not in queue" path so the bot is added fresh.
    } else {
      await handleBotAlreadyInQueue(
        botAddress,
        tierId,
        gameType,
        depth,
        cancelQueueTimeout,
        retryCounters,
        desyncRecoveryCounters,
        deps,
        scheduleBotMatch,
      );
      // All outcome paths (matched, desync_cleaned, retry_exhausted, busy)
      // end this branch — retry scheduling is owned by the handlers.
      return;
    }
  }

  // Check: bot is not in a duel (in-memory state may lag behind on-chain).
  // Liveness gate: NO retry loop — the only re-entry is the next queue:timeout
  // fire (the human was already notified queue:timeout by the handler that
  // called this). Log and return.
  if (await deps.matchmaking.isInDuel(botAddress)) {
    logger.warn('bot:skip_in_duel_redis', { tierId, gameType, botAddress });
    return;
  }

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
      cause: err instanceof Error && err.cause ? String(err.cause) : undefined,
    });
    return;
  }

  try {
    const inDuel = (await deps.publicClient.readContract({
      address: deps.config.vaultAddress,
      abi: vaultAbi,
      functionName: 'inDuel',
      args: [botAddress],
    })) as boolean;

    if (inDuel) {
      logger.warn('bot:skip_in_duel_onchain', { tierId, gameType, botAddress });
      // Attempt self-healing via bot-recovery module. NO scheduling retry: the
      // bot returns via the next queue:timeout fire (liveness path only).
      const recovered = await attemptBotRecovery(botAddress, deps);
      if (recovered) {
        // Reset retry counter after successful recovery so the bot doesn't
        // permanently stop after 5 recovery cycles across process lifetime.
        retryCounters.delete(queueKey(tierId, gameType));
        logger.info('bot:recovery:done', { tierId, gameType });
      }
      return;
    }
  } catch (err) {
    logger.error('bot:induel_check_failed', {
      error: err instanceof Error ? err.message : String(err),
      cause: err instanceof Error && err.cause ? String(err.cause) : undefined,
    });
    return;
  }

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

  // B1 (bot-consent-settlement-fix S1): the bot signs its own enterQueue for
  // the announced (gameType, tier) BEFORE any pairing announcement. The
  // pairing invariant: a pairing may be announced only when both participants
  // can settle it on-chain. gameType here is the queue's concrete game (the
  // instant bucket resolves the concrete game BEFORE joining — join-queue
  // passes the resolved game to addPlayer), so the entry always covers the
  // game the saga will announce; the queueEntryOf pre-flight is the guard
  // (live entry for a different game/tier → no announcement).
  const resolvedGameType = gameType as GameType;
  const entryResult = await botEnterQueue(tierId, resolvedGameType, tier.entryAmount, {
    publicClient:
      deps.publicClient as unknown as import('./bot-enter-queue.js').BotEnterQueueDeps['publicClient'],
    config: deps.config,
    walletClient: deps.botWalletClient,
    onChainQueueEntry: deps.onChainQueueEntry,
  });
  if (!entryResult.ok) {
    logger.warn('bot:skip_cannot_settle', {
      action: 'bot_skip_cannot_settle',
      tierId,
      gameType,
      reason: entryResult.reason,
    });
    // The bot cannot commit on-chain → do NOT announce a doomed pairing.
    await deps.matchmaking.removePlayer(botAddress);
    return;
  }

  const match = await deps.matchmaking.tryMatch(tierId, gameType);
  if (!match) {
    logger.warn('bot:no_match_after_join', { tierId, gameType });
    return;
  }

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

  // Single saga-wiring owner (buildBotSagaDeps) — receipt-check trust-chain (Decision #3).
  const sagaDeps = buildBotSagaDeps(deps, retryCounters, scheduleBotMatch);

  // Use match.gameType (concrete) for the saga — instant-mode pairs receive
  // their resolved random game from tryMatch (engram #1681).
  const eventKey = generateMatchEventKey(match.player1, match.player2, match.gameType, tierId);
  await createDuelSaga(match, match.gameType, tierId, sagaDeps, { eventKey });
}
