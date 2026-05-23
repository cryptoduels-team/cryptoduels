'use client';

import { AnimatePresence } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import { PongCanvas } from '@/games/pong/PongCanvas';
import { PongForfeitButton } from '@/games/pong/PongForfeitButton';
import type { PongState } from '@cryptoduels/shared/src/games/pong/physics';
import {
  BALL_SIZE,
  createInitialState,
  FIELD_HEIGHT,
  FIELD_WIDTH,
  PADDLE_HEIGHT,
  PADDLE_MARGIN,
  PADDLE_WIDTH,
  SERVE_PAUSE_MS,
} from '@cryptoduels/shared/src/games/pong/physics';
import { PongResultBadge } from '@/games/pong/PongResultBadge';
import { mapPongResult } from '@/games/pong/resolver';
import { usePongGameLoop } from '@/games/pong/usePongGameLoop';
import { usePongInput } from '@/games/pong/usePongInput';
import type { CanvasTokens } from '@/games/shared/canvas-tokens';
import type { GameResult } from '@/games/types';
import { useMountEffect } from '@/shared/hooks/useMountEffect';
import { IS_MOCK_MODE } from '@/shared/lib/env';

/** Lazily-loaded mock bot function — only imported when IS_MOCK_MODE is true. */
type BotTargetFn = (ballY: number, currentY: number, dtMs: number) => number;

/** 1 Hz throttle for screen-reader updates — fast enough to feel responsive,
 * slow enough to avoid speech-synthesis spam during continuous play. */
const A11Y_POLL_INTERVAL_MS = 1000;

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

  // Stable refs for props used inside closures (endGame, game loop). Updated
  // in a useEffect so we don't mutate during render (Rules of React + React
  // Compiler purity). The rAF loop reads `<ref>.current` after each commit, so
  // the post-commit timing is exactly what we need.
  const playerSideRef = useRef(playerSide);
  const playerAddressRef = useRef(playerAddress);
  const opponentAddressRef = useRef(opponentAddress);
  useEffect(() => {
    playerSideRef.current = playerSide;
    playerAddressRef.current = playerAddress;
    opponentAddressRef.current = opponentAddress;
  }, [playerSide, playerAddress, opponentAddress]);

  const [gameOver, setGameOver] = useState(false);
  // Kept in state purely so the result UI can read winner/loser fields after
  // game-over. The onGameOver callback fires directly from endGame() — no
  // useEffect-driven dispatch (react-doctor: no-prop-callback-in-effect).
  const [pendingResult, setPendingResult] = useState<GameResult | null>(null);
  const [confirmForfeit, setConfirmForfeit] = useState(false);

  // Snapshot of game state for screen readers. Polled at 1 Hz from the rAF-driven
  // stateRef so we never re-render the canvas-bearing component on every frame.
  // Mirrors the on-screen score, time remaining, and sudden-death flag in an
  // aria-live region — WCAG 2.2 SC 1.3.1 + 4.1.3 (canvas pixels are invisible
  // to assistive tech otherwise).
  const [a11ySnapshot, setA11ySnapshot] = useState({
    p1: 0,
    p2: 0,
    secondsLeft: 0,
    suddenDeath: false,
  });

  // Clean up forfeit confirmation timeout on unmount
  useMountEffect(() => {
    return () => {
      if (forfeitTimeoutRef.current) clearTimeout(forfeitTimeoutRef.current);
    };
  });

  // 1 Hz a11y poll — read stateRef and republish a snapshot for screen readers.
  // Throttled to once per second to avoid speech-synthesis spam and re-renders.
  useEffect(() => {
    const interval = setInterval(() => {
      const s = stateRef.current;
      if (gameOverRef.current) return;
      const secondsLeft = Math.max(0, Math.ceil(s.timeRemainingMs / 1000));
      const suddenDeath = secondsLeft === 0 && s.score.p1 === s.score.p2;
      setA11ySnapshot({ p1: s.score.p1, p2: s.score.p2, secondsLeft, suddenDeath });
    }, A11Y_POLL_INTERVAL_MS);
    return () => clearInterval(interval);
  }, []);

  // Lazily load mock bot in mock mode only — avoids assertMockMode() crash in production
  useEffect(() => {
    if (!IS_MOCK_MODE || botFnRef.current) return;
    import('@/games/pong/MockPongBot')
      .then((mod) => {
        botFnRef.current = mod.getBotTargetY;
      })
      .catch((err) => {
        // Without this catch the bot module silently never loads and the loop
        // falls back to perfect ball-tracking — the player can never score.
        // Log so a broken chunk / CSP / network issue is visible.
        console.error(
          JSON.stringify({
            action: 'pong:mock_bot_load_failed',
            error: err instanceof Error ? err.message : String(err),
          }),
        );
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

    const result = mapPongResult(winnerAddr, loserAddr, wScore, lScore);
    setPendingResult(result);

    // endGame() is invoked from rAF loop, click handler (forfeit), or WS
    // message — never during render. Calling onGameOver synchronously is
    // safe and removes the useEffect-driven sync that react-doctor flagged
    // as `no-prop-callback-in-effect`. resultSentRef preserves the
    // single-fire guarantee even if endGame somehow gets called twice.
    if (!resultSentRef.current) {
      resultSentRef.current = true;
      onGameOver(result);
    }
  }

  usePongInput({ canvasRef, mouseYRef, keysDownRef });

  usePongGameLoop({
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
  });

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

  return (
    <section className="flex flex-col items-center gap-4" aria-label="Juego de Pong">
      <PongCanvas canvasRef={canvasRef} />

      {/* Visually-hidden live region — mirrors score/timer for screen readers. */}
      <div
        className="sr-only"
        role="status"
        aria-live="polite"
        aria-atomic="true"
      >
        {gameOver
          ? null
          : a11ySnapshot.suddenDeath
            ? `Muerte súbita. Marcador ${a11ySnapshot.p1} a ${a11ySnapshot.p2}.`
            : `Marcador ${a11ySnapshot.p1} a ${a11ySnapshot.p2}. ${a11ySnapshot.secondsLeft} segundos.`}
      </div>

      <AnimatePresence mode="wait">
        {gameOver ? (
          <PongResultBadge pendingResult={pendingResult} playerAddress={playerAddress} />
        ) : (
          <PongForfeitButton confirmForfeit={confirmForfeit} onForfeit={handleForfeit} />
        )}
      </AnimatePresence>
    </section>
  );
}
