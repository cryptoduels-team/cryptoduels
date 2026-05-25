'use client';

import { AnimatePresence, m } from 'motion/react';
import { useRouter } from 'next/navigation';
import { useEffect, useReducer, useRef } from 'react';
import { MOCK_OPPONENT_ADDRESS, MOCK_PLAYER_ADDRESS } from '@/duels/data/duel-constants';
import { phaseVariants } from '@/duels/lib/phase-variants';
import type { DuelOutcome, DuelResult } from '@/duels/types';
import { DuelContextPill } from '@/duels/ui/DuelContextPill';
import { DuelNav } from '@/duels/ui/DuelNav';
import { ResultState } from '@/duels/ui/ResultState';
import {
  initialSkillDuelState,
  type SkillPhase,
  skillDuelReducer,
} from '@/duels/ui/skill-duel-reducer';
import { getGameIcon } from '@/games/registry';
import type { GamePlugin, GameResult } from '@/games/types';
import { getTierById } from '@/matchmaking/data/matchmaking-data';
import { useMountEffect } from '@/shared/hooks/useMountEffect';
import { useWakeLock } from '@/shared/hooks/useWakeLock';
import { cn } from '@/shared/lib/cn';
import { IS_MOCK_MODE } from '@/shared/lib/env';
import { cryptoRandomByte } from '@/shared/lib/random';
import ErrorBoundary from '@/shared/ui/ErrorBoundary';
import { useWallet } from '@/wallet/context/WalletContext';
import { useWsContext } from '@/ws/WebSocketProvider';

