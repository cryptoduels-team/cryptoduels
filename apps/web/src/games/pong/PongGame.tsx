'use client';

import { Flag } from '@phosphor-icons/react';
import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import type { PongState } from '@/games/pong/PongPhysics';
import {
  BALL_SIZE,
  checkPaddleCollision,
  checkScore,
  clampPaddleY,
  createInitialState,
  FIELD_HEIGHT,
  FIELD_WIDTH,
  PADDLE_HEIGHT,
  PADDLE_MARGIN,
  PADDLE_WIDTH,
  POINTS_TO_WIN,
  resetBall,
  SERVE_PAUSE_MS,
  SUDDEN_DEATH_MAX_MS,
  updateBall,
} from '@/games/pong/PongPhysics';
import { mapPongResult } from '@/games/pong/resolver';
import { type CanvasTokens, getCanvasTokens } from '@/games/shared/canvas-tokens';
import type { GameResult } from '@/games/types';
import { useMountEffect } from '@/shared/hooks/useMountEffect';
import { IS_MOCK_MODE } from '@/shared/lib/env';
import { spring } from '@/shared/lib/motion';
import { cryptoRandomByte } from '@/shared/lib/random';

/** Lazily-loaded mock bot function — only imported when IS_MOCK_MODE is true. */
type BotTargetFn = (ballY: number, currentY: number, dtMs: number) => number;

/* ---------------------------------------------------------------------------
 * Pong — real-time Canvas game with mock bot opponent.
 *
 * @security MOCK ONLY: Bot plays locally. Production uses WebSocket
 * paddle:move events from the real opponent via the worker.
 * --------------------------------------------------------------------------- */

interface PongGameProps {
  /** Used in production for WebSocket paddle:move events. Unused in mock mode. */
  duelId: string;
  playerAddress: string;
  opponentAddress: string;
  /** 'first' = left paddle, 'second' = right paddle */
  playerSide: 'first' | 'second';
  onGameOver: (result: GameResult) => void;
}

/* ------------------------------ Draw (pure, module scope) ----------------- */

/** Logical (CSS) dimensions — independent of devicePixelRatio. */
const CANVAS_WIDTH = 800;
const CANVAS_HEIGHT = 500;

/** Keyboard paddle speed in game units per second (frame-rate independent). */
const KEYBOARD_PADDLE_SPEED = 500;

function drawFrame(
  ctx: CanvasRenderingContext2D,
  width: number, // logical width (e.g. 800)
  height: number, // logical height (e.g. 500)
  s: PongState,
  tokens: CanvasTokens,
): void {
  const sx = width / FIELD_WIDTH;
  const sy = height / FIELD_HEIGHT;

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
    ctx.fillText('MUERTE SÚBITA', width / 2, 42 * sy);
  }

  // Serve indicator
  if (s.serving) {
    ctx.fillStyle = tokens.textDimmed;
    ctx.font = `${14 * sx}px sans-serif`;
    ctx.fillText('Sirviendo...', width / 2, height / 2 + 30 * sy);
  }
}

/* ------------------------------ Component --------------------------------- */

