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
import { cancelQueueTimeout } from './queue-timeout.js';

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
 * T1/S3) and, since bot-consent-settlement-fix S4c, the compensation/requeue
 * call sites re-enter via the liveness path (next queue:timeout fire), so
 * nothing schedules anymore. Kept as a logged no-op ONLY because the desync
 * branch of handleBotAlreadyInQueue still passes it to buildBotSagaDeps —
 * the next cleanup deletes it together with that parameter.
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

/** Reset all bot scheduling state (graceful shutdown). */
export function cancelAllBotTimers(): void {
  desyncRecoveryCounters.clear();
}

/**
 * S4c (bot-consent-settlement-fix): the pending scheduler map is gone, so
 * there is nothing to cancel. Kept as a no-op for the remaining call sites
 * (server close, leave/rejoin paths) until they are pruned — deleting the
 * call sites and the export together is one separate pure-motion commit.
 */
export function cancelBotMatch(_tierId: number, _gameType: GameType | undefined): void {
  void _tierId;
  void _gameType;
}

/** Reset recovery state — exposed for testing (delegates to bot-recovery) */
export function resetBotRecoveryState(): void {
  resetRecoveryState();
}

/**
 * Execute a bot match attempt: pre-checks, on-chain entry (B1), join queue, tryMatch, run createDuelSaga.
 * S4c (bot-consent-settlement-fix): the retryCounters map is DELETED. With
 * the scheduler retired, an incremented counter never unlocked — one
 * compensation permanently disarmed the bot per queue key while it kept
 * consuming human consents (the R2-1 livelock). executeBotMatch is
 * idempotent per (tierId, gameType) via the on-chain queueEntryOf
 * pre-flight (B1): a second attempt finds the live matching entry and
 * passes without a second transaction.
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
  // shared queue. Every re-entry here attempts tryMatch directly — a human
  // may be stuck waiting; the desync branch below is bounded by
  // MAX_DESYNC_RECOVERIES and re-entry otherwise rides the next queue:timeout.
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
        desyncRecoveryCounters,
        deps,
        scheduleBotMatch,
      );
      // All outcome paths (matched, desync_cleaned, desync_exhausted)
      // end this branch — re-entry is the next queue:timeout fire.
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

  // B1 (bot-consent-settlement-fix S1; R2 hardcore guard from enterprise
  // review #1752): the bot escrows for the SAME concrete (gameType, tier) the
  // saga will announce. An offerless/undefined gameType must never reach the
  // on-chain entry (viem cannot encode undefined for a uint8 — the old `as
  // GameType` cast made the type lie). Callers pass offer.gameType, which
  // offerBot resolves to a concrete game at offer time.
  if (gameType === undefined) {
    logger.error('bot:skip_undefined_game_type', {
      action: 'bot_skip_undefined_game_type',
      tierId,
    });
    return;
  }
  const resolvedGameType: GameType = gameType;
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
    // Senior-gate A1 fix (enterprise-review #1752): tryMatch may pop a
    // HUMAN-HUMAN pair (they out-prioritized us in FIFO order), leaving the
    // bot queued WITH its live on-chain escrow. A later join/tick pairing
    // (bot, human) would bypass the consent gate (#8) — that human never
    // accepted. Remove the bot from the Redis queue; the unused entry
    // expires via the vault's queue TTL (settled on the next re-enter).
    logger.warn('bot:no_match_after_join', { tierId, gameType });
    await deps.matchmaking.removePlayer(botAddress);
    return;
  }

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
  const sagaDeps = buildBotSagaDeps(deps, scheduleBotMatch);

  // Use match.gameType (concrete) for the saga — instant-mode pairs receive
  // their resolved random game from tryMatch (engram #1681).
  const eventKey = generateMatchEventKey(match.player1, match.player2, match.gameType, tierId);
  await createDuelSaga(match, match.gameType, tierId, sagaDeps, { eventKey });
}
