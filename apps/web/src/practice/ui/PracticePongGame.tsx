'use client';

import { AnimatePresence } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { getBotTargetY } from '@/games/pong/PongBot';
import { PongCanvas } from '@/games/pong/PongCanvas';
import { PongForfeitButton } from '@/games/pong/PongForfeitButton';
import {
  createInitialState,
  FIELD_HEIGHT,
  FIELD_WIDTH,
  BALL_SIZE,
  PADDLE_HEIGHT,
  PADDLE_MARGIN,
  PADDLE_WIDTH,
  SERVE_PAUSE_MS,
} from '@cryptoduels/shared/src/games/pong/physics';
import type { PongState } from '@cryptoduels/shared/src/games/pong/physics';
import { PongResultBadge } from '@/games/pong/PongResultBadge';
import { mapPongResult } from '@/games/pong/resolver';
import { usePongGameLoop } from '@/games/pong/usePongGameLoop';
import { usePongInput } from '@/games/pong/usePongInput';
import type { CanvasTokens } from '@/games/shared/canvas-tokens';
import { useMountEffect } from '@/shared/hooks/useMountEffect';
import type { PracticeResult } from '@/practice/types';

/** 1 Hz throttle for screen-reader updates. */
const A11Y_POLL_INTERVAL_MS = 1000;

interface PracticePongGameProps {
  onGameOver: (result: PracticeResult) => void;
}

/**
 * Pong game for practice mode.
 *
 * Differences from PongGame (production):
 *  - Imports PongBot directly (no IS_MOCK_MODE guard, no dynamic import).
 *  - No WebSocket dependency.
 *  - Synthetic player addresses.
 *  - Player always plays as left paddle (p1 = 'first').
 */
const PLAYER_ADDRESS = 'practice-player';
const BOT_ADDRESS = 'practice-machine';
const PLAYER_SIDE = 'first' as const;

function drawFrame(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  s: PongState,
  tokens: CanvasTokens,
): void {
  const sx = width / FIELD_WIDTH;
  const sy = height / FIELD_HEIGHT;

  ctx.fillStyle = tokens.background;
  ctx.fillRect(0, 0, width, height);

  ctx.strokeStyle = tokens.surfaceElevated;
  ctx.setLineDash([8 * sy, 8 * sy]);
  ctx.lineWidth = 2 * sx;
  ctx.beginPath();
  ctx.moveTo(width / 2, 0);
  ctx.lineTo(width / 2, height);
  ctx.stroke();
  ctx.setLineDash([]);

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

  ctx.fillStyle = tokens.accent;
  ctx.beginPath();
  ctx.arc(s.ball.x * sx, s.ball.y * sy, (BALL_SIZE / 2) * sx, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = tokens.accent;
  ctx.font = `bold ${32 * sx}px monospace`;
  ctx.textAlign = 'center';
  ctx.fillText(String(s.score.p1), width * 0.35, 40 * sy);
  ctx.fillText(String(s.score.p2), width * 0.65, 40 * sy);

  const secs = Math.max(0, Math.ceil(s.timeRemainingMs / 1000));
  ctx.fillStyle = secs <= 10 ? tokens.danger : tokens.textDimmed;
  ctx.font = `${16 * sx}px monospace`;
  ctx.fillText(`${secs}s`, width / 2, 25 * sy);

  if (secs === 0 && s.score.p1 === s.score.p2) {
    ctx.fillStyle = tokens.danger;
    ctx.font = `bold ${12 * sx}px sans-serif`;
    ctx.fillText('Muerte súbita', width / 2, 42 * sy);
  }

  if (s.serving) {
    ctx.fillStyle = tokens.textDimmed;
    ctx.font = `${14 * sx}px sans-serif`;
    ctx.fillText('Sirviendo...', width / 2, height / 2 + 30 * sy);
  }
}

export function PracticePongGame({ onGameOver }: PracticePongGameProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stateRef = useRef(createInitialState());
  const mouseYRef = useRef(FIELD_HEIGHT / 2);
  const keysDownRef = useRef(new Set<string>());
  const serveTimerRef = useRef(SERVE_PAUSE_MS);
  const gameOverRef = useRef(false);
  const resultSentRef = useRef(false);
  const forfeitTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Practice mode always uses PongBot directly (no dynamic import / mock guard needed)
  const botFnRef = useRef<typeof getBotTargetY>(getBotTargetY);

  const [gameOver, setGameOver] = useState(false);
  const [pendingResult, setPendingResult] = useState<ReturnType<typeof mapPongResult> | null>(null);
  const [confirmForfeit, setConfirmForfeit] = useState(false);
  const [a11ySnapshot, setA11ySnapshot] = useState({
    p1: 0,
    p2: 0,
    secondsLeft: 0,
    suddenDeath: false,
  });

  useMountEffect(() => {
    return () => {
      if (forfeitTimeoutRef.current) clearTimeout(forfeitTimeoutRef.current);
    };
  });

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

  function endGame(winner: 'p1' | 'p2') {
    if (gameOverRef.current) return;
    gameOverRef.current = true;
    setGameOver(true);

    const s = stateRef.current;
    const p1Addr = PLAYER_SIDE === 'first' ? PLAYER_ADDRESS : BOT_ADDRESS;
    const p2Addr = PLAYER_SIDE === 'first' ? BOT_ADDRESS : PLAYER_ADDRESS;
    const winnerAddr = winner === 'p1' ? p1Addr : p2Addr;
    const loserAddr = winner === 'p1' ? p2Addr : p1Addr;
    const wScore = winner === 'p1' ? s.score.p1 : s.score.p2;
    const lScore = winner === 'p1' ? s.score.p2 : s.score.p1;

    const result = mapPongResult(winnerAddr, loserAddr, wScore, lScore);
    setPendingResult(result);

    if (!resultSentRef.current) {
      resultSentRef.current = true;
      const practiceResult: PracticeResult = {
        outcome: winnerAddr === PLAYER_ADDRESS ? 'win' : 'loss',
        playerResult: String(PLAYER_SIDE === 'first' ? s.score.p1 : s.score.p2),
        opponentResult: String(PLAYER_SIDE === 'first' ? s.score.p2 : s.score.p1),
      };
      onGameOver(practiceResult);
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
    playerSide: PLAYER_SIDE,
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
    endGame('p2'); // forfeit → bot wins
  }

  return (
    <section className="flex flex-col items-center gap-4" aria-label="Juego de Pong">
      <PongCanvas canvasRef={canvasRef} />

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
          <PongResultBadge pendingResult={pendingResult} playerAddress={PLAYER_ADDRESS} />
        ) : (
          <PongForfeitButton confirmForfeit={confirmForfeit} onForfeit={handleForfeit} />
        )}
      </AnimatePresence>
    </section>
  );
}
