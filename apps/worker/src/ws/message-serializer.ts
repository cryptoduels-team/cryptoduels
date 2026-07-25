/**
 * Per-player WebSocket message serializer.
 *
 * Guarantees serial execution of messages from the same player while allowing
 * concurrent processing across different players. Prevents race conditions
 * where a player double-clicks "join duel" before the first message finishes.
 *
 * Pattern: Promise chain per player key. Each message chains onto the previous
 * one for that player. Different players have independent chains.
 */

import { logger } from '../logger.js';

export class MessageSerializer {
  private readonly queues = new Map<string, Promise<void>>();

  /**
   * Enqueue a handler for a player. Handlers from the same player execute
   * serially (second waits for first). Different players run concurrently.
   */
  enqueue(playerId: string, handler: () => Promise<void>): Promise<void> {
    const prev = this.queues.get(playerId) ?? Promise.resolve();
    const next = prev
      .then(
        () => handler(),
        () => handler(), // If previous failed, still run next
      )
      .catch((err) => {
        logger.error('serializer:handler_error', {
          playerId,
          error: err instanceof Error ? err.message : String(err),
        });
        throw err;
      });
    this.queues.set(playerId, next);
    return next;
  }

  /**
   * Called on player disconnect. Removes the player's queue entry to prevent
   * memory leaks and allow reconnection without stale promise chain blocking.
   */
  disconnect(playerId: string): void {
    this.queues.delete(playerId);
  }
}
