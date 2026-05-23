/**
 * Anti-cheat validator for Pong paddle inputs (design §7).
 *
 * The validator decides one of three outcomes per `pong:paddle_input`:
 *
 *   - `accept`  — the input passes; the manager queues it (with `clampedY`).
 *   - `drop`    — the input is silently ignored; queue untouched. Logged so
 *                 ops can see the rate but no client-visible reaction.
 *   - `close`   — persistent violation pattern; the socket is closed with
 *                 code 4004 (`anticheat_violation`).
 *
 * Two violation classes carry rolling-window counters per player:
 *   - **Duplicate sequenceNumber** — 3 within 5 s ⇒ close.
 *     Backwards sequences are NOT counted (likely network reorder).
 *   - **Speed-clamp event** — 5 within 10 s ⇒ close.
 *     The clamp itself is applied silently; persistence is what escalates.
 *
 * Counters are kept inside the validator instance (one per `PongGameManager`),
 * keyed by `{duelId, playerSlot}`. They are pruned lazily — events older
 * than the relevant window are dropped on each evaluation.
 *
 * Randomness is NEVER used here — the validator is fully deterministic given
 * the input stream + clock, which is essential because replay verification
 * in `resolver.ts` exercises the same code path.
 */

import { MAX_PADDLE_SPEED } from '@cryptoduels/shared/src/games/pong/physics.js';
import { SEQUENCE_GAP_TOLERANCE } from '@cryptoduels/shared/src/games/pong/constants.js';
import type { PongInput } from '@cryptoduels/shared/src/games/pong/types.js';
import { logger } from '../../logger.js';
import type { AuthenticatedWebSocket } from '../../ws/types.js';
import type { PongGameState } from './types.js';

/** Sliding-window thresholds (design §7). */
const DUPLICATE_THRESHOLD = 3;
const DUPLICATE_WINDOW_MS = 5_000;
const SPEED_CLAMP_THRESHOLD = 5;
const SPEED_CLAMP_WINDOW_MS = 10_000;

/** WebSocket close code for confirmed anti-cheat violations (application range RFC 6455). */
const CLOSE_CODE_ANTICHEAT = 4004;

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
  | { kind: 'drop'; reason: 'backwards' | 'duplicate' }
  | { kind: 'close'; reason: 'duplicates' | 'speed_clamps' };

export interface AntiCheat {
  /**
   * Inspect `input` against the player's accumulated history. The validator
   * does NOT mutate `game` — it only reads `lastProcessedSeq` and the
   * current paddle Y. The caller (manager) applies side effects.
   */
  validateInput(
    game: PongGameState,
    input: PongInput,
    ws: AuthenticatedWebSocket,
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
    validateInput(game, input, ws) {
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
        if (count >= DUPLICATE_THRESHOLD) {
          logger.error('pong:anticheat:close', {
            duelId: game.duelId,
            playerSlot: slot,
            reason: 'duplicates',
            violationCount: count,
          });
          ws.close(CLOSE_CODE_ANTICHEAT, 'anticheat_violation');
          return { kind: 'close', reason: 'duplicates' };
        }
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
        if (count >= SPEED_CLAMP_THRESHOLD) {
          logger.error('pong:anticheat:close', {
            duelId: game.duelId,
            playerSlot: slot,
            reason: 'speed_clamps',
            violationCount: count,
          });
          ws.close(CLOSE_CODE_ANTICHEAT, 'anticheat_violation');
          return { kind: 'close', reason: 'speed_clamps' };
        }
      }

      return { kind: 'accept', clampedY, sequenceNumber: input.sequenceNumber };
    },

    forgetGame(duelId) {
      counters.delete(key(duelId, 1));
      counters.delete(key(duelId, 2));
    },
  };
}
