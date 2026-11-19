import type {
  DuelCancelledEvent,
  DuelCreatedEvent,
  DuelResolvedEvent,
} from '@cryptoduels/shared/types/events';
import type { Redis } from 'ioredis';
import { logger } from '../logger.js';

const OUTBOX_STREAM = 'ws:outbox';
const PROCESSED_PREFIX = 'ws:processed:';
const PROCESSED_TTL_SECONDS = 86_400; // 24h

/**
 * Approximate cap on ws:outbox entries. The stream has no consumer yet, so
 * without a trim it grows until maxmemory fills — with noeviction the first
 * failed write becomes a matchmaking ZADD or a dedup claim, not the outbox.
 * 1000 entries (~10 string fields each) is negligible memory and far more than
 * a single broadcast-failure window can accumulate. Follow-up: drain via a
 * consumer group and declare the family in REDIS-KEYSPACE.md §3 (it is
 * currently an undeclared family).
 */
const OUTBOX_MAXLEN = 1000;

export interface OutboxEntry {
  readonly dedupKey: string;
  readonly eventType: string;
  readonly duelId: string;
  [key: string]: string;
}

type DuelEvent = DuelResolvedEvent | DuelCreatedEvent | DuelCancelledEvent;

/**
 * ioredis' runtime `xadd` also accepts a trailing field map as its last
 * argument, but the published types only model the positional
 * `RedisValue[]` form. This describes the call shape used below — XADD with
 * an approximate `MAXLEN` trim followed by the field map — so it can be
 * typed without `any`.
 */
type XaddWithTrimAndFieldMap = (
  stream: string,
  maxLen: 'MAXLEN',
  approximate: '~',
  threshold: string,
  id: string,
  fields: Record<string, string>,
) => Promise<unknown>;

export type ChainEvent = DuelEvent & {
  readonly transactionHash: `0x${string}`;
  readonly logIndex: number;
  [key: string]: unknown;
};

function buildDedupKey(event: ChainEvent): string {
  return `${event.transactionHash}:${event.logIndex}`;
}

function buildFields(event: ChainEvent): Record<string, string> {
  const fields: Record<string, string> = {
    dedupKey: buildDedupKey(event),
    eventType: event.eventType,
    duelId: event.duelId,
  };

  if (event.eventType === 'DuelResolved') {
    fields.winner = event.winner;
    fields.prize = event.prize;
    fields.loser = event.loser;
    fields.seed = event.seed;
    fields.gameType = String(event.gameType);
  } else if (event.eventType === 'DuelCreated') {
    fields.player1 = event.player1;
    fields.player2 = event.player2;
    fields.gameType = String(event.gameType);
    fields.tierId = String(event.tierId);
    fields.entryAmount = event.entryAmount;
  } else if (event.eventType === 'DuelCancelled') {
    fields.player = event.player;
  }

  return fields;
}

export async function enqueueNotification(
  redis: Redis,
  event: ChainEvent,
): Promise<{ enqueued: boolean; dedupKey: string }> {
  const dedupKey = buildDedupKey(event);

  const claimKey = `${PROCESSED_PREFIX}${dedupKey}`;

  const claimed = await redis.set(claimKey, '1', 'EX', PROCESSED_TTL_SECONDS, 'NX');

  if (!claimed) {
    return { enqueued: false, dedupKey };
  }

  const fields = buildFields(event);
  // Bound so `this` stays on the client, then narrowed to the trim + field-map overload.
  const xadd = redis.xadd.bind(redis) as unknown as XaddWithTrimAndFieldMap;

  try {
    await xadd(OUTBOX_STREAM, 'MAXLEN', '~', String(OUTBOX_MAXLEN), '*', fields);
  } catch (error) {
    // The claim is taken BEFORE the XADD. If the XADD fails (OOM is the
    // documented failure mode) or the process dies right after the SET, the
    // surviving claim would make every redelivery hit `!claimed` and drop the
    // notification silently — so a failed XADD must release the claim.
    try {
      await redis.del(claimKey);
    } catch {
      // Release is best-effort and the XADD failure is the one that surfaces —
      // but a failed release opens a 24 h suppression window, so it must not
      // be silent.
      logger.warn('outbox:claim_release_failed', { dedupKey });
    }
    logger.error('outbox:xadd_failed', { dedupKey, stream: OUTBOX_STREAM, error: String(error) });
    throw error;
  }

  return { enqueued: true, dedupKey };
}
