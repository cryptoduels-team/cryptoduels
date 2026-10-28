'use client';

import { AnimatePresence, m } from 'motion/react';
// ADR-2: leaf for production mode — always a full component tree, never a conditional hook.
// @security onGameOver result is informational; authoritative settlement is on-chain.
import { useRef, useState } from 'react';
import { PongCanvas } from '@/games/pong/PongCanvas';
import { PongDisconnectBanner } from '@/games/pong/PongDisconnectBanner';
import { PongResultBadge } from '@/games/pong/PongResultBadge';
import { usePongInput } from '@/games/pong/usePongInput';
import { usePongProductionState } from '@/games/pong/usePongProductionState';
import type { GameResult } from '@/games/types';
import { spring } from '@/shared/lib/motion';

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
  const [gameOver, setGameOver] = useState(false);
  const [pendingResult, setPendingResult] = useState<GameResult | null>(null);

  // @security: optimistic result from WS — authoritative settlement is on-chain.
  // apps/web/src/duels/DuelPage.tsx verifies DuelResolved event before releasing funds.
  function handleGameOver(result: GameResult) {
    setGameOver(true);
    setPendingResult(result);
    onGameOver(result);
  }

  const { mouseYRef, onPaddleTarget } = usePongProductionState({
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
        {gameOver && (
          <PongResultBadge
            key="result"
            pendingResult={pendingResult}
            playerAddress={playerAddress}
          />
        )}
      </AnimatePresence>
    </m.section>
  );
}