export function PongGame({
  duelId: _duelId,
  playerAddress,
  opponentAddress,
  playerSide,
  onGameOver,
}: PongGameProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stateRef = useRef(createInitialState());
  const mouseYRef = useRef(FIELD_HEIGHT / 2);
  const keysDownRef = useRef(new Set<string>());
  const serveTimerRef = useRef(SERVE_PAUSE_MS);
  const gameOverRef = useRef(false);
  const resultSentRef = useRef(false);
  const forfeitTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const botFnRef = useRef<BotTargetFn | null>(null);

  // Stable refs for props used inside closures (endGame, game loop)
  const playerSideRef = useRef(playerSide);
  const playerAddressRef = useRef(playerAddress);
  const opponentAddressRef = useRef(opponentAddress);
  playerSideRef.current = playerSide;
  playerAddressRef.current = playerAddress;
  opponentAddressRef.current = opponentAddress;

  const [gameOver, setGameOver] = useState(false);
  const [pendingResult, setPendingResult] = useState<GameResult | null>(null);
  const [confirmForfeit, setConfirmForfeit] = useState(false);

  const playerPaddle = playerSide === 'first' ? 'p1Y' : 'p2Y';
  const botPaddle = playerSide === 'first' ? 'p2Y' : 'p1Y';

  // @security Defer onGameOver to avoid setState-during-render; guard with ref to prevent multi-fire
  useEffect(() => {
    if (pendingResult && !resultSentRef.current) {
      resultSentRef.current = true;
      onGameOver(pendingResult);
    }
  }, [pendingResult, onGameOver]);

  // Clean up forfeit confirmation timeout on unmount
  useMountEffect(() => {
    return () => {
      if (forfeitTimeoutRef.current) clearTimeout(forfeitTimeoutRef.current);
    };
  });

  // Lazily load mock bot in mock mode only — avoids assertMockMode() crash in production
  useEffect(() => {
    if (!IS_MOCK_MODE || botFnRef.current) return;
    import('@/games/pong/MockPongBot').then((mod) => {
      botFnRef.current = mod.getBotTargetY;
    });
  }, []);

  function endGame(winner: 'p1' | 'p2') {
    if (gameOverRef.current) return;
    gameOverRef.current = true;
    setGameOver(true);

    const s = stateRef.current;
    const side = playerSideRef.current;
    const pAddr = playerAddressRef.current;
    const oAddr = opponentAddressRef.current;
    const p1Addr = side === 'first' ? pAddr : oAddr;
    const p2Addr = side === 'first' ? oAddr : pAddr;
    const winnerAddr = winner === 'p1' ? p1Addr : p2Addr;
    const loserAddr = winner === 'p1' ? p2Addr : p1Addr;
    const wScore = winner === 'p1' ? s.score.p1 : s.score.p2;
    const lScore = winner === 'p1' ? s.score.p2 : s.score.p1;

    setPendingResult(mapPongResult(winnerAddr, loserAddr, wScore, lScore));
  }

  /* ------------------------------ Input tracking -------------------------- */

  useMountEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    // Mouse — arrow consts preserve `canvas` narrowing from the outer guard
    const onMove = (e: MouseEvent) => {
      const rect = canvas.getBoundingClientRect();
      mouseYRef.current = ((e.clientY - rect.top) / rect.height) * FIELD_HEIGHT;
    };

    // Touch (mobile)
    const onTouchMove = (e: TouchEvent) => {
      e.preventDefault(); // Prevent scroll while playing
      const touch = e.touches[0];
      if (!touch) return;
      const rect = canvas.getBoundingClientRect();
      mouseYRef.current = ((touch.clientY - rect.top) / rect.height) * FIELD_HEIGHT;
    };

    // Keyboard (accessibility: W/S or ArrowUp/ArrowDown)
    // Uses continuous key-state tracking for smooth, frame-rate-independent movement.
    // Movement is applied in the game loop (rAF), not on keydown events.
    const GAME_KEYS = ['arrowup', 'arrowdown', 'w', 's'];
    function onKeyDown(e: KeyboardEvent) {
      const key = e.key.toLowerCase();
      if (GAME_KEYS.includes(key)) {
        e.preventDefault(); // Prevent page scroll for arrow keys
        keysDownRef.current.add(key);
      }
    }
    function onKeyUp(e: KeyboardEvent) {
      keysDownRef.current.delete(e.key.toLowerCase());
    }
    function onBlur() {
      keysDownRef.current.clear();
    }

    canvas.addEventListener('mousemove', onMove);
    canvas.addEventListener('touchmove', onTouchMove, { passive: false });
    canvas.addEventListener('touchstart', onTouchMove, { passive: false });
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);

    return () => {
      canvas.removeEventListener('mousemove', onMove);
      canvas.removeEventListener('touchmove', onTouchMove);
      canvas.removeEventListener('touchstart', onTouchMove);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  });

  /* ------------------------------ Game loop ------------------------------- */

  // biome-ignore lint/correctness/useExhaustiveDependencies: endGame is a local function that closes over refs (playerSideRef, stateRef, gameOverRef) for stability — adding it would restart the entire game loop and Canvas rAF on every render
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

    // HiDPI / Retina scaling � physical resolution x dpr, logical stays 800x500
    const dpr = window.devicePixelRatio || 1;
    canvas.width = CANVAS_WIDTH * dpr;
    canvas.height = CANVAS_HEIGHT * dpr;
    ctx.scale(dpr, dpr);

    const s = stateRef.current;
    const tokens = getCanvasTokens();
    let lastTime = performance.now();
    let animId: number;

    // Initial serve after pause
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
              s.ball = resetBall('right');
              needsServe = false;
            }
          }
        } else {
          // Apply keyboard input (continuous key-state → smooth dt-scaled movement)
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
            : clampPaddleY(s.ball.y); // Fallback: track ball exactly until bot loads

          // Physics
          s.ball = updateBall(s.ball, dt);

          // Paddle collisions
          const leftHit = checkPaddleCollision(s.ball, s.p1Y, 'left');
          if (leftHit) s.ball = leftHit;
          const rightHit = checkPaddleCollision(s.ball, s.p2Y, 'right');
          if (rightHit) s.ball = rightHit;

          // Scoring
          const scorer = checkScore(s.ball);
          if (scorer) {
            s.score[scorer]++;
            if (s.score[scorer] >= POINTS_TO_WIN) {
              endGame(scorer);
              drawFrame(ctx, CANVAS_WIDTH, CANVAS_HEIGHT, s, tokens);
              return;
            }
            s.ball = resetBall(scorer === 'p1' ? 'left' : 'right');
            s.serving = true;
          }

          // Timer
          s.timeRemainingMs -= dt;
          if (s.timeRemainingMs <= 0 && s.score.p1 !== s.score.p2) {
            const winner = s.score.p1 > s.score.p2 ? 'p1' : 'p2';
            endGame(winner);
            drawFrame(ctx, CANVAS_WIDTH, CANVAS_HEIGHT, s, tokens);
            return;
          }
          // If tied at timeout → sudden death (game continues)
          if (s.timeRemainingMs <= -SUDDEN_DEATH_MAX_MS) {
            // Sudden death cap: random winner if still tied after 30s
            const winner = cryptoRandomByte() < 128 ? 'p1' : 'p2';
            endGame(winner);
            drawFrame(ctx, CANVAS_WIDTH, CANVAS_HEIGHT, s, tokens);
            return;
          }
        }

        drawFrame(ctx, CANVAS_WIDTH, CANVAS_HEIGHT, s, tokens);
        animId = requestAnimationFrame(loop);
      } catch (err) {
        console.error(
          JSON.stringify({
            action: 'pong:loop_crash',
            error: err instanceof Error ? err.message : String(err),
          }),
        );
        // @security End game as forfeit to prevent stuck duel
        const botWinner = botPaddle === 'p2Y' ? 'p2' : 'p1';
        endGame(botWinner);
        return;
      }
    }

    animId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(animId);
  }, [playerPaddle, botPaddle]);

  /* ------------------------------ Forfeit -------------------------------- */

  function handleForfeit() {
    if (!confirmForfeit) {
      setConfirmForfeit(true);
      if (forfeitTimeoutRef.current) clearTimeout(forfeitTimeoutRef.current);
      forfeitTimeoutRef.current = setTimeout(() => setConfirmForfeit(false), 3000);
      return;
    }
    if (forfeitTimeoutRef.current) clearTimeout(forfeitTimeoutRef.current);
    const loserSide = playerSide === 'first' ? 'p1' : 'p2';
    const winnerSide = loserSide === 'p1' ? 'p2' : 'p1';
    endGame(winnerSide);
  }

  /* ------------------------------ Render --------------------------------- */

  return (
    <section className="flex flex-col items-center gap-4" aria-label="Juego de Pong">
      <motion.canvas
        ref={canvasRef}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.3 }}
        className="w-full max-w-[800px] cursor-none touch-none rounded-lg"
        style={{ aspectRatio: '8 / 5', border: '1px solid var(--border-subtle)' }}
        aria-label="Campo de Pong"
      />

      <AnimatePresence mode="wait">
        {gameOver ? (
          <motion.p
            key="result"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={spring.bouncy}
            className="font-display text-lg font-bold text-accent"
          >
            {pendingResult?.winnerId === playerAddress ? '¡Victoria!' : 'Derrota'}
          </motion.p>
        ) : (
          <motion.button
            key="forfeit"
            type="button"
            onClick={handleForfeit}
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.98 }}
            transition={spring.press}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="flex items-center gap-2 rounded-lg border border-danger/30 bg-danger/10 px-4 py-2 text-sm font-semibold text-danger"
          >
            <Flag size={16} weight="light" />
            {confirmForfeit ? '¿Seguro?' : 'Rendirse'}
          </motion.button>
        )}
      </AnimatePresence>
    </section>
  );
}
