/**
 * Tells the waiting half of a pair that the intent exists and can be joined.
 *
 * The creator signs first (`createDuelIntent`), the opponent cannot join until
 * that transaction is mined, and the only proof it is mined is the
 * `DuelIntentCreated` event. This module is the bridge: the pairing told both
 * players "commit", and this hands the second one the id they were missing.
 *
 * It reads the proposal to find the opponent, so it can never be triggered by an
 * intent created outside a pairing: a player who opens an intent by hand from the
 * lobby has no proposal, and nobody is told anything.
 *
 * Idempotent on purpose. The processor can see the same log twice (a reorg that
 * re-adds it, a worker that restarts and replays), and a duplicate notice is
 * harmless but noisy, so the intent is claimed once with a short-lived marker.
 */

import type { GameType } from '@cryptoduels/shared/types/duel';
import type { ServerMessage } from '@cryptoduels/shared/types/message-server';
import type { Redis } from 'ioredis';
import { logger } from '../../logger.js';
import { readPendingMatch } from '../../matchmaking/pending-match.js';

/** One minute is plenty: the intent itself expires after 60s. */
const NOTIFIED_TTL_SECONDS = 60;

export function joinReadyMarkerKey(intentId: bigint): string {
  return `cryptoduels:mm:joinready:${intentId}`;
}

export interface JoinReadyDeps {
  readonly redis: Redis;
  readonly notifyPlayer: (address: `0x${string}`, message: ServerMessage) => boolean;
}

export interface IntentCreatedArgs {
  readonly intentId: bigint;
  readonly creator: `0x${string}`;
  readonly gameType: number;
  readonly tierId: number;
}

export interface JoinReadyResult {
  readonly notified: boolean;
  readonly reason?: 'NO_PROPOSAL' | 'ALREADY_NOTIFIED' | 'NOTIFY_FAILED';
}

export async function notifyJoinReady(
  deps: JoinReadyDeps,
  args: IntentCreatedArgs,
): Promise<JoinReadyResult> {
  try {
    const proposal = await readPendingMatch(deps.redis, args.creator);
    if (proposal === null) return { notified: false, reason: 'NO_PROPOSAL' };

    // SETNX claims the intent: if another worker already told this opponent, the
    // second one stays quiet instead of sending a duplicate.
    const claimed = await deps.redis.set(
      joinReadyMarkerKey(args.intentId),
      '1',
      'EX',
      NOTIFIED_TTL_SECONDS,
      'NX',
    );
    if (claimed === null) return { notified: false, reason: 'ALREADY_NOTIFIED' };

    const message: ServerMessage = {
      type: 'match:join_ready',
      payload: {
        intentId: String(args.intentId),
        opponent: args.creator,
        gameType: args.gameType as GameType,
        tier: args.tierId,
      },
    };

    const sent = deps.notifyPlayer(proposal.partner, message);
    if (!sent) {
      // The opponent is offline. The intent still exists and they can rejoin from
      // the lobby within its TTL, so this is a missed notice, not a lost duel.
      logger.warn('pairing:join_ready_undelivered', {
        intentId: String(args.intentId),
        opponent: proposal.partner,
      });
      return { notified: false, reason: 'NOTIFY_FAILED' };
    }
    return { notified: true };
  } catch (err) {
    // Never let this stall the event pipeline: duel resolution moves money and
    // must not wait for a courtesy notice.
    logger.error('pairing:join_ready_failed', { intentId: String(args.intentId), err });
    return { notified: false, reason: 'NOTIFY_FAILED' };
  }
}

/**
 * Event-shaped entry point, so the processor keeps a single call site and its
 * size budget. A reorg (`removed`) must not notify: the log no longer exists.
 */
export async function notifyJoinReadyFromEvent(
  redis: Redis | undefined,
  sessions: { notifyPlayer: (a: `0x${string}`, m: ServerMessage) => boolean },
  args: Record<string, unknown>,
  removed: boolean,
): Promise<void> {
  if (removed || redis === undefined) return;
  const intentId = args.intentId as bigint | undefined;
  if (intentId === undefined) return;
  await notifyJoinReady(
    { redis, notifyPlayer: (a, m) => sessions.notifyPlayer(a, m) },
    {
      intentId,
      creator: args.player as `0x${string}`,
      gameType: Number(args.gameType),
      tierId: Number(args.tier),
    },
  );
}
