'use client';

// @security MOCK ONLY: Bot plays locally. For production duels use PongGameProduction.

import type { PongState } from '@cryptoduels/shared/games/pong/physics';
import {
  createInitialState,
  FIELD_HEIGHT,
  SERVE_PAUSE_MS,
} from '@cryptoduels/shared/games/pong/physics';
import { AnimatePresence } from 'motion/react';
import { useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { drawFrame } from '@/games/pong/drawFrame';
import { PongCanvas } from '@/games/pong/PongCanvas';
import { PongForfeitButton } from '@/games/pong/PongForfeitButton';
import { PongResultBadge } from '@/games/pong/PongResultBadge';
import { mapPongResult } from '@/games/pong/resolver';
import { usePongGameLoop } from '@/games/pong/usePongGameLoop';
import { usePongInput } from '@/games/pong/usePongInput';
import type { GameResult } from '@/games/types';
import { useMountEffect } from '@/shared/hooks/useMountEffect';
import { assertMockMode } from '@/shared/lib/env';

assertMockMode('PongGameMock');

/** Lazily-loaded mock bot function. */
type BotTargetFn = (ballY: number, currentY: number, dtMs: number) => number;

/** 1 Hz throttle for screen-reader updates. */
const A11Y_POLL_INTERVAL_MS = 1000;
/** ms the forfeit confirm button stays active before auto-dismissing. */
const FORFEIT_CONFIRM_TIMEOUT_MS = 3000;

interface PongGameMockProps {
  duelId: string;
  /** Mirrors PongGameProps: hex-literal addresses keep the mock a drop-in
   *  replacement for the production component in tests (native review
   *  advisory — mock type parity). */
  playerAddress: `0x${string}`;
  opponentAddress: `0x${string}`;
  playerSide: 'first' | 'second';
  onGameOver: (result: GameResult) => void;
}

export function PongGameMock({
  duelId: _duelId,
  playerAddress,
  opponentAddress,
  playerSide,
  onGameOver,
}: PongGameMockProps) {
  // A `?k=<scenario>` query means an E2E scenario is driving this mock. Two
  // behaviours get in the way of those runs, and both are neutralised here rather
  // than in production: the 3s auto-cancel reverts the armed forfeit before the
  // second click lands, and the bot plays to five points on wall-clock time, so it
  // finishes the match and the result screen removes the button under test. Both
  // are real product behaviour and stay intact for plain dev browsing of the mock.
  // `!= null` and the optional call are the guard: outside a Next router boundary
  // (unit tests, and any render before the router is ready) `useSearchParams()`
  // resolves to null, and an unguarded `.get` crashed the component.
  const isScenario = useSearchParams()?.get('k') != null;

  const canvasRef = useRef<HTMLCanvasElement>(null);
  // Lazy per-mount init (react-doctor rerender-lazy-ref-init): useState's
  // initializer runs exactly once per mount; useRef alone would re-call
  // createInitialState() on every render while keeping only the first value.
  const [initialState] = useState(createInitialState);
  const stateRef = useRef<PongState>(initialState);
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

  // Lazily load mock bot — avoids importing bot module in any non-mock bundle.
  useEffect(() => {
    if (botFnRef.current) return;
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
    // Swallow the loop's own endings (five points, time limit, sudden death)
    // during a scenario run, so the forfeit below stays the only way the match can
    // finish. The loop returns right after calling this either way, so the canvas
    // simply freezes while the controls stay live for the test to drive.
    endGame: isScenario ? () => {} : endGame,
  });

  function handleForfeit() {
    if (!confirmForfeit) {
      setConfirmForfeit(true);
      if (forfeitTimeoutRef.current) clearTimeout(forfeitTimeoutRef.current);
      if (!isScenario) {
        forfeitTimeoutRef.current = setTimeout(
          () => setConfirmForfeit(false),
          FORFEIT_CONFIRM_TIMEOUT_MS,
        );
      }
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
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {gameOver
          ? null
          : a11ySnapshot.suddenDeath
            ? `Muerte súbita. Marcador ${a11ySnapshot.p1} a ${a11ySnapshot.p2}.`
            : `Marcador ${a11ySnapshot.p1} a ${a11ySnapshot.p2}. ${a11ySnapshot.secondsLeft} segundos.`}
      </div>

      <AnimatePresence mode="wait">
        {gameOver ? (
          <PongResultBadge
            key="result"
            pendingResult={pendingResult}
            playerAddress={playerAddress}
          />
        ) : (
          <PongForfeitButton
            key="forfeit"
            confirmForfeit={confirmForfeit}
            onForfeit={handleForfeit}
          />
        )}
      </AnimatePresence>
    </section>
  );
}
