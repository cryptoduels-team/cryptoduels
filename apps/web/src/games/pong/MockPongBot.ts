import { assertMockMode } from '@/shared/lib/env';
import { clampPaddleY, MAX_PADDLE_SPEED } from '@/games/pong/PongPhysics';

assertMockMode('MockPongBot');

/** Bot imprecision: random offset from ball Y */
const BOT_IMPRECISION_PX = 30;

/**
 * Calculate bot paddle target Y. Tracks ball with limited speed and imprecision.
 * @security MOCK ONLY: Production uses real opponent inputs via WebSocket.
 */
export function getBotTargetY(ballY: number, currentY: number, dtMs: number): number {
  const buf = new Uint8Array(1);
  crypto.getRandomValues(buf);
  const offset = ((buf[0]! / 255) - 0.5) * BOT_IMPRECISION_PX * 2;
  const target = ballY + offset;

  const maxDelta = MAX_PADDLE_SPEED * 0.8 * (dtMs / 1000);
  const delta = target - currentY;
  const clamped = Math.abs(delta) > maxDelta ? Math.sign(delta) * maxDelta : delta;

  return clampPaddleY(currentY + clamped);
}
