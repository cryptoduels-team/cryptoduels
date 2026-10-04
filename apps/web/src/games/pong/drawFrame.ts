// Pure Pong canvas draw — shared by PongGameMock and PongGameProduction.

import type { PongState } from '@cryptoduels/shared/games/pong/physics';
import {
  BALL_SIZE,
  FIELD_HEIGHT,
  FIELD_WIDTH,
  PADDLE_HEIGHT,
  PADDLE_MARGIN,
  PADDLE_WIDTH,
} from '@cryptoduels/shared/games/pong/physics';
import type { CanvasTokens } from '@/games/shared/canvas-tokens';

export function drawFrame(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  s: PongState,
  tokens: CanvasTokens,
): void {
  const sx = width / FIELD_WIDTH;
  const sy = height / FIELD_HEIGHT;

  // R2 review: save/restore enforces the purity contract — the caller's
  // context state (transforms, dash patterns, alpha) is untouched on exit,
  // even if future drawing commands forget to reset a stateful property.
  ctx.save();

  // Background
  ctx.fillStyle = tokens.background;
  ctx.fillRect(0, 0, width, height);

  // Center dashed line
  ctx.strokeStyle = tokens.surfaceElevated;
  ctx.setLineDash([8 * sy, 8 * sy]);
  ctx.lineWidth = 2 * sx;
  ctx.beginPath();
  ctx.moveTo(width / 2, 0);
  ctx.lineTo(width / 2, height);
  ctx.stroke();
  ctx.setLineDash([]);

  // Paddles
  ctx.fillStyle = tokens.foreground;
  const drawPaddle = (x: number, y: number) => {
    ctx.fillRect(
      (x - PADDLE_WIDTH / 2) * sx,
      (y - PADDLE_HEIGHT / 2) * sy,
      PADDLE_WIDTH * sx,
      PADDLE_HEIGHT * sy,
    );
  };
  drawPaddle(PADDLE_MARGIN, s.p1Y);
  drawPaddle(FIELD_WIDTH - PADDLE_MARGIN, s.p2Y);

  // Ball
  ctx.fillStyle = tokens.accent;
  ctx.beginPath();
  ctx.arc(s.ball.x * sx, s.ball.y * sy, (BALL_SIZE / 2) * sx, 0, Math.PI * 2);
  ctx.fill();

  // Score
  ctx.fillStyle = tokens.accent;
  ctx.font = `bold ${32 * sx}px monospace`;
  ctx.textAlign = 'center';
  ctx.fillText(String(s.score.p1), width * 0.35, 40 * sy);
  ctx.fillText(String(s.score.p2), width * 0.65, 40 * sy);

  // Timer
  const secs = Math.max(0, Math.ceil(s.timeRemainingMs / 1000));
  ctx.fillStyle = secs <= 10 ? tokens.danger : tokens.textDimmed;
  ctx.font = `${16 * sx}px monospace`;
  ctx.fillText(`${secs}s`, width / 2, 25 * sy);

  // Sudden death indicator
  if (secs === 0 && s.score.p1 === s.score.p2) {
    ctx.fillStyle = tokens.danger;
    ctx.font = `bold ${12 * sx}px sans-serif`;
    // Semantic label is "Muerte súbita" (only first word capitalised — RAE);
    // the all-caps render is a canvas-only visual treatment (no CSS in canvas).
    ctx.fillText('Muerte súbita'.toUpperCase(), width / 2, 42 * sy);
  }

  // Serve indicator
  if (s.serving) {
    ctx.fillStyle = tokens.textDimmed;
    ctx.font = `${14 * sx}px sans-serif`;
    ctx.fillText('Sirviendo...', width / 2, height / 2 + 30 * sy);
  }

  ctx.restore();
}
