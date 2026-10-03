'use client';

import {
  checkScore,
  clampPaddleY,
  FIELD_HEIGHT,
  POINTS_TO_WIN,
  type PongState,
  resetBall,
  SERVE_PAUSE_MS,
  SUDDEN_DEATH_MAX_MS,
  updateBall,
} from '@cryptoduels/shared/games/pong/physics';
import { type MutableRefObject, type RefObject, useEffect } from 'react';
import { type CanvasTokens, getCanvasTokens } from '@/games/shared/canvas-tokens';
import { cryptoRandomFloat } from '@/shared/lib/random';

/** Spanish resolution message displayed when sudden death hits its cap.
 *  The client has no local RNG for match outcomes — the server/VRF
 *  decides.  This text explains the situation to the player.
 */
export const RESOLUTION_TEXT =
  'El tiempo se agotó con empate. El ganador lo está decidiendo el azar verificable (VRF). El resultado aparecerá en cuanto se confirme.';

/** Logical (CSS) dimensions — independent of devicePixelRatio. */
const CANVAS_WIDTH = 800;
const CANVAS_HEIGHT = 500;

/** Keyboard paddle speed in game units per second (frame-rate independent). */
const KEYBOARD_PADDLE_SPEED = 500;

/** Lazily-loaded mock bot function — only imported when IS_MOCK_MODE is true. */
type BotTargetFn = (ballY: number, currentY: number, dtMs: number) => number;

// Paddles are derived from `playerSide` inside the hook — that way the two
// keys CANNOT collide (which would silently overwrite the player paddle on the
// bot's tick). Forcing the caller to pass the source-of-truth instead of two
// loose `'p1Y' | 'p2Y'` props closes the bug class at compile time.
interface UsePongGameLoopProps {
  canvasRef: RefObject<HTMLCanvasElement | null>;
  stateRef: MutableRefObject<PongState>;
  mouseYRef: MutableRefObject<number>;
  keysDownRef: MutableRefObject<Set<string>>;
  serveTimerRef: MutableRefObject<number>;
  gameOverRef: MutableRefObject<boolean>;
  botFnRef: MutableRefObject<BotTargetFn | null>;
  /** 'first' = left paddle (p1Y), 'second' = right paddle (p2Y) */
  playerSide: 'first' | 'second';
  drawFrame: (
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    s: PongState,
    tokens: CanvasTokens,
  ) => void;
  endGame: (winner: 'p1' | 'p2') => void;
}

/**
 * Encapsulates the rAF game loop: HiDPI canvas setup, physics tick, paddle
 * input application, scoring, timer, sudden-death resolution state, and crash
 * recovery.
 *
 * Extracted from PongGame so the host component stays under the
 * `no-giant-component` threshold and the loop is easier to reason about
 * in isolation.
 */
