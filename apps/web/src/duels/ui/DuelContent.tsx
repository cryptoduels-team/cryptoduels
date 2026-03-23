'use client';

import { useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import { CoinVertical, DiceFive, ArrowsDownUp } from '@phosphor-icons/react';
import type { Icon } from '@phosphor-icons/react';
import { cn } from '@/shared/lib/cn';
import { useWallet } from '@/wallet/context/MockWalletProvider';
import { useMountEffect } from '@/shared/hooks/useMountEffect';
import { getGameById, getTierById } from '@/matchmaking/data/mock-matchmaking';
import {
  RESOLVE_DURATION_MS,
  MOCK_OPPONENT_ADDRESS,
  generateMockResult,
} from '@/duels/data/mock-duel';
import { DuelNav } from '@/duels/ui/DuelNav';
import { DuelContextPill } from '@/duels/ui/DuelContextPill';
import { ResolvingState } from '@/duels/ui/ResolvingState';
import { ResultState } from '@/duels/ui/ResultState';
import type { DuelPhase, DuelResult } from '@/duels/types';

const GAME_ICONS: Record<number, Icon> = {
  0: CoinVertical,
  1: DiceFive,
  2: ArrowsDownUp,
};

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

  const gameId = Number(params.get('game') ?? '0');
  const tierId = Number(params.get('tier') ?? '1');
  const game = getGameById(gameId);
  const tier = getTierById(tierId);
  const GameIcon = GAME_ICONS[gameId] ?? CoinVertical;
  const playerAddress = address ?? FALLBACK_PLAYER_ADDRESS;

  const [phase, setPhase] = useState<DuelPhase>('resolving');
  const [result, setResult] = useState<DuelResult | null>(null);

  // Sync with external system (mock VRF): transition after delay.
  // State mutation happens inside the timer callback — no effects watching phase.
  useMountEffect(() => {
    const timer = setTimeout(() => {
      const mockResult = generateMockResult(gameId, tierId);
      setResult(mockResult);
      setPhase('result');
    }, RESOLVE_DURATION_MS);

    return () => clearTimeout(timer);
  });

  function handlePlayAgain() {
    router.push(`/matchmaking?game=${gameId}&tier=${tierId}`);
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
          gameName={game?.name ?? 'Coin Flip'}
          GameIcon={GameIcon}
          phase={phase}
          outcome={result?.outcome}
          entryAmount={tier?.amount ?? '5.00'}
          prizeAmount={result?.prizeAmount}
          tierLabel={`Tier ${tierId + 1}`}
        />
      </div>

      {/* Phase content */}
      <div className="relative z-10 mt-12 flex w-full max-w-[1392px] flex-col items-center">
        <AnimatePresence mode="wait">
          {phase === 'resolving' ? (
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
          ) : result ? (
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
          ) : null}
        </AnimatePresence>
      </div>
    </div>
  );
}
