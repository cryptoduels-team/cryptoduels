'use client';

import { AnimatePresence, m } from 'motion/react';
// ADR-2: leaf for production mode — always a full component tree, never a conditional hook.
// @security onGameOver result is informational; authoritative settlement is on-chain.
import { useRef, useState } from 'react';
import { PongCanvas } from '@/games/pong/PongCanvas';
import { PongDisconnectBanner } from '@/games/pong/PongDisconnectBanner';
import { PongForfeitButton } from '@/games/pong/PongForfeitButton';
import { PongResultBadge } from '@/games/pong/PongResultBadge';
import { usePongInput } from '@/games/pong/usePongInput';
import { usePongProductionState } from '@/games/pong/usePongProductionState';
import type { GameResult } from '@/games/types';
import { useMountEffect } from '@/shared/hooks/useMountEffect';
import { spring } from '@/shared/lib/motion';

/** ms the forfeit confirm button stays active before auto-dismissing. */
const FORFEIT_CONFIRM_TIMEOUT_MS = 3000;

export interface PongGameProductionProps {
  duelId: string;
  playerAddress: `0x${string}`;
  opponentAddress: `0x${string}`;
  playerSide: 'first' | 'second';
  onGameOver: (result: GameResult) => void;
}

/** Production Pong — server-authoritative rendering with client-side prediction. */
export function PongGameProduction({
  duelId,
  playerAddress,
  opponentAddress,
  playerSide,
  onGameOver,
}: PongGameProductionProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const keysDownRef = useRef(new Set<string>());
  const [confirmForfeit, setConfirmForfeit] = useState(false);
  const [gameOver, setGameOver] = useState(false);
  const [pendingResult, setPendingResult] = useState<GameResult | null>(null);
  const forfeitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // @security: optimistic result from WS — authoritative settlement is on-chain.
  // apps/web/src/duels/DuelPage.tsx verifies DuelResolved event before releasing funds.
  function handleGameOver(result: GameResult) {
    setGameOver(true);
    setPendingResult(result);
    onGameOver(result);
  }

  const { mouseYRef, onPaddleTarget, onResign } = usePongProductionState({
    canvasRef,
    keysDownRef,
    duelId,
    playerAddress,
    opponentAddress,
    playerSide,
    onGameOver: handleGameOver,
  });

  // Wire input — mutations land on mouseYRef + keysDownRef; onPaddleTarget
  // triggers the 30Hz throttled dispatch to the server in production mode.
  usePongInput({ canvasRef, mouseYRef, keysDownRef, onPaddleTarget });

  // R2 review: clear the forfeit confirmation timer on unmount (parity with
  // PongGameMock's useMountEffect cleanup) so a mid-forfeit navigation cannot
  // fire setConfirmForfeit on an unmounted component.
  useMountEffect(() => {
    return () => {
      if (forfeitTimerRef.current) clearTimeout(forfeitTimerRef.current);
    };
  });

  function handleForfeit() {
    if (!confirmForfeit) {
      setConfirmForfeit(true);
      if (forfeitTimerRef.current) clearTimeout(forfeitTimerRef.current);
      forfeitTimerRef.current = setTimeout(
        () => setConfirmForfeit(false),
        FORFEIT_CONFIRM_TIMEOUT_MS,
      );
      return;
    }
    if (forfeitTimerRef.current) clearTimeout(forfeitTimerRef.current);
    setConfirmForfeit(false);
    onResign();
  }

  return (
    <m.section
      className="flex flex-col items-center gap-4"
      aria-label="Juego de Pong"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={spring.smooth}
    >
      <PongCanvas canvasRef={canvasRef} />

      <PongDisconnectBanner />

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
    </m.section>
  );
}
