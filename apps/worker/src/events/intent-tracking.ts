/**
 * Intent-event tracking, kept out of the processor so the processor stays inside
 * its size budget and so this rule has exactly one home.
 *
 * The contract cannot answer "which intents are open": `readDuelIntent` takes an
 * id and `getOpenIntentCount` counts one player's intents, but neither
 * enumerates. The index in `matchmaking/intent-index.ts` is the only place that
 * can, and this module is the only thing that feeds it.
 */
import type { Redis } from 'ioredis';
import type { Log } from 'viem';
import { logger } from '../logger.js';
import { indexIntent, removeIntentById } from '../matchmaking/intent-index.js';

export const INTENT_EVENT_NAMES = [
  'DuelIntentCreated',
  'DuelIntentConsumed',
  'DuelIntentCancelled',
  'DuelIntentExpired',
] as const;

export type IntentEventName = (typeof INTENT_EVENT_NAMES)[number];

export function isIntentEvent(name: string): name is IntentEventName {
  return (INTENT_EVENT_NAMES as readonly string[]).includes(name);
}

/**
 * Applies one intent event to the index.
 *
 * A reorg arrives here as `removed === true`, and the inverse operation is the
 * correct response: the RPC is telling us that log no longer exists.
 *
 * Failures are logged and swallowed. An index that is behind is recoverable by
 * replay; an exception escaping here would stall the whole event pipeline,
 * including duel resolution, which moves money.
 */
export async function trackIntentEvent(
  redis: Redis | undefined,
  eventName: IntentEventName,
  args: Record<string, unknown>,
  log: Log,
): Promise<void> {
  if (redis === undefined) return;
  const intentId = args.intentId as bigint | undefined;
  if (intentId === undefined) return;

  try {
    if (log.removed !== true && eventName === 'DuelIntentCreated') {
      await indexIntent(redis, {
        intentId,
        player: args.player as `0x${string}`,
        amount: args.amount as bigint,
        gameType: Number(args.gameType),
        tierId: Number(args.tier),
        expiresAt: args.expiresAt as bigint,
      });
      return;
    }
    await removeIntentById(redis, intentId);
  } catch (err) {
    logger.warn('intent-index: update failed', { err, eventName, intentId: intentId.toString() });
  }
}
