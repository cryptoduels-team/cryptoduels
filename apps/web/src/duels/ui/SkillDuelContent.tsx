'use client';

import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import { cn } from '@/shared/lib/cn';
import { cryptoRandomByte } from '@/shared/lib/random';
import { IS_MOCK_MODE } from '@/shared/lib/env';
import { useWallet } from '@/wallet/context/WalletContext';
import { useWakeLock } from '@/shared/hooks/useWakeLock';
import { useMountEffect } from '@/shared/hooks/useMountEffect';
import { getTierById } from '@/matchmaking/data/matchmaking-data';
import { MOCK_PLAYER_ADDRESS, MOCK_OPPONENT_ADDRESS } from '@/duels/data/duel-constants';
import { getGameIcon } from '@/games/registry';
import ErrorBoundary from '@/shared/ui/ErrorBoundary';
import { DuelNav } from '@/duels/ui/DuelNav';
import { DuelContextPill } from '@/duels/ui/DuelContextPill';
import { ResultState } from '@/duels/ui/ResultState';
import type { DuelOutcome, DuelResult } from '@/duels/types';
import type { GameResult } from '@/games/types';
import type { GamePlugin } from '@/games/types';
import { phaseVariants } from '@/duels/lib/phase-variants';
import { useWsContext } from '@/ws/WebSocketProvider';

type SkillPhase = 'waiting' | 'playing' | 'result';

function getGlowColor(phase: SkillPhase, outcome?: DuelOutcome): string {
  if (phase === 'waiting' || phase === 'playing') return 'var(--matchmaking-glow-searching)';
  if (outcome === 'win') return 'var(--duel-glow-win)';
  if (outcome === 'draw') return 'var(--duel-glow-draw)';
  return 'var(--duel-glow-lose)';
}

interface SkillDuelContentProps {
  gamePlugin: GamePlugin & { resolutionMode: 'skill' };
  gameId: number;
  tierId: number;
  /** Production-mode props from WS context */
  wsDuelId?: string;
  wsOpponent?: `0x${string}`;
}

/**
 * Skill game equivalent of DuelContent.
 *
 * Two modes:
 * - MOCK: immediately starts with local bot, random side assignment.
 * - PRODUCTION: waits for chess:game_start from WS to get color + opponent,
 *   then starts the GameComponent with server-assigned values.
 */
