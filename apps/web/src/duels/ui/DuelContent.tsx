'use client';

import { useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import { CoinVertical, DiceFive, ArrowsDownUp } from '@phosphor-icons/react/dist/ssr';
import type { Icon } from '@phosphor-icons/react';
import { cn } from '@/shared/lib/cn';
import { validateGameId, validateTierId } from '@/shared/lib/validate-params';
import { useWallet } from '@/wallet/context/MockWalletProvider';
import { useMountEffect } from '@/shared/hooks/useMountEffect';
import { getTierById } from '@/matchmaking/data/mock-matchmaking';
import {
  RESOLVE_DURATION_MS,
  MOCK_OPPONENT_ADDRESS,
  generateMockSeed,
  generateMockResultFromSeed,
} from '@/duels/data/mock-duel';
import { getGame } from '@/games/registry';
import { DuelNav } from '@/duels/ui/DuelNav';
import { DuelContextPill } from '@/duels/ui/DuelContextPill';
import { ResolvingState } from '@/duels/ui/ResolvingState';
import { ResultState } from '@/duels/ui/ResultState';
import type { DuelPhase, DuelResult } from '@/duels/types';
import type { GameResult } from '@/games/types';

const GAME_ICONS: Record<number, Icon> = {
  0: CoinVertical,
  1: DiceFive,
  2: ArrowsDownUp,
};

// Fallback address used only when the wallet is not yet connected (mock mode only).
const FALLBACK_PLAYER_ADDRESS = '0x7a3F0000000000000000000000000000000000012';

const phaseVariants = {
  initial: { opacity: 0, y: 20 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -20 },
};

export function DuelContent() {
  const router = useRouter();
  const params = useSearchParams();
  const { address, balance } = useWallet();

  // Validate URL params — redirect to lobby on any invalid/missing value.
  const gameId = validateGameId(params.get('game'));
  const tierId = validateTierId(params.get('tier'));

  const gamePlugin = gameId !== null ? getGame(gameId) : undefined;
  const tier = tierId !== null ? getTierById(tierId) : undefined;
  const GameIcon = gameId !== null ? (GAME_ICONS[gameId] ?? CoinVertical) : CoinVertical;
  const playerAddress = address ?? FALLBACK_PLAYER_ADDRESS;

  const [phase, setPhase] = useState<DuelPhase>('resolving');
  const [result, setResult] = useState<DuelResult | null>(null);
  const [gameResult, setGameResult] = useState<GameResult | null>(null);

  // Redirect to lobby if params are invalid. Runs on mount before any timer fires.
  useMountEffect(() => {
    if (gameId === null || tierId === null) {
      router.replace('/lobby');
      return;
    }

    // @security In production, replace this entire block with an on-chain event listener
    // for `DuelResolved`. The seed MUST come from the blockchain — never client-generated.
    // generateMockSeed() is a development-only stub.
    const timer = setTimeout(() => {
      // Generate ONE seed used for BOTH the game result and the animation.
      // This prevents result/animation divergence that existed when each generated its own seed.
      const mockSeed = generateMockSeed();

      const resolved = gamePlugin
        ? gamePlugin.interpretResult(mockSeed, [playerAddress, MOCK_OPPONENT_ADDRESS])
        : null;

      const mockResult = generateMockResultFromSeed(
        mockSeed,
        resolved,
        gameId,
        tierId,
        playerAddress,
      );

      setResult(mockResult);

      if (resolved !== null) {
        setGameResult(resolved);
        setPhase('animating');
      } else {
        console.warn('[DuelContent] No plugin registered for gameId:', gameId);
        setPhase('result');
      }
    }, RESOLVE_DURATION_MS);

    return () => clearTimeout(timer);
  });

  function handleAnimationComplete() {
    setPhase('result');
  }

  function handlePlayAgain() {
    if (gameId === null || tierId === null) return;
    router.push(`/matchmaking?game=${gameId}&tier=${tierId}`);
  }

  // Return null while redirect is in-flight (gameId/tierId null branch).
  if (gameId === null || tierId === null) {
    return null;
  }

  const isWin = result?.outcome === 'win';
  const glowColor =
    phase === 'resolving'
      ? 'var(--matchmaking-glow-searching)'
      : isWin
        ? 'var(--duel-glow-win)'
        : 'var(--duel-glow-lose)';

  return (
    <div
      className={cn(
        'relative flex min-h-[100dvh] flex-col items-center',
        'bg-background px-6 pt-6 pb-12',
      )}
    >
      {/* Background radial glow */}
      <div
        className="pointer-events-none absolute left-1/2 top-[200px] -translate-x-1/2 transition-all duration-[800ms] ease-out"
        aria-hidden="true"
        style={{
          width: 680,
          height: 360,
          borderRadius: '50%',
          background: `radial-gradient(ellipse at center, ${glowColor} 0%, transparent 70%)`,
        }}
      />

      {/* Nav */}
      <div className="relative z-10 w-full max-w-[1392px]">
        <DuelNav balance={balance} />
      </div>

      {/* Context pill */}
      <div className="relative z-10 mt-8">
        <DuelContextPill
          gameName={gamePlugin?.name ?? 'Coin Flip'}
          GameIcon={GameIcon}
          phase={phase}
          outcome={result?.outcome}
          entryAmount={tier?.amount ?? '0.00'}
          prizeAmount={result?.prizeAmount}
          tierLabel={`Tier ${tierId + 1}`}
        />
      </div>

      {/* Phase content */}
      <div className="relative z-10 mt-12 flex w-full max-w-[1392px] flex-col items-center">
        {/*
          resolving + result phases use AnimatePresence for enter/exit transitions.
          The 'animating' phase is intentionally OUTSIDE AnimatePresence:
          AnimatePresence sets opacity:0 on enter, which per CSS spec forces
          transform-style:flat on all descendants, breaking the 3D coin flip.
        */}
        <AnimatePresence mode="wait">
          {phase === 'resolving' && (
            <motion.div
              key="resolving"
              variants={phaseVariants}
              initial="initial"
              animate="animate"
              exit="exit"
              transition={{ duration: 0.3 }}
              className="flex w-full flex-col items-center"
            >
              <ResolvingState
                playerAddress={playerAddress}
                opponentAddress={MOCK_OPPONENT_ADDRESS}
              />
            </motion.div>
          )}

          {phase === 'result' && result && (
            <motion.div
              key="result"
              variants={phaseVariants}
              initial="initial"
              animate="animate"
              exit="exit"
              transition={{ duration: 0.3 }}
              className="flex w-full flex-col items-center"
            >
              <ResultState
                result={result}
                playerAddress={playerAddress}
                opponentAddress={MOCK_OPPONENT_ADDRESS}
                onPlayAgain={handlePlayAgain}
              />
            </motion.div>
          )}
        </AnimatePresence>

        {/* Game animation — NO AnimatePresence, NO motion.div opacity wrapper.
            Mounts immediately when phase='animating' so the coin 3D context
            is fully established before any CSS animation fires. */}
        {phase === 'animating' && gamePlugin && gameResult && (
          <div className="flex w-full flex-col items-center">
            <gamePlugin.Animation result={gameResult} onComplete={handleAnimationComplete} />
          </div>
        )}
      </div>
    </div>
  );
}
