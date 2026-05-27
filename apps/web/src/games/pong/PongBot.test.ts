/**
 * PongBot tests — getBotTargetY: tracks ball with limited speed and
 * crypto-random imprecision (-60 to +60px offset).
 *
 * Mirrors MockPongBot.test.ts coverage (MPB.1–MPB.5) to prove regression parity.
 * PongBot.ts has no assertMockMode() so it is safe to import in any context.
 *
 * Boundaries: paddle Y clamped to [PADDLE_HEIGHT/2, FIELD_HEIGHT - PADDLE_HEIGHT/2].
 * Speed: limited to 80% of MAX_PADDLE_SPEED (600) — so max delta per second is 480.
 */

import { afterEach, describe, expect, it, vi } from 'vitest';

const { signedFloatSpy } = vi.hoisted(() => ({
  signedFloatSpy: vi.fn(),
}));

vi.mock('@/shared/lib/random', () => ({
  cryptoRandomSignedFloat: signedFloatSpy,
}));

// eslint-disable-next-line import/order
import { getBotTargetY } from '@/games/pong/PongBot';

afterEach(() => {
  signedFloatSpy.mockReset();
});

describe('getBotTargetY', () => {
  it('PB.1 — zero offset + 1s dt: moves straight towards ball, clamped to MAX 480 game units', () => {
    signedFloatSpy.mockReturnValue(0); // no imprecision
    // Ball far ahead → bot tries to track but limited by maxDelta
    const result = getBotTargetY(/* ballY */ 400, /* currentY */ 250, /* dtMs */ 1000);
    // maxDelta = 600 * 0.8 * 1.0 = 480. target=400, current=250, delta=150 < 480 → no clamp
    expect(result).toBe(400);
  });

  it('PB.2 — delta > maxDelta: clamps to maxDelta in direction sign', () => {
    signedFloatSpy.mockReturnValue(0);
    // ballY=900 (out of field but logic ignores that), current=100, dt=100ms
    // maxDelta = 600 * 0.8 * 0.1 = 48
    // delta = 900 - 100 = 800 > 48 → clamped to +48
    // result = clampPaddleY(100 + 48) = 148 (within bounds)
    const result = getBotTargetY(900, 100, 100);
    expect(result).toBeCloseTo(148, 0);
  });

  it('PB.3 — imprecision offset shifts target by signed * 60 (BOT_IMPRECISION_PX * 2)', () => {
    signedFloatSpy.mockReturnValue(0.5); // offset = 0.5 * 30 * 2 = +30
    // target = 250 + 30 = 280, dt=1000 → maxDelta=480, delta=30 → no clamp
    const result = getBotTargetY(250, 250, 1000);
    expect(result).toBe(280);
  });

  it('PB.4 — clamps to upper field bound: returns FIELD_HEIGHT - half paddle', () => {
    signedFloatSpy.mockReturnValue(0);
    // Try to push beyond bottom: ballY=2000 → after delta clamp + paddle clamp = 460 (500 - 40)
    const result = getBotTargetY(2000, 460, 1000);
    expect(result).toBe(460); // PADDLE_HEIGHT=80, FIELD_HEIGHT-half=460
  });

  it('PB.5 — clamps to lower field bound: returns PADDLE_HEIGHT/2 = 40', () => {
    signedFloatSpy.mockReturnValue(0);
    const result = getBotTargetY(-500, 40, 1000);
    expect(result).toBe(40);
  });
});
