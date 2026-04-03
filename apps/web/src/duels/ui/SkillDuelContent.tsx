'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import { cn } from '@/shared/lib/cn';
import { cryptoRandomByte } from '@/shared/lib/random';
import { useWallet } from '@/wallet/context/WalletContext';
import { useWakeLock } from '@/shared/hooks/useWakeLock';
import { getTierById } from '@/matchmaking/data/matchmaking-data';
import { MOCK_PLAYER_ADDRESS, MOCK_OPPONENT_ADDRESS } from '@/duels/data/duel-constants';
import { getGameIcon } from '@/games/registry';
import ErrorBoundary from '@/shared/ui/ErrorBoundary';
import { DuelNav } from '@/duels/ui/DuelNav';
import { DuelContextPill } from '@/duels/ui/DuelContextPill';
import { ResultState } from '@/duels/ui/ResultState';
import type { DuelResult } from '@/duels/types';
import type { GameResult } from '@/games/types';
import type { GamePlugin } from '@/games/types';
import { phaseVariants } from '@/duels/lib/phase-variants';

type SkillPhase = 'playing' | 'result';

function getGlowColor(phase: SkillPhase, isWin: boolean): string {
  if (phase === 'playing') return 'var(--matchmaking-glow-searching)';
  return isWin ? 'var(--duel-glow-win)' : 'var(--duel-glow-lose)';
}

interface SkillDuelContentProps {
  gamePlugin: GamePlugin & { resolutionMode: 'skill' };
  gameId: number;
  tierId: number;
}

/**
 * Skill game equivalent of DuelContent.
 *
 * For MOCK mode: immediately starts the game (no WS "game_start" wait).
 * The GameComponent (e.g. ChessGame) calls `onGameOver(result)` when finished,
 * and this component transitions to the ResultState.
 */
export function SkillDuelContent({ gamePlugin, gameId, tierId }: SkillDuelContentProps) {
  const router = useRouter();
  const { address, balance } = useWallet();

  const tier = getTierById(tierId);
  const GameIcon = getGameIcon(gameId);
  // Safe cast: useWallet().address is always 0x-prefixed hex or null (Wagmi v2 contract)
  const playerAddress: `0x${string}` = (address as `0x${string}` | null) ?? MOCK_PLAYER_ADDRESS;

  const [phase, setPhase] = useState<SkillPhase>('playing');
  const [gameResult, setGameResult] = useState<GameResult | null>(null);
  const [duelResult, setDuelResult] = useState<DuelResult | null>(null);

  // Mock side assignment — crypto-secure random
  const [playerSide] = useState<'first' | 'second'>(() => {
    return cryptoRandomByte() % 2 === 0 ? 'first' : 'second';
  });

  useWakeLock(phase !== 'result');

  // @security MOCK ONLY: In production, DuelResult comes from the on-chain
  // resolveSkillDuel event, not from client-side construction.
  function handleGameOver(result: GameResult) {
    setGameResult(result);

    // Build DuelResult from GameResult
    const outcome = result.isTie
      ? 'lose'
      : result.winnerId === playerAddress
        ? 'win'
        : 'lose';

    // Map winner/loser display to player/opponent based on who won.
    // winnerDisplay = winner's value, loserDisplay = loser's value.
    // If the player won, playerResult = winnerDisplay; if lost, playerResult = loserDisplay.
    const playerDisplay = outcome === 'win' ? result.winnerDisplay : result.loserDisplay;
    const opponentDisplay = outcome === 'win' ? result.loserDisplay : result.winnerDisplay;

    const builtResult: DuelResult = {
      outcome,
      playerResult: playerDisplay,
      opponentResult: opponentDisplay,
      prizeAmount: tier?.prizePool ?? '0.00',
      entryAmount: tier?.amount ?? '0.00',
      feeAmount: tier?.fee ?? '0.00',
      txHash: '', // no real tx in mock
    };

    setDuelResult(builtResult);
    setPhase('result');
  }

  function handlePlayAgain() {
    router.push(`/matchmaking?game=${gameId}&tier=${tierId}`);
  }

  const isWin = duelResult?.outcome === 'win';
  const glowColor = getGlowColor(phase, isWin);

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

      {/* Nav — hide balance during active gameplay to avoid spoiling the outcome */}
      <div className="relative z-10 w-full max-w-[1392px]">
        <DuelNav balance={balance} hideBalance={phase === 'playing'} />
      </div>

      {/* Context pill */}
      <div className="relative z-10 mt-8">
        <DuelContextPill
          gameName={gamePlugin.name}
          GameIcon={GameIcon}
          phase={phase === 'playing' ? 'resolving' : 'result'}
          outcome={duelResult?.outcome}
          entryAmount={tier?.amount ?? '0.00'}
          prizeAmount={duelResult?.prizeAmount}
          tierLabel={`Tier ${tierId}`}
        />
      </div>

      {/* Phase content */}
      <div
        className="relative z-10 mt-12 flex w-full max-w-[1392px] flex-col items-center"
        aria-live="polite"
      >
        <AnimatePresence mode="wait">
          {phase === 'playing' && (
            <motion.div
              key="playing"
              variants={phaseVariants}
              initial="initial"
              animate="animate"
              exit="exit"
              transition={{ duration: 0.3 }}
              className="flex w-full flex-col items-center"
            >
              <ErrorBoundary title="Error en el juego">
                <gamePlugin.GameComponent
                  duelId={`mock-${gameId}-${tierId}`}
                  playerAddress={playerAddress}
                  opponentAddress={MOCK_OPPONENT_ADDRESS}
                  playerSide={playerSide}
                  onGameOver={handleGameOver}
                />
              </ErrorBoundary>
            </motion.div>
          )}

          {phase === 'result' && duelResult && (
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
                result={duelResult}
                playerAddress={playerAddress}
                opponentAddress={MOCK_OPPONENT_ADDRESS}
                onPlayAgain={handlePlayAgain}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