export function SkillDuelContent({
  gamePlugin,
  gameId,
  tierId,
  wsDuelId,
  wsOpponent,
}: SkillDuelContentProps) {
  const router = useRouter();
  const { address, balance } = useWallet();

  const tier = getTierById(tierId);
  const GameIcon = getGameIcon(gameId);
  const playerAddress: `0x${string}` = (address as `0x${string}` | null) ?? MOCK_PLAYER_ADDRESS;

  // In mock mode, start playing immediately. In production, wait for chess:game_start.
  const [phase, setPhase] = useState<SkillPhase>(IS_MOCK_MODE ? 'playing' : 'waiting');
  const [gameResult, setGameResult] = useState<GameResult | null>(null);
  const [duelResult, setDuelResult] = useState<DuelResult | null>(null);

  // Side and opponent — set from WS in production, random in mock
  const [playerSide, setPlayerSide] = useState<'first' | 'second'>(() => {
    if (IS_MOCK_MODE) return cryptoRandomByte() % 2 === 0 ? 'first' : 'second';
    return 'first'; // will be overwritten by chess:game_start
  });
  const [opponentAddr, setOpponentAddr] = useState<`0x${string}`>(
    IS_MOCK_MODE ? MOCK_OPPONENT_ADDRESS : (wsOpponent ?? MOCK_OPPONENT_ADDRESS),
  );
  const [activeDuelId, setActiveDuelId] = useState(
    IS_MOCK_MODE ? `mock-${gameId}-${tierId}` : (wsDuelId ?? ''),
  );

  useWakeLock(phase !== 'result');

  // Fix 2: If chess:game_start arrived before this component mounted (race condition),
  // consume the buffered payload immediately and skip the 'waiting' phase.
  const ws = useWsContext();
  const consumedPendingRef = useRef(false);
  useMountEffect(() => {
    if (IS_MOCK_MODE || consumedPendingRef.current) return;
    if (ws.pendingGameStart) {
      consumedPendingRef.current = true;
      const pg = ws.pendingGameStart;
      setActiveDuelId(pg.duelId);
      setPlayerSide(pg.color === 'white' ? 'first' : 'second');
      setOpponentAddr(pg.opponentAddress);
      setPhase('playing');
      ws.dispatch({ type: 'CLEAR_PENDING_GAME_START' });
    }
  });

  // @security MOCK ONLY: In production, DuelResult comes from the on-chain
  // resolveSkillDuel event, not from client-side construction.
  function handleGameOver(result: GameResult) {
    setGameResult(result);

    // Build DuelResult from GameResult
    const outcome: DuelOutcome = result.isTie
      ? 'draw'
      : result.winnerId === playerAddress
        ? 'win'
        : 'lose';

    const playerDisplay = outcome === 'draw'
      ? result.winnerDisplay
      : outcome === 'win' ? result.winnerDisplay : result.loserDisplay;
    const opponentDisplay = outcome === 'draw'
      ? result.loserDisplay
      : outcome === 'win' ? result.loserDisplay : result.winnerDisplay;

    const builtResult: DuelResult = {
      outcome,
      playerResult: playerDisplay,
      opponentResult: opponentDisplay,
      prizeAmount: tier?.prizePool ?? '0.00',
      entryAmount: tier?.amount ?? '0.00',
      feeAmount: tier?.fee ?? '0.00',
      txHash: '', // no real tx yet — on-chain confirmation comes later
    };

    setDuelResult(builtResult);
    setPhase('result');
  }

  function handlePlayAgain() {
    ws.dispatch({ type: 'RESET_MATCH' });
    ws.send({ type: 'queue:leave' });
    router.push(`/matchmaking?game=${gameId}&tier=${tierId}`);
  }

  const glowColor = getGlowColor(phase, duelResult?.outcome);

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
          phase={phase === 'playing' ? 'resolving' : phase === 'waiting' ? 'resolving' : 'result'}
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
          {phase === 'waiting' && (
            <motion.div
              key="waiting"
              variants={phaseVariants}
              initial="initial"
              animate="animate"
              exit="exit"
              transition={{ duration: 0.3 }}
              className="flex w-full flex-col items-center gap-4"
            >
              <motion.p
                animate={{ opacity: [0.5, 1, 0.5] }}
                transition={{ duration: 2, repeat: Infinity, ease: 'easeInOut' }}
                className="text-sm text-text-muted"
              >
                Esperando al oponente...
              </motion.p>
            </motion.div>
          )}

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
                  duelId={activeDuelId}
                  playerAddress={playerAddress}
                  opponentAddress={opponentAddr}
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
                opponentAddress={opponentAddr}
                onPlayAgain={handlePlayAgain}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Production: listen for chess:game_start to transition from waiting → playing */}
      {!IS_MOCK_MODE && phase === 'waiting' && (
        <ChessGameStartListener
          onGameStart={(dId, color, opponent) => {
            setActiveDuelId(dId);
            setPlayerSide(color === 'white' ? 'first' : 'second');
            setOpponentAddr(opponent);
            setPhase('playing');
          }}
        />
      )}
    </div>
  );
}

/**
 * Invisible component that subscribes to WS messages and listens for chess:game_start.
 * Separated to avoid hook rules issues — it only mounts when phase === 'waiting'.
 */
function ChessGameStartListener({
  onGameStart,
}: {
  onGameStart: (duelId: string, color: 'white' | 'black', opponent: `0x${string}`) => void;
}) {
  const { subscribe } = useWsContext();
  const calledRef = useRef(false);

  useEffect(() => {
    const unsubscribe = subscribe((msg) => {
      if (calledRef.current) return;
      if (msg.type === 'chess:game_start') {
        calledRef.current = true;
        onGameStart(
          msg.payload.duelId,
          msg.payload.color,
          msg.payload.opponentAddress,
        );
      }
    });
    return unsubscribe;
  }, [subscribe, onGameStart]);

  return null;
}

