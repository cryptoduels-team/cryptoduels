/**
 * Open-intent index.
 *
 * The matchmaker needs to answer "is there an open duel intent for this game and
 * tier that I could join?" and the contract cannot answer it: `readDuelIntent`
 * takes an id and `getOpenIntentCount` counts one player's intents, but neither
 * enumerates. This module keeps the enumeration off-chain, fed by the vault's
 * intent events, and nothing else in the worker is allowed to infer it.
 *
 * Shape, per `(gameType, tier)`:
 *
 *   ZSET mm:intents:{gameType}:{tier}   score = expiresAt (unix s), member = intentId
 *   HASH mm:intent:{intentId}           player, amount, expiresAt, gameType, tier
 *
 * The score is the expiry, so pruning is a single `ZREMRANGEBYSCORE -inf now`
 * and "find an open intent" is a bounded range read, never a scan. Every entry
 * also carries a TTL one minute past its expiry, so a worker that dies mid-flight
 * leaves nothing behind: Redis evicts what the code would have pruned.
 */
import type { Redis } from 'ioredis';
import { PREFIX } from './redis-queue-keys.js';

/** Extra time an index entry lives beyond its own expiry, in seconds. */
const TTL_SLACK_SECONDS = 60;

/** Bounded page size for lookups: the matchmaker only needs the oldest candidates. */
const LOOKUP_LIMIT = 32;

export interface IndexedIntent {
  readonly intentId: bigint;
  readonly player: `0x${string}`;
  readonly amount: bigint;
  readonly gameType: number;
  readonly tierId: number;
  readonly expiresAt: bigint;
}

export interface IntentIndexKeys {
  readonly sortedSet: string;
  readonly detail: string;
}

export function intentIndexKeys(gameType: number, tierId: number): IntentIndexKeys {
  const base = `${PREFIX}:intents:${gameType}:${tierId}`;
  return { sortedSet: base, detail: `${PREFIX}:intent:` };
}

export function intentDetailKey(intentId: bigint): string {
  return `${PREFIX}:intent:${intentId.toString()}`;
}

/** Current unix seconds. Injected in tests so expiry is deterministic. */
export type Clock = () => bigint;

const defaultClock: Clock = () => BigInt(Math.floor(Date.now() / 1000));

/**
 * Adds or refreshes one intent. Idempotent: replaying the same event after a
 * reconnect writes the same values, so dedup at the log level and at the index
 * level agree.
 */
export async function indexIntent(
  redis: Redis,
  intent: IndexedIntent,
  clock: Clock = defaultClock,
): Promise<void> {
  // An intent that is already past its expiry is not open: indexing it would add
  // a row the lookup has to filter out and a TTL with nothing to protect.
  if (intent.expiresAt <= clock()) return;

  const keys = intentIndexKeys(intent.gameType, intent.tierId);
  const member = intent.intentId.toString();
  const ttl = Number(intent.expiresAt - clock()) + TTL_SLACK_SECONDS;

  const pipeline = redis.pipeline();
  pipeline.zadd(keys.sortedSet, Number(intent.expiresAt), member);
  pipeline.hset(intentDetailKey(intent.intentId), {
    intentId: member,
    player: intent.player.toLowerCase(),
    amount: intent.amount.toString(),
    gameType: String(intent.gameType),
    tierId: String(intent.tierId),
    expiresAt: intent.expiresAt.toString(),
  });
  // Never leave an entry without an expiry: the index is a cache of chain state,
  // and a cache that outlives its source is a lie the matchmaker would act on.
  if (ttl > 0) {
    pipeline.expire(keys.sortedSet, ttl);
    pipeline.expire(intentDetailKey(intent.intentId), ttl);
  }
  await pipeline.exec();
}

/**
 * Removes one intent from the index. Called for consumed, cancelled and expired
 * intent events, and for a reorg that un-creates an intent (`removed` logs).
 */
export async function removeIntent(
  redis: Redis,
  intent: { intentId: bigint; gameType: number; tierId: number },
): Promise<void> {
  const keys = intentIndexKeys(intent.gameType, intent.tierId);
  const member = intent.intentId.toString();
  const pipeline = redis.pipeline();
  pipeline.zrem(keys.sortedSet, member);
  pipeline.del(intentDetailKey(intent.intentId));
  await pipeline.exec();
}

/**
 * Removes an intent when only its id is known, which is the case for the
 * consumption, cancellation and expiry events: none of them carry game or tier.
 * The detail hash is the only place that knows which sorted set holds the member,
 * so it is read first; a missing hash means the intent was never indexed (worker
 * restarted, or the create event predates the index) and there is nothing to do.
 */
export async function removeIntentById(redis: Redis, intentId: bigint): Promise<void> {
  const detail = await redis.hgetall(intentDetailKey(intentId));
  const gameType = detail.gameType;
  const tierId = detail.tierId;
  if (gameType === undefined || tierId === undefined) {
    await redis.del(intentDetailKey(intentId));
    return;
  }
  await removeIntent(redis, { intentId, gameType: Number(gameType), tierId: Number(tierId) });
}

/**
 * Returns the oldest open intents for a `(gameType, tier)`, skipping any that
 * belong to `excludePlayer` (a player cannot join their own intent) and any whose
 * expiry has already passed but that the pruner has not reached yet.
 */
export async function findOpenIntents(
  redis: Redis,
  query: {
    gameType: number;
    tierId: number;
    excludePlayer?: `0x${string}`;
    clock?: Clock;
  },
): Promise<IndexedIntent[]> {
  const clock = query.clock ?? defaultClock;
  const keys = intentIndexKeys(query.gameType, query.tierId);
  const now = Number(clock());

  const candidates = await redis.zrange(
    keys.sortedSet,
    now + 1,
    '+inf',
    'BYSCORE',
    'LIMIT',
    0,
    LOOKUP_LIMIT,
  );
  if (candidates.length === 0) return [];

  const pipeline = redis.pipeline();
  for (const intentId of candidates) pipeline.hgetall(intentDetailKey(BigInt(intentId)));
  const details = await pipeline.exec();

  const excluded = query.excludePlayer?.toLowerCase();
  const intents: IndexedIntent[] = [];
  for (const entry of details ?? []) {
    const [, value] = entry;
    const hash = value as Record<string, string> | null;
    if (!hash || hash.intentId === undefined) continue;
    if (excluded !== undefined && hash.player === excluded) continue;
    intents.push({
      intentId: BigInt(hash.intentId),
      player: hash.player as `0x${string}`,
      amount: BigInt(hash.amount),
      gameType: Number(hash.gameType),
      tierId: Number(hash.tierId),
      expiresAt: BigInt(hash.expiresAt),
    });
  }
  return intents;
}

/**
 * Drops every entry whose expiry has passed. Cheap enough to run on a timer: one
 * range delete per `(gameType, tier)` pair, no reads.
 */
export async function pruneExpiredIntents(
  redis: Redis,
  queues: ReadonlyArray<{ gameType: number; tierId: number }>,
  clock: Clock = defaultClock,
): Promise<number> {
  const now = Number(clock());
  let pruned = 0;
  for (const queue of queues) {
    const keys = intentIndexKeys(queue.gameType, queue.tierId);
    pruned += await redis.zremrangebyscore(keys.sortedSet, '-inf', now);
  }
  return pruned;
}
