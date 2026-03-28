'use client';

import { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Flag } from '@phosphor-icons/react';
import { spring } from '@/shared/lib/motion';
import type { GameResult } from '@/games/types';
import {
  FIELD_WIDTH, FIELD_HEIGHT, PADDLE_WIDTH, PADDLE_HEIGHT, PADDLE_MARGIN,
  BALL_SIZE, POINTS_TO_WIN, SERVE_PAUSE_MS, SUDDEN_DEATH_MAX_MS,
  createInitialState, clampPaddleY, updateBall,
  checkPaddleCollision, checkScore, resetBall,
} from '@/games/pong/PongPhysics';
import type { PongState } from '@/games/pong/PongPhysics';
import { getBotTargetY } from '@/games/pong/MockPongBot';
import { mapPongResult } from '@/games/pong/resolver';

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
  playerColor: 'white' | 'black'; // 'white' = left paddle, 'black' = right
  onGameOver: (result: GameResult) => void;
}

interface CanvasColors {
  bg: string;
  line: string;
  paddle: string;
  ball: string;
  score: string;
  timer: string;
  danger: string;
}

/** Read design tokens once from CSS custom properties.
 * Canvas 2D context requires string colors, not CSS variables.
 * This reads them at init time — zero per-frame overhead.
 */
function getCanvasColors(): CanvasColors {
  const s = getComputedStyle(document.documentElement);
  const v = (name: string) => s.getPropertyValue(name).trim() || '#000';
  return {
    bg: v('--background'),
    line: v('--surface-elevated'),
    paddle: v('--foreground'),
    ball: v('--accent'),
    score: v('--accent'),
    timer: v('--text-dimmed'),
    danger: v('--danger'),
  };
}

/* ------------------------------ Draw (pure, module scope) ----------------- */

function drawFrame(
  ctx: CanvasRenderingContext2D,
  canvas: HTMLCanvasElement,
  s: PongState,
  colors: CanvasColors,
): void {
  const sx = canvas.width / FIELD_WIDTH;
  const sy = canvas.height / FIELD_HEIGHT;

  // Background
  ctx.fillStyle = colors.bg;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Center dashed line
  ctx.strokeStyle = colors.line;
  ctx.setLineDash([8 * sy, 8 * sy]);
  ctx.lineWidth = 2 * sx;
  ctx.beginPath();
  ctx.moveTo(canvas.width / 2, 0);
  ctx.lineTo(canvas.width / 2, canvas.height);
  ctx.stroke();
  ctx.setLineDash([]);

  // Paddles
  ctx.fillStyle = colors.paddle;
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
  ctx.fillStyle = colors.ball;
  ctx.beginPath();
  ctx.arc(s.ball.x * sx, s.ball.y * sy, (BALL_SIZE / 2) * sx, 0, Math.PI * 2);
  ctx.fill();

  // Score
  ctx.fillStyle = colors.score;
  ctx.font = `bold ${32 * sx}px monospace`;
  ctx.textAlign = 'center';
  ctx.fillText(String(s.score.p1), canvas.width * 0.35, 40 * sy);
  ctx.fillText(String(s.score.p2), canvas.width * 0.65, 40 * sy);

  // Timer
  const secs = Math.max(0, Math.ceil(s.timeRemainingMs / 1000));
  ctx.fillStyle = secs <= 10 ? colors.danger : colors.timer;
  ctx.font = `${16 * sx}px monospace`;
  ctx.fillText(`${secs}s`, canvas.width / 2, 25 * sy);

  // Sudden death indicator
  if (secs === 0) {
    ctx.fillStyle = colors.danger;
    ctx.font = `bold ${12 * sx}px sans-serif`;
    ctx.fillText('MUERTE SÚBITA', canvas.width / 2, 42 * sy);
  }

  // Serve indicator
  if (s.serving) {
    ctx.fillStyle = colors.timer;
    ctx.font = `${14 * sx}px sans-serif`;
    ctx.fillText('Sirviendo...', canvas.width / 2, canvas.height / 2 + 30 * sy);
  }
}

/* ------------------------------ Component --------------------------------- */

