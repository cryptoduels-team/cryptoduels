/**
 * Pong physics — invariants verified across a generated input space.
 *
 * The unit tests in `physics.test.ts` lock specific scenarios; this suite
 * exists to catch regressions in the contract that protects the
 * server-authoritative + client-prediction model:
 *
 *   INV-Determinism — same seed, same input sequence → byte-equal ball state.
 *     If this breaks, client reconciliation diverges from the server.
 *
 *   INV-PaddleSpeedClamp — `interpolatePaddle` never moves more than
 *     `MAX_PADDLE_SPEED * dt + ε` per call, regardless of the target.
 *     If this breaks, teleport cheats land at full effect.
 *
 *   INV-PaddleBounds — `interpolatePaddle` result is always inside the
 *     legal paddle range. If this breaks, the ball can score on impossible
 *     positions.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  clampPaddleY,
  FIELD_HEIGHT,
  interpolatePaddle,
  MAX_PADDLE_SPEED,
  PADDLE_HEIGHT,
  resetBall,
  updateBall,
} from './physics.js';
import { mulberry32 } from './rng.js';

const FIELD_MIN_Y = PADDLE_HEIGHT / 2;
const FIELD_MAX_Y = FIELD_HEIGHT - PADDLE_HEIGHT / 2;

describe('INV-Determinism — same seed reproduces ball trajectory', () => {
  it('two independent simulators with the same seed produce equal ball state after N updates', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 0x7fffffff }),
        fc.integer({ min: 10, max: 200 }),
        (seed, steps) => {
          const rngA = mulberry32(seed);
          const rngB = mulberry32(seed);
          let ballA = resetBall('right', rngA);
          let ballB = resetBall('right', rngB);
          for (let i = 0; i < steps; i++) {
            ballA = updateBall(ballA, 16);
            ballB = updateBall(ballB, 16);
          }
          return (
            ballA.x === ballB.x &&
            ballA.y === ballB.y &&
            ballA.vx === ballB.vx &&
            ballA.vy === ballB.vy &&
            ballA.speed === ballB.speed
          );
        },
      ),
      { numRuns: 200 },
    );
  });
});

describe('INV-PaddleSpeedClamp — single call never exceeds MAX_PADDLE_SPEED · dt', () => {
  it('|result - current| <= MAX_PADDLE_SPEED · dt + ε for any target and current', () => {
    fc.assert(
      fc.property(
        fc.double({ min: FIELD_MIN_Y, max: FIELD_MAX_Y, noNaN: true }),
        fc.double({ min: -10_000, max: 10_000, noNaN: true }), // adversarial targets
        fc.integer({ min: 1, max: 100 }), // dt 1-100 ms
        (current, target, dtMs) => {
          const result = interpolatePaddle(current, target, dtMs);
          const maxStep = MAX_PADDLE_SPEED * (dtMs / 1000);
          // 1.0 anti-jitter tolerance + 1e-9 float epsilon; the function may
          // snap to target when |diff| < 1, but never exceed clampedMax.
          return Math.abs(result - current) <= maxStep + 1.000001;
        },
      ),
      { numRuns: 500 },
    );
  });
});

describe('INV-PaddleBounds — result is always inside legal paddle range', () => {
  it('clampPaddleY(result) === result for any input', () => {
    fc.assert(
      fc.property(
        fc.double({ min: -1000, max: FIELD_HEIGHT + 1000, noNaN: true }),
        fc.double({ min: -1000, max: FIELD_HEIGHT + 1000, noNaN: true }),
        fc.integer({ min: 1, max: 100 }),
        (current, target, dtMs) => {
          const result = interpolatePaddle(current, target, dtMs);
          return clampPaddleY(result) === result;
        },
      ),
      { numRuns: 500 },
    );
  });
});
