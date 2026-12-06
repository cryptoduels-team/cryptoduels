/**
 * Sweep notifier seam — H2 (enterprise-review #1752), split out of
 * redis-queue.ts to keep both under the 400-line cap (F3-G7).
 *
 * The pre-match sweep (expireStaleQueueEntries) must deliver `queue:timeout`
 * to players it evicts (ZREM+DEL): without it the eviction is silent — the
 * player's own max-wait timer later reads getPlayerQueueInfo → null and
 * no-ops, so a tier-1 player (30s sweep < 60s max-wait) sat on a dead
 * searching UI with no exit.
 *
 * Wire two ways: at construction (RedisMatchmakingQueueConfig.notifyPlayer)
 * or post-construction via setSweepNotifier — bootstrap attaches sessions
 * there, because sessions are created after the runtime.
 *
 * bot-dev-autoplay S2: no bot offer on the sweep — the sweep is a plain
 * eviction (queue:timeout). The bot schedules itself on join (5s) and pairs
 * like a regular player before the sweep ever fires for a non-stale entry.
 */

import type { ServerMessage } from '@cryptoduels/shared/types/message';
import type { IMatchmakingQueue } from '../infra/interfaces.js';

export type SweepNotifier = (address: string, message: ServerMessage) => void;

/** Backs the notifier field on the queue via config or late wiring. */
export class SweepNotifierHolder {
  private notifier: SweepNotifier | null = null;

  constructor(notifier?: SweepNotifier) {
    this.notifier = notifier ?? null;
  }

  /** Late wiring seam — bootstrap calls it after sessions exist. */
  setSweepNotifier(notifier: SweepNotifier): void {
    this.notifier = notifier;
  }

  /** Undefined when no notifier was wired (sweep stays silent, safe). */
  get(): SweepNotifier | undefined {
    return this.notifier ?? undefined;
  }
}

/**
 * Bootstrap wiring: attach the sweep notifier to the Redis queue (if the
 * runtime built one) so evicted players receive queue:timeout. Best-effort:
 * an in-memory queue has no async sweep, so it is skipped.
 *
 * Type contract: the Union keeps the compiler honest (GGA R2) — an in-memory
 * queue simply has neither method and the runtime casts stay narrow.
 */
export function wireSweepNotifier(
  matchmaking: SweepWireable | IMatchmakingQueue | null,
  sessions: { notifyPlayer(address: string, message: ServerMessage): void },
): void {
  if (matchmaking === null) return;
  const wireable = matchmaking as Partial<SweepWireable>;
  if (typeof wireable.setSweepNotifier !== 'function') return;
  (matchmaking as SweepWireable).setSweepNotifier((address, message) => {
    sessions.notifyPlayer(address as `0x${string}`, message);
  });
}

/** The late-wiring surface both queue implementations expose (bootstrap casts). */
interface SweepWireable {
  setSweepNotifier(notifyPlayer: SweepNotifier): void;
}