export function PongGame({
  playerAddress, opponentAddress, playerColor, onGameOver,
}: PongGameProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stateRef = useRef(createInitialState());
  const mouseYRef = useRef(FIELD_HEIGHT / 2);
  const serveTimerRef = useRef(SERVE_PAUSE_MS);
  const gameOverRef = useRef(false);
  const resultSentRef = useRef(false);
  const forfeitTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Stable refs for props used inside closures (endGame, game loop)
  const playerColorRef = useRef(playerColor);
  const playerAddressRef = useRef(playerAddress);
  const opponentAddressRef = useRef(opponentAddress);
  playerColorRef.current = playerColor;
  playerAddressRef.current = playerAddress;
  opponentAddressRef.current = opponentAddress;

  const [gameOver, setGameOver] = useState(false);
  const [pendingResult, setPendingResult] = useState<GameResult | null>(null);
  const [confirmForfeit, setConfirmForfeit] = useState(false);

  const playerSide = playerColor === 'white' ? 'p1Y' : 'p2Y';
  const botSide = playerColor === 'white' ? 'p2Y' : 'p1Y';

  // @security Defer onGameOver to avoid setState-during-render; guard with ref to prevent multi-fire
  useEffect(() => {
    if (pendingResult && !resultSentRef.current) {
      resultSentRef.current = true;
      onGameOver(pendingResult);
    }
  }, [pendingResult, onGameOver]);

  // Clean up forfeit confirmation timeout on unmount
  useEffect(() => {
    return () => {
      if (forfeitTimeoutRef.current) clearTimeout(forfeitTimeoutRef.current);
    };
  }, []);

  function endGame(winner: 'p1' | 'p2') {
    if (gameOverRef.current) return;
    gameOverRef.current = true;
    setGameOver(true);

    const s = stateRef.current;
    const color = playerColorRef.current;
    const pAddr = playerAddressRef.current;
    const oAddr = opponentAddressRef.current;
    const p1Addr = color === 'white' ? pAddr : oAddr;
    const p2Addr = color === 'white' ? oAddr : pAddr;
    const winnerAddr = winner === 'p1' ? p1Addr : p2Addr;
    const loserAddr = winner === 'p1' ? p2Addr : p1Addr;
    const wScore = winner === 'p1' ? s.score.p1 : s.score.p2;
    const lScore = winner === 'p1' ? s.score.p2 : s.score.p1;

    setPendingResult(mapPongResult(winnerAddr, loserAddr, wScore, lScore));
  }

  /* ------------------------------ Mouse tracking -------------------------- */

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    function onMove(e: MouseEvent) {
      const rect = canvas!.getBoundingClientRect();
      mouseYRef.current = ((e.clientY - rect.top) / rect.height) * FIELD_HEIGHT;
    }
    canvas.addEventListener('mousemove', onMove);
    return () => canvas.removeEventListener('mousemove', onMove);
  }, []);

  /* ------------------------------ Game loop ------------------------------- */

  useEffect(() => {
    if (gameOverRef.current) return;
    const maybeCanvas = canvasRef.current;
    if (!maybeCanvas) return;
    const maybeCtx = maybeCanvas.getContext('2d');
    if (!maybeCtx) {
      console.error('[PongGame] Failed to acquire 2d canvas context');
      return;
    }
    // Rebind so TypeScript narrows the types inside the closure
    const canvas: HTMLCanvasElement = maybeCanvas;
    const ctx: CanvasRenderingContext2D = maybeCtx;

    const s = stateRef.current;
    const colors = getCanvasColors();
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
          // Update paddles
          s[playerSide] = clampPaddleY(mouseYRef.current);
          s[botSide] = getBotTargetY(s.ball.y, s[botSide], dt);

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
              drawFrame(ctx, canvas, s, colors);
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
            drawFrame(ctx, canvas, s, colors);
            return;
          }
          // If tied at timeout → sudden death (game continues)
          if (s.timeRemainingMs <= -SUDDEN_DEATH_MAX_MS) {
            // Sudden death cap: random winner if still tied after 30s
            const buf = new Uint8Array(1);
            crypto.getRandomValues(buf);
            const winner = buf[0]! < 128 ? 'p1' : 'p2';
            endGame(winner);
            drawFrame(ctx, canvas, s, colors);
            return;
          }
        }

        drawFrame(ctx, canvas, s, colors);
        animId = requestAnimationFrame(loop);
      } catch (err) {
        console.error('[PongGame] Game loop crashed:', err);
        // @security End game as forfeit to prevent stuck duel
        const botWinner = botSide === 'p2Y' ? 'p2' : 'p1';
        endGame(botWinner);
        return;
      }
    }

    animId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(animId);
  }, [playerSide, botSide]);

  /* ------------------------------ Forfeit -------------------------------- */

  function handleForfeit() {
    if (!confirmForfeit) {
      setConfirmForfeit(true);
      if (forfeitTimeoutRef.current) clearTimeout(forfeitTimeoutRef.current);
      forfeitTimeoutRef.current = setTimeout(() => setConfirmForfeit(false), 3000);
      return;
    }
    if (forfeitTimeoutRef.current) clearTimeout(forfeitTimeoutRef.current);
    const loserSide = playerColor === 'white' ? 'p1' : 'p2';
    const winnerSide = loserSide === 'p1' ? 'p2' : 'p1';
    endGame(winnerSide);
  }

  /* ------------------------------ Render --------------------------------- */

  return (
    <div className="flex flex-col items-center gap-4" aria-label="Juego de Pong">
      <motion.canvas
        ref={canvasRef}
        width={800}
        height={500}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.3 }}
        className="w-full max-w-[800px] cursor-none rounded-lg"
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
    </div>
  );
}
