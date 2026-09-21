/**
 * Anti-cheat validator for Pong paddle inputs (design §7).
 *
 * The validator is **strictly non-punitive** — it decides only `accept` or
 * `drop`; socket closure is never an outcome of this validator. Flood control
 * is owned by the WS rate limiter (dedicated bucket for `pong:paddle_input`);
 * fund safety is owned by disconnect-forfeit.
 *
 * Two violation classes carry rolling-window counters per player:
 *   - **Duplicate sequenceNumber** — counted and logged; drops persistently
 *     (never closes). Duplicates after page reloads are legitimate; closing
 *     would punish them (industry standard: drop anomalies, never disconnect).
 *     Backwards sequences are NOT counted (likely network reorder).
 *   - **Speed-clamp event** — counted and logged for ops visibility, never
 *     escalates. Server-side clamping already caps physical paddle speed
 *     (a far target grants zero advantage).
 *
 * Counters are kept inside the validator instance (one per `PongGameManager`),
 * keyed by `{duelId, playerSlot}`. They are pruned lazily — events older
 * than the relevant window are dropped on each evaluation.
 *
 * Randomness is NEVER used here — the validator is fully deterministic given
 * the input stream + clock, which is essential because replay verification
 * in `resolver.ts` exercises the same code path.
 */

import { SEQUENCE_GAP_TOLERANCE } from '@cryptoduels/shared/src/games/pong/constants.js';
import { MAX_PADDLE_SPEED } from '@cryptoduels/shared/src/games/pong/physics.js';
import type { PongInput } from '@cryptoduels/shared/src/games/pong/types.js';
import { logger } from '../../logger.js';
import type { AuthenticatedWebSocket } from '../../ws/types.js';
import type { PongGameState } from './types.js';

/** Sliding-window thresholds (design §7). */
const DUPLICATE_WINDOW_MS = 5_000;
const SPEED_CLAMP_WINDOW_MS = 10_000;

/** Step interval at the simulation tick — used to compute the speed-clamp ceiling. */
const FIXED_DT_MS = 1000 / 60;

/**
 * Per-player rolling-window event log. Numbers are timestamps in ms
 * (`Date.now()`). Sliding eviction happens at read time, so a long-idle
 * player does not retain stale events.
 */
interface PlayerCounters {
  duplicates: number[];
  speedClamps: number[];
}

export type ValidatorResult =
  | { kind: 'accept'; clampedY: number; sequenceNumber: number }
  | { kind: 'drop'; reason: 'backwards' | 'duplicate' };

export interface AntiCheat {
  /**
   * Inspect `input` against the player's accumulated history. The validator
   * does NOT mutate `game` — it only reads `lastProcessedSeq` and the
   * current paddle Y. The caller (manager) applies side effects.
   */
  validateInput(
    game: PongGameState,
    input: PongInput,
    _ws: AuthenticatedWebSocket,
  ): ValidatorResult;

  /** Drop the per-game state when a game ends — prevents Map growth over time. */
  forgetGame(duelId: bigint): void;
}

/**
 * Build a new anti-cheat instance. The factory is preferred over a singleton
 * so tests can spin up an isolated validator and the manager can be re-created
 * during graceful shutdown without leaking counters from the previous run.
 */
export function createAntiCheat(): AntiCheat {
  const counters = new Map<string, PlayerCounters>();

  function key(duelId: bigint, slot: 1 | 2): string {
    return `${duelId.toString()}:${slot}`;
  }

  function get(duelId: bigint, slot: 1 | 2): PlayerCounters {
    const k = key(duelId, slot);
    let c = counters.get(k);
    if (!c) {
      c = { duplicates: [], speedClamps: [] };
      counters.set(k, c);
    }
    return c;
  }

  /** Drop events older than `windowMs` from `events` in place; return current length. */
  function evict(events: number[], windowMs: number, now: number): number {
    const threshold = now - windowMs;
    while (events.length > 0 && (events[0] ?? Number.POSITIVE_INFINITY) <= threshold) {
      events.shift();
    }
    return events.length;
  }

  return {
    validateInput(game, input, _ws) {
      const slot = input.playerSlot;
      const currentY = slot === 1 ? game.p1Y : game.p2Y;
      const lastSeq = slot === 1 ? game.lastProcessedSeq.p1 : game.lastProcessedSeq.p2;
      const now = Date.now();
      const playerCounters = get(game.duelId, slot);

      // --- Sequence validation -----------------------------------------
      if (input.sequenceNumber < lastSeq) {
        // Backwards — likely network reorder, drop without counter.
        logger.warn('pong:anticheat:backwards_seq', {
          duelId: game.duelId,
          playerSlot: slot,
          requested: input.sequenceNumber,
          lastProcessed: lastSeq,
        });
        return { kind: 'drop', reason: 'backwards' };
      }

      if (input.sequenceNumber === lastSeq && lastSeq !== 0) {
        // Duplicate of last accepted — replay-attempt signal. lastSeq=0 is
        // the natural initial state; duplicate at 0 is legitimate (client
        // resent the very first input). Only count duplicates after lastSeq
        // has actually advanced.
        playerCounters.duplicates.push(now);
        const count = evict(playerCounters.duplicates, DUPLICATE_WINDOW_MS, now);
        logger.warn('pong:anticheat:duplicate_seq', {
          duelId: game.duelId,
          playerSlot: slot,
          sequenceNumber: input.sequenceNumber,
          violationCount: count,
        });
        return { kind: 'drop', reason: 'duplicate' };
      }

      // Forward gap policy.
      const gap = input.sequenceNumber - lastSeq;
      if (gap > SEQUENCE_GAP_TOLERANCE) {
        logger.warn('pong:anticheat:large_gap', {
          duelId: game.duelId,
          playerSlot: slot,
          gap,
          lastProcessed: lastSeq,
          requested: input.sequenceNumber,
        });
        // Still accepted — Source-engine pattern (design §8, Open Question 3).
      }

      // --- Speed-clamp validation --------------------------------------
      const targetY = input.paddleY;
      const maxStep = MAX_PADDLE_SPEED * (FIXED_DT_MS / 1000);
      const requestedDelta = targetY - currentY;
      const requestedMagnitude = Math.abs(requestedDelta);
      let clampedY = targetY;
      let clamped = false;

      // Tolerance 1.0 — design §7. The interpolation in `physics.ts` already
      // applies a 1-unit anti-jitter window; reproducing it here keeps the
      // anti-cheat ceiling consistent with what the simulator will actually
      // execute, so the logged `clampedY` matches the eventual paddle position.
      if (requestedMagnitude > maxStep + 1.0) {
        clampedY = currentY + Math.sign(requestedDelta) * maxStep;
        clamped = true;
      }

      if (clamped) {
        playerCounters.speedClamps.push(now);
        const count = evict(playerCounters.speedClamps, SPEED_CLAMP_WINDOW_MS, now);
        logger.warn('pong:anticheat:speed_clamp', {
          duelId: game.duelId,
          playerSlot: slot,
          requestedDelta,
          clampedDelta: clampedY - currentY,
          violationCount: count,
        });
      }

      return { kind: 'accept', clampedY, sequenceNumber: input.sequenceNumber };
    },

    forgetGame(duelId) {
      counters.delete(key(duelId, 1));
      counters.delete(key(duelId, 2));
    },
  };
}
