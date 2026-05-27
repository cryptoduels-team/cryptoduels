import { clampPaddleY, MAX_PADDLE_SPEED } from '@cryptoduels/shared/src/games/pong/physics';
import { cryptoRandomSignedFloat } from '@/shared/lib/random';

/**
 * Pure pong bot logic — no IS_MOCK_MODE guard.
 *
 * This module is safe to import in any context (mock mode, practice mode,
 * or production). The mock-mode safety guard lives in MockPongBot.ts,
 * which re-exports from here and adds assertMockMode().
 *
 * @see MockPongBot.ts — wrapper for mock-mode duel flows
 */

/** Bot imprecision: random offset from ball Y */
const BOT_IMPRECISION_PX = 30;

/**
 * Calculate bot paddle target Y. Tracks ball with limited speed and imprecision.
 *
 * @param ballY - Current ball Y position in game units
 * @param currentY - Current bot paddle center Y in game units
 * @param dtMs - Frame delta time in milliseconds
 * @returns New clamped paddle Y position in game units
 */
export function getBotTargetY(ballY: number, currentY: number, dtMs: number): number {
  const offset = cryptoRandomSignedFloat() * BOT_IMPRECISION_PX * 2;
  const target = ballY + offset;

  const maxDelta = MAX_PADDLE_SPEED * 0.8 * (dtMs / 1000);
  const delta = target - currentY;
  const clamped = Math.abs(delta) > maxDelta ? Math.sign(delta) * maxDelta : delta;

  return clampPaddleY(currentY + clamped);
}
