/**
 * T2 — constitution #8 bot consent: in-memory offer state + the `queue:bot_offered`
 * server message (odd/tasks/bot-fallback-liveness.md S2).
 *
 * Property #8: a human is NEVER matched against a bot without explicitly
 * accepting the offer. The offer→decision→match separation:
 *   1. worker OFFERS  → `queue:bot_offered` (gameType, tier, expiresInMs)
 *   2. client DECIDES → `queue:bot_accepted` | `queue:leave`
 *   3. only then      → executeBotMatch pairs the waiting human
 *
 * Silence (no decision within the TTL) = declined. The offer is single-use:
 * the accept handler consumes it exactly once, so a replayed/replayed frame
 * cannot inject a second bot.
 *
 * State lives in this module's Map (per worker instance). The offer is
 * inherently per-instance: the human who received it holds the only WS
 * connection that may accept, and the timeout handler that offered runs on
 * the same instance that owns the queue-timeout timer.
 */

import type { GameType } from '@cryptoduels/shared/types/duel';
import type { ServerMessage } from '@cryptoduels/shared/types/message';
import { logger } from '../logger.js';
import { pickRandomInstantGame } from './instant-game-picker.js';

/** The bot offer lives this long; silence after that is a decline. */
export const BOT_OFFER_TTL_MS = 30_000;

export interface BotOfferRecord {
  readonly tier: number;
  readonly gameType: GameType | undefined;
}

/** Pending bot offers per player address, with absolute expiry timestamps. */
const pendingOffers = new Map<string, { offer: BotOfferRecord; expiresAt: number }>();

/**
 * Record a bot offer for the player and return the `queue:bot_offered` message
 * the handler must send. A stale offer for the same player is replaced.
 */
export function offerBot(
  address: string,
  tier: number,
  gameType: GameType | undefined,
): Extract<ServerMessage, { type: 'queue:bot_offered' }> {
  const key = address.toLowerCase();
  // R2 BLOCKER-1 fix (enterprise-review #1752): resolve the instant bucket's
  // random game NOW, at offer time. The wire contract says undefined means
  // "the player joined the instant bucket", but the client-facing offer for a
  // bot duel must name a CONCRETE game: the bot's on-chain queue entry (B1)
  // commits to exactly one (gameType, tierId) — enterQueue(uint8, uint8) —
  // and the pairing invariant requires entry.gameType === match.gameType.
  // Resolving inside tryMatch (after the bot already escrowed for a guessed
  // game) produced entry/announcement mismatches.
  const concreteGameType = gameType ?? pickRandomInstantGame();
  pendingOffers.set(key, {
    offer: { tier, gameType: concreteGameType },
    expiresAt: Date.now() + BOT_OFFER_TTL_MS,
  });
  logger.info('bot_consent:offered', { playerId: key, tierId: tier, gameType: concreteGameType });
  return {
    type: 'queue:bot_offered',
    payload: { tier, gameType: concreteGameType, expiresInMs: BOT_OFFER_TTL_MS },
  };
}

/**
 * Consume the player's live offer (single-use). Returns null when no offer is
 * pending or it expired — both mean "declined" and the bot must NOT pair.
 */
export function consumeBotOffer(address: string): BotOfferRecord | null {
  const key = address.toLowerCase();
  const entry = pendingOffers.get(key);
  if (!entry) return null;
  pendingOffers.delete(key);
  if (Date.now() > entry.expiresAt) {
    logger.info('bot_consent:declined', { playerId: key, reason: 'silence_timeout' });
    return null;
  }
  return entry.offer;
}

/** Test helper: drop all offers. */
export function resetBotOffers(): void {
  pendingOffers.clear();
}
