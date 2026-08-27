/**
 * Redis key naming + TTL constants for the matchmaking queue.
 *
 * Split from `redis-queue.ts` (engram tech-debt/worker/redis-queue-file-size):
 * key shape and TTL choices change rarely, but everything that touches Redis
 * needs to share the exact same key format — keeping the prefixes and the
 * key builders in one place prevents drift across the orchestrator, the
 * Lua scripts, and the test helpers.
 */

import type { GameType } from '@cryptoduels/shared/src/types/duel.js';
import { queueGameSuffix } from './instant-game-picker.js';

/** Redis key prefix shared by all matchmaking keys — follows cryptoduels:{scope}:{id} convention. */
export const PREFIX = 'cryptoduels:mm';

/** Queue key — `undefined` gameType maps to the shared "instant" bucket (engram #1681). */
export const QUEUE_KEY = (tierId: number, gameType: GameType | undefined): string =>
  `${PREFIX}:queue:${tierId}:${queueGameSuffix(gameType)}`;

export const PLAYER_KEY_PREFIX = `${PREFIX}:player:`;
export const PLAYER_KEY = (address: string): string => `${PLAYER_KEY_PREFIX}${address}`;

export const DUEL_KEY_PREFIX = `${PREFIX}:duel:`;
export const DUEL_KEY = (address: string): string => `${DUEL_KEY_PREFIX}${address}`;

export const GRACE_KEY = (address: string): string => `${PREFIX}:grace:${address}`;

export const INDUEL_KEY = `${PREFIX}:induel`;

/**
 * Idempotency set key — prevents duplicate join for the same (gameType, tierUsdc, address)
 * within the TTL window. Format: `cryptoduels:mm:idempotency:{gameType}:{tierUsdc}`.
 */
export const IDEMPOTENCY_KEY = (gameType: GameType | undefined, tierUsdc: number): string =>
  `${PREFIX}:idempotency:${queueGameSuffix(gameType)}:${tierUsdc}`;

/**
 * Idempotency entry key — stable per address so SISMEMBER detects duplicates.
 * The idempotencyKey already scopes by (gameType, tierId), so the entryKey
 * only needs the address. The key's TTL (600 s) controls the window.
 */
export const IDEMPOTENCY_ENTRY_KEY = (address: string): string => address;

/** TTL for idempotency keys (seconds) — 10 min covers WS retry windows. */
export const IDEMPOTENCY_TTL_SECONDS = 600;

/**
 * Crash-recovery TTL safety net for orphaned mm:player keys.
 *
 * The in-memory queue-timeout setTimeout is the primary cleanup mechanism
 * (60s default per tier, configurable). If the worker crashes between
 * addPlayer and tryMatch/removePlayer, that setTimeout is lost — the
 * mm:player:{addr} key persists in Redis indefinitely and the player
 * sees ALREADY_IN_QUEUE forever on reconnect.
 *
 * 600s (10 min) is generous: 10x the default queue-timeout, so a normal
 * match cycle never trips the TTL. Only crash-orphaned entries do.
 *
 * NOTE: TTL is set ONLY on mm:player:{addr} (Hash, individual). The
 * mm:queue:{tier}:{game} sorted set has no TTL by design — adding one
 * would risk cascading removal of OTHER active players in the same
 * queue when their TTLs differ. Stale queue entries pointing at expired
 * mm:player keys are tolerable: tryMatch will pop them, attempt to
 * notify players who have no live WebSocket, and the saga compensation
 * (bot-saga C1.5 path) re-queues survivors cleanly.
 */
export const PLAYER_KEY_TTL_SECONDS = 600;

/** How long a disconnected player holds their queue position (seconds) */
export const GRACE_PERIOD_SECONDS = 15;
