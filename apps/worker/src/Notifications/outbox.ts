import type {
  DuelCancelledEvent,
  DuelCreatedEvent,
  DuelResolvedEvent,
} from '@cryptoduels/shared/src/types/events.js';
import type { Redis } from 'ioredis';

const OUTBOX_STREAM = 'ws:outbox';
const PROCESSED_PREFIX = 'ws:processed:';
const PROCESSED_TTL_SECONDS = 86_400; // 24h

export interface OutboxEntry {
  readonly dedupKey: string;
  readonly eventType: string;
  readonly duelId: string;
  [key: string]: string;
}

type DuelEvent = DuelResolvedEvent | DuelCreatedEvent | DuelCancelledEvent;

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

  const claimed = await redis.set(
    `${PROCESSED_PREFIX}${dedupKey}`,
    '1',
    'EX',
    PROCESSED_TTL_SECONDS,
    'NX',
  );

  if (!claimed) {
    return { enqueued: false, dedupKey };
  }

  const fields = buildFields(event);
  // ioredis runtime accepts Record<string,string> but TS types only allow RedisValue
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  await (redis as any).xadd(OUTBOX_STREAM, '*', fields);

  return { enqueued: true, dedupKey };
}