export function usePongGameLoop({
  canvasRef,
  stateRef,
  mouseYRef,
  keysDownRef,
  serveTimerRef,
  gameOverRef,
  botFnRef,
  playerSide,
  drawFrame,
  endGame,
}: UsePongGameLoopProps) {
  // Derive paddle keys from playerSide — guarantees they differ (compile-time
  // closed: there is no way for the loop to address the same paddle twice).
  const playerPaddle = playerSide === 'first' ? 'p1Y' : 'p2Y';
  const botPaddle = playerSide === 'first' ? 'p2Y' : 'p1Y';

  // biome-ignore lint/correctness/useExhaustiveDependencies: endGame closes over refs and is stable across renders — adding it would restart the rAF loop on every render
  useEffect(() => {
    if (gameOverRef.current) return;
    const maybeCanvas = canvasRef.current;
    if (!maybeCanvas) return;
    const maybeCtx = maybeCanvas.getContext('2d');
    if (!maybeCtx) {
      console.error(JSON.stringify({ action: 'pong:init', error: 'no_2d_context' }));
      return;
    }
    // Rebind so TypeScript narrows the types inside the closure
    const canvas: HTMLCanvasElement = maybeCanvas;
    const ctx: CanvasRenderingContext2D = maybeCtx;

    // HiDPI / Retina scaling — physical resolution x dpr, logical stays 800x500
    const dpr = window.devicePixelRatio || 1;
    canvas.width = CANVAS_WIDTH * dpr;
    canvas.height = CANVAS_HEIGHT * dpr;
    ctx.scale(dpr, dpr);

    const s = stateRef.current;
    const tokens = getCanvasTokens();

    /**
     * Score check + point award + re-serve, shared by the sudden-death and
     * normal-play branches (the blocks were byte-identical; a single helper
     * keeps them from drifting apart). Returns true when the game ended.
     */
    const handleScore = (): boolean => {
      const scorer = checkScore(s.ball);
      if (!scorer) return false;
      s.score[scorer]++;
      if (s.score[scorer] >= POINTS_TO_WIN) {
        // Ball is intentionally NOT reset on the winning point (game ends;
        // the worker resets before onEnd but the value is never read).
        endGame(scorer);
        return true;
      }
      // Worker parity (step.ts): re-serve toward the scored-on player.
      // The score reset supersedes the initial needsServe ball — clear the
      // flag so the serve-expiry branch cannot overwrite this ball with a
      // fixed 'right' serve when a point lands before the first serve
      // completes.
      s.ball = resetBall(scorer === 'p1' ? 'right' : 'left', cryptoRandomFloat);
      s.serving = true;
      needsServe = false;
      return false;
    };
    let lastTime = performance.now();
    let animId: number;

    let needsServe = true;

    function loop(now: number) {
      try {
        const dt = Math.min(now - lastTime, 50);
        lastTime = now;

        if (s.serving) {
          serveTimerRef.current -= dt;
          if (serveTimerRef.current <= 0) {
            s.serving = false;
            serveTimerRef.current = SERVE_PAUSE_MS;
            if (needsServe) {
              // MOCK-mode initial serve: fixed direction toward p2. Production
              // is unaffected — the server owns the initial ball state and
              // the client only renders snapshots there.
              s.ball = resetBall('right', cryptoRandomFloat);
              needsServe = false;
            }
          }
          // CRITICAL: the serving branch MUST reschedule the rAF callback.
          // requestAnimationFrame fires the callback exactly once — a branch
          // that does not re-arm it kills the game loop until something else
          // schedules a frame.
          animId = requestAnimationFrame(loop);
          return;
        }
        // Normal play / sudden death:
        const keys = keysDownRef.current;
        if (keys.has('arrowup') || keys.has('w')) {
          mouseYRef.current -= KEYBOARD_PADDLE_SPEED * (dt / 1000);
        }
        if (keys.has('arrowdown') || keys.has('s')) {
          mouseYRef.current += KEYBOARD_PADDLE_SPEED * (dt / 1000);
        }
        mouseYRef.current = Math.max(0, Math.min(FIELD_HEIGHT, mouseYRef.current));

        // Update paddles
        s[playerPaddle] = clampPaddleY(mouseYRef.current);
        s[botPaddle] = botFnRef.current
          ? botFnRef.current(s.ball.y, s[botPaddle], dt)
          : clampPaddleY(s.ball.y); // Fallback: track ball until bot loads

        const isSuddenDeath = s.timeRemainingMs <= 0 && s.score.p1 === s.score.p2;

        if (isSuddenDeath) {
          // Sudden death: remove the speed ceiling and use sub-stepping
          // with paddles so collision detection is safe at high speed —
          // identical parameters the worker uses (step.ts line ~58-66).
          s.ball = updateBall(s.ball, dt, {
            maxBallSpeed: Infinity,
            paddles: [
              { paddleY: s.p1Y, side: 'left' as const },
              { paddleY: s.p2Y, side: 'right' as const },
            ],
          });

          // In sub-stepping mode paddles are checked inside updateBall;
          // the separate collision checks are skipped (step.ts line ~73-75).
          // Scoring (goal) still applies.
          if (handleScore()) {
            drawFrame(ctx, CANVAS_WIDTH, CANVAS_HEIGHT, s, tokens);
            return;
          }

          // Freeze the timer so it stays at 0 (the worker clamps
          // timeRemainingMs to 0 inside sudden death too — step.ts).
          s.timeRemainingMs = 0;

          // Accumulate overtime.  At the cap the client enters a frozen
          // resolution state — no local RNG, no invented winner.
          // Consumers can read s.resolving === true and show the Spanish
          // resolution message.
          if (!s.resolving) {
            s.resolving = true;
            s.suddenDeathMs = dt;
          } else {
            s.suddenDeathMs = (s.suddenDeathMs ?? 0) + dt;
          }

          // Cap reached — freeze the loop in resolution state.
          if ((s.suddenDeathMs ?? 0) >= SUDDEN_DEATH_MAX_MS) {
            drawFrame(ctx, CANVAS_WIDTH, CANVAS_HEIGHT, s, tokens);
            return; // stop rAF — game is in resolution state
          }
        } else {
          // Normal play: default speed ceiling, swept paddle collision —
          // paddles MUST be checked inside the sub-step loop (identical to
          // the worker's step.ts) so a ball crossing a paddle face or
          // corner mid-tick can never tunnel through.
          s.ball = updateBall(s.ball, dt, {
            paddles: [
              { paddleY: s.p1Y, side: 'left' as const },
              { paddleY: s.p2Y, side: 'right' as const },
            ],
          });

          // Scoring
          if (handleScore()) {
            drawFrame(ctx, CANVAS_WIDTH, CANVAS_HEIGHT, s, tokens);
            return;
          }

          // Timer
          s.timeRemainingMs -= dt;
          if (s.timeRemainingMs <= 0 && s.score.p1 !== s.score.p2) {
            const winner = s.score.p1 > s.score.p2 ? 'p1' : 'p2';
            endGame(winner);
            drawFrame(ctx, CANVAS_WIDTH, CANVAS_HEIGHT, s, tokens);
            return;
          }
        }

        drawFrame(ctx, CANVAS_WIDTH, CANVAS_HEIGHT, s, tokens);
        animId = requestAnimationFrame(loop);
      } catch (err) {
        // Log the full crash context — score, ball, paddles, dt — so a recurring
        // physics bug is debuggable. JSON.stringify silently coerces NaN/Infinity
        // to null, which would erase the exact symptoms of a NaN-propagation
        // crash. safeNum stringifies non-finite numbers so the log captures
        // them verbatim.
        const safeNum = (n: number) => (Number.isFinite(n) ? n : String(n));
        console.error(
          JSON.stringify({
            action: 'pong:loop_crash',
            error: err instanceof Error ? err.message : String(err),
            stack: err instanceof Error ? (err.stack ?? 'no_stack') : undefined,
            score: { p1: s.score.p1, p2: s.score.p2 },
            ball: {
              x: safeNum(s.ball.x),
              y: safeNum(s.ball.y),
              vx: safeNum(s.ball.vx),
              vy: safeNum(s.ball.vy),
            },
            paddles: { p1Y: safeNum(s.p1Y), p2Y: safeNum(s.p2Y) },
            timeRemainingMs: safeNum(s.timeRemainingMs),
            playerPaddle,
            botPaddle,
            timestamp: now,
          }),
        );
        // @security Forfeit-to-opponent is acceptable in MOCK mode (the "opponent"
        // is a local bot; a crash mid-duel ending in opponent-wins is not a fund
        // event). In PRODUCTION the server is the source of truth: ending the
        // duel client-side risks two clients reporting different winners on
        // independent crashes. Pong production wiring (IS_MOCK_MODE branch +
        // server ack handshake) is tracked separately in engram tech-debt
        // (`tech-debt/pong-production-crash-handling`) and must land before
        // pong is enabled in live mode.
        const botWinner = botPaddle === 'p2Y' ? 'p2' : 'p1';
        endGame(botWinner);
        return;
      }
    }

    animId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(animId);
  }, [playerPaddle, botPaddle]);
}