const PROD_ADDRESS_SENTINEL = '0x0000000000000000000000000000000000000000' as const;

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
  const { push } = useRouter();
  const { address, balance } = useWallet();

  const tier = getTierById(tierId);
  const GameIcon = getGameIcon(gameId);

  // Address resolution: in MOCK mode use bench MOCK_PLAYER_ADDRESS; in production
  // require a connected wallet — the parent route already gates this, so a missing
  // `address` here is a precondition violation and we fall to the zero-address
  // sentinel (visible to QA) rather than mock data to avoid mock-leak in prod paths.
  // @security mock fallback ONLY when IS_MOCK_MODE is true.
  const playerAddress: `0x${string}` =
    address ?? (IS_MOCK_MODE ? MOCK_PLAYER_ADDRESS : PROD_ADDRESS_SENTINEL);

  // Side and opponent — set from WS in production, random in mock.
  // @security opponent fallback in production is the zero-address sentinel, NOT
  // mock data. chess:game_start will overwrite it within milliseconds of mount.
  // `useReducer(reducer, initArg, init)` runs `init` ONCE on mount. This
  // confines the `cryptoRandomByte()` call (mock mode only) to a single
  // execution instead of evaluating it on every render via an inline ternary.
  const [state, dispatch] = useReducer(
    skillDuelReducer,
    { gameId, tierId, wsDuelId, wsOpponent },
    ({ gameId: gid, tierId: tid, wsDuelId: wd, wsOpponent: wo }) =>
      IS_MOCK_MODE
        ? initialSkillDuelState({
            isMockMode: true,
            gameId: gid,
            tierId: tid,
            mockOpponentAddress: MOCK_OPPONENT_ADDRESS,
            mockPlayerSide: cryptoRandomByte() % 2 === 0 ? 'first' : 'second',
          })
        : initialSkillDuelState({
            isMockMode: false,
            wsDuelId: wd,
            wsOpponent: wo,
            prodSentinel: PROD_ADDRESS_SENTINEL,
          }),
  );
  const { phase, duelResult, playerSide, opponentAddr, activeDuelId } = state;

  useWakeLock(phase !== 'result');

  // If game_start arrived before this component mounted (race condition on navigation),
  // consume the buffered payload immediately and skip the 'waiting' phase.
  const ws = useWsContext();
  const consumedPendingRef = useRef(false);
  useMountEffect(() => {
    if (IS_MOCK_MODE || consumedPendingRef.current) return;

    // Chess: consume buffered chess:game_start (pendingGameStart).
    if (gameId === 3 && ws.pendingGameStart) {
      consumedPendingRef.current = true;
      const pg = ws.pendingGameStart;
      dispatch({
        type: 'GAME_STARTED',
        gameType: 'chess',
        duelId: pg.duelId,
        color: pg.color,
        opponentAddress: pg.opponentAddress,
      });
      ws.dispatch({ type: 'CLEAR_PENDING_GAME_START' });
      return;
    }

    // @security Phase transition from buffered pong:game_start: worker is
    // authoritative — client only reflects the server's pong:game_start signal.
    // pendingPongGameStart is NOT cleared here; usePongProductionState reads it
    // on mount (inner hook only mounts after phase transitions to 'playing') to
    // initialise the predictor and rAF loop.
    if (gameId === 4 && ws.pendingPongGameStart) {
      consumedPendingRef.current = true;
      const pg = ws.pendingPongGameStart;
      dispatch({
        type: 'GAME_STARTED',
        gameType: 'pong',
        duelId: pg.duelId,
        side: pg.side,
        opponentAddress: pg.opponentAddress,
      });
      // Do NOT clear pendingPongGameStart here — usePongProductionState reads it
      // on mount to initialise the predictor. Cleared there after consumption.
    }
  });

  // @security MOCK ONLY: In production, DuelResult comes from the on-chain
  // resolveSkillDuel event, not from client-side construction.
  // @security Sentinel guard (R1 cross-model finding #1): if playerAddress is
  // the PROD_ADDRESS_SENTINEL (precondition violation: address null in prod),
  // a result.winnerId === SENTINEL would render a fake "win" client-side. Refuse
  // to compute outcome — the on-chain resolver remains authoritative regardless.
  function handleGameOver(result: GameResult) {
    if (playerAddress === PROD_ADDRESS_SENTINEL) {
      console.error(
        JSON.stringify({
          action: 'skill_duel:sentinel_outcome_skipped',
          reason: 'playerAddress_is_sentinel_precondition_violation',
          gameId,
          tierId,
        }),
      );
      return;
    }

    // Build DuelResult from GameResult
    const outcome: DuelOutcome = result.isTie
      ? 'draw'
      : result.winnerId === playerAddress
        ? 'win'
        : 'lose';

    const playerDisplay =
      outcome === 'draw'
        ? result.winnerDisplay
        : outcome === 'win'
          ? result.winnerDisplay
          : result.loserDisplay;
    const opponentDisplay =
      outcome === 'draw'
        ? result.loserDisplay
        : outcome === 'win'
          ? result.loserDisplay
          : result.winnerDisplay;

    const builtResult: DuelResult = {
      outcome,
      playerResult: playerDisplay,
      opponentResult: opponentDisplay,
      prizeAmount: tier?.prizePool ?? '0.00',
      entryAmount: tier?.amount ?? '0.00',
      feeAmount: tier?.fee ?? '0.00',
      txHash: '', // no real tx yet — on-chain confirmation comes later
    };

    dispatch({ type: 'GAME_FINISHED', duelResult: builtResult });
  }

  function handlePlayAgain() {
    ws.dispatch({ type: 'RESET_MATCH' });
    ws.send({ type: 'queue:leave' });
    push(`/matchmaking?game=${gameId}&tier=${tierId}`);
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
          phase={phase === 'result' ? 'result' : 'resolving'}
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
            <m.div
              key="waiting"
              variants={phaseVariants}
              initial="initial"
              animate="animate"
              exit="exit"
              transition={{ duration: 0.3 }}
              className="flex w-full flex-col items-center gap-4"
            >
              <m.p
                animate={{ opacity: [0.5, 1, 0.5] }}
                transition={{ duration: 2, repeat: Infinity, ease: 'easeInOut' }}
                className="text-sm text-text-muted"
              >
                Esperando al oponente…
              </m.p>
            </m.div>
          )}

          {phase === 'playing' && (
            <m.div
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
            </m.div>
          )}

          {phase === 'result' && duelResult && (
            <m.div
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
            </m.div>
          )}
        </AnimatePresence>
      </div>

      {/* Production: listen for game_start to transition from waiting → playing.
          Gated by gameId so only the relevant listener subscribes. */}
      {!IS_MOCK_MODE && phase === 'waiting' && gameId === 3 && (
        <ChessGameStartListener
          onGameStart={(dId, color, opponent) => {
            dispatch({
              type: 'GAME_STARTED',
              gameType: 'chess',
              duelId: dId,
              color,
              opponentAddress: opponent,
            });
          }}
        />
      )}
      {/* @security Pong: outer listener transitions phase waiting → playing when
          pong:game_start arrives live (i.e. component was mounted before the server
          message). Worker is authoritative; client only reflects the WS signal. */}
      {!IS_MOCK_MODE && phase === 'waiting' && gameId === 4 && (
        <PongGameStartListener
          onGameStart={(dId, side, opponent) => {
            dispatch({
              type: 'GAME_STARTED',
              gameType: 'pong',
              duelId: dId,
              side,
              opponentAddress: opponent,
            });
            // Do NOT clear pendingPongGameStart — usePongProductionState reads it
            // on mount to initialise the predictor. Cleared there after consumption.
          }}
        />
      )}
    </div>
  );
}

/** Listens for chess:game_start via WS subscription. Only mounts at phase=waiting, gameId=3. */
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
        onGameStart(msg.payload.duelId, msg.payload.color, msg.payload.opponentAddress);
      }
    });
    return unsubscribe;
  }, [subscribe, onGameStart]);

  return null;
}

/**
 * Invisible component that listens for pong:game_start via WS subscription (live-arrival path).
 * Buffered path (message arrived before mount) is handled by the useMountEffect above.
 * Only mounts when phase === 'waiting' and gameId === 4.
 */
function PongGameStartListener({
  onGameStart,
}: {
  onGameStart: (duelId: string, side: 'left' | 'right', opponent: `0x${string}`) => void;
}) {
  const { subscribe } = useWsContext();
  const calledRef = useRef(false);

  useEffect(() => {
    const unsubscribe = subscribe((msg) => {
      if (calledRef.current) return;
      if (msg.type === 'pong:game_start') {
        calledRef.current = true;
        onGameStart(msg.payload.duelId, msg.payload.side, msg.payload.opponentAddress);
      }
    });
    return unsubscribe;
  }, [subscribe, onGameStart]);

  return null;
}
