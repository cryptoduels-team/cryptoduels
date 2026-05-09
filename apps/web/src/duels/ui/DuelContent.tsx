'use client';

import type { CoinSide } from '@cryptoduels/shared/src/types/duel';
import { AnimatePresence, motion } from 'framer-motion';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';
import {
  MOCK_OPPONENT_ADDRESS,
  MOCK_PLAYER_ADDRESS,
  RESOLVE_DURATION_MS,
} from '@/duels/data/duel-constants';
import { phaseVariants } from '@/duels/lib/phase-variants';
import type { DuelPhase, DuelResult } from '@/duels/types';
import { DuelContextPill } from '@/duels/ui/DuelContextPill';
import { DuelNav } from '@/duels/ui/DuelNav';
import { ResolvingState } from '@/duels/ui/ResolvingState';
import { ResultState } from '@/duels/ui/ResultState';
import { SkillDuelContent } from '@/duels/ui/SkillDuelContent';
import { CoinFlipChoice } from '@/games/coin-flip/CoinFlipChoice';
// Dynamic import: mock-duel.ts has assertMockMode() at module scope — static import
// would crash when NEXT_PUBLIC_MOCK_MODE=false.
import { getGame, getGameIcon } from '@/games/registry';
import type { GameResult } from '@/games/types';
import { getTierById } from '@/matchmaking/data/matchmaking-data';
import { useMountEffect } from '@/shared/hooks/useMountEffect';
import { useWakeLock } from '@/shared/hooks/useWakeLock';
import { cn } from '@/shared/lib/cn';
import { IS_MOCK_MODE } from '@/shared/lib/env';
import { cryptoRandomByte } from '@/shared/lib/random';
import { validateGameId, validateTierId } from '@/shared/lib/validate-params';
import ErrorBoundary from '@/shared/ui/ErrorBoundary';
import { useWallet } from '@/wallet/context/WalletContext';

function getGlowColor(phase: DuelPhase, isWin: boolean): string {
  if (phase === 'choosing' || phase === 'resolving') return 'var(--matchmaking-glow-searching)';
  return isWin ? 'var(--duel-glow-win)' : 'var(--duel-glow-lose)';
}

function buildMockChoices(
  playerAddr: `0x${string}`,
  opponentAddr: `0x${string}`,
  playerChoice: CoinSide,
): Record<string, CoinSide> {
  return {
    [playerAddr]: playerChoice,
    [opponentAddr]: playerChoice === 'CARA' ? 'CRUZ' : 'CARA',
  };
}

function DuelFallback() {
  return (
    <div className="flex min-h-[100dvh] items-center justify-center bg-background">
      <p className="font-display text-[16px] text-text-secondary">Cargando duelo…</p>
    </div>
  );
}

/**
 * Wraps the inner duel content in a `<Suspense>` boundary so that
 * `useSearchParams()` (called inside `MockDuelContent`) does not force a full
 * client-side bailout (Next.js 16 App Router requirement). The page-level
 * `<Suspense>` in `app/(matchmaking)/duel/page.tsx` remains for
 * defense-in-depth.
 */
export function DuelContent() {
  return (
    <Suspense fallback={<DuelFallback />}>
      {IS_MOCK_MODE ? <MockDuelContent /> : <LiveDuelContentLoader />}
    </Suspense>
  );
}

/** Dynamic loader for LiveDuelContent — avoids pulling WS code into mock builds */
function LiveDuelContentLoader() {
  const [LiveComponent, setLiveComponent] = useState<React.ComponentType | null>(null);

  useEffect(() => {
    import('@/duels/ui/LiveDuelContent').then((mod) => {
      setLiveComponent(() => mod.LiveDuelContent);
    });
  }, []);

  if (!LiveComponent) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-background">
        <p className="font-display text-[16px] text-text-secondary">Cargando duelo...</p>
      </div>
    );
  }

  return <LiveComponent />;
}

/** Mock mode duel content — uses client-side RNG and timers */
function MockDuelContent() {
  const router = useRouter();
  const params = useSearchParams();
  const { address, balance } = useWallet();

  // Validate URL params — redirect to lobby on any invalid/missing value.
  const gameId = validateGameId(params.get('game'));
  const tierId = validateTierId(params.get('tier'));

  const gamePlugin = gameId !== null ? getGame(gameId) : undefined;
  const tier = tierId !== null ? getTierById(tierId) : undefined;
  const GameIcon = getGameIcon(gameId ?? 0);
  // Safe cast: useWallet().address is always 0x-prefixed hex or null (Wagmi v2 contract)
  const playerAddress: `0x${string}` = (address as `0x${string}` | null) ?? MOCK_PLAYER_ADDRESS;

  const [phase, setPhase] = useState<DuelPhase>(() => (gameId === 0 ? 'choosing' : 'resolving'));
  const [result, setResult] = useState<DuelResult | null>(null);
  const [gameResult, setGameResult] = useState<GameResult | null>(null);
  const [_playerChoice, setPlayerChoice] = useState<CoinSide | null>(null);
  // @security RECONNECT: If WS disconnects during 'choosing' phase, the server-side
  // 10s timeout (docs/GAMES.md §v2 step 4) is the safety net. On reconnect, the client
  // should query current duel state. If choice window expired, server already assigned
  // a random side and proceeded to VRF. Client transitions to 'resolving' on reconnect.

  // @security MOCK ONLY: In production, the SERVER decides who chooses via
  // duel:choice_required message. Client-side randomness is for mock mode only.
  const [isChooser] = useState(() => {
    return cryptoRandomByte() % 2 === 0;
  });

  useWakeLock(phase !== 'result'); // Keep screen awake during choosing/resolving/animating

  // Timer ref for cleanup — prevents orphaned setTimeout on unmount
  const resolveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useMountEffect(() => {
    return () => {
      if (resolveTimerRef.current) clearTimeout(resolveTimerRef.current);
    };
  });

  function scheduleResolve(choices: Record<string, CoinSide>) {
    resolveTimerRef.current = setTimeout(() => resolveDuel(choices), RESOLVE_DURATION_MS);
  }

  // Resolve the duel: generate mock seed, compute result, transition to animation/result.
  // @security In production, replace with an on-chain event listener for `DuelResolved`.
  // The seed MUST come from the blockchain — never client-generated.
  async function resolveDuel(choices?: Readonly<Record<`0x${string}`, string>>) {
    if (gameId === null || tierId === null) {
      console.error(
        JSON.stringify({ action: 'resolveDuel', error: 'missing_params', gameId, tierId }),
      );
      return;
    }

    try {
      // Dynamic import: mock-duel.ts has assertMockMode() — only loaded in mock mode.
      const { generateMockSeed, generateMockResultFromSeed } = await import(
        '@/duels/data/mock-duel'
      );
      const mockSeed = generateMockSeed();

      const resolved =
        gamePlugin && gamePlugin.resolutionMode === 'vrf'
          ? gamePlugin.interpretResult(mockSeed, [playerAddress, MOCK_OPPONENT_ADDRESS], choices)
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
        console.error(JSON.stringify({ action: 'resolveDuel', error: 'no_plugin', gameId }));
        setPhase('result');
      }
    } catch (err) {
      console.error(
        JSON.stringify({
          action: 'resolveDuel',
          error: 'interpretResult_failed',
          gameId,
          message: err instanceof Error ? err.message : String(err),
        }),
      );
      // Fallback result so UI is not blank
      setResult({
        outcome: 'lose',
        playerResult: '?',
        opponentResult: '?',
        prizeAmount: '0.00',
        entryAmount: tier?.amount ?? '0.00',
        feeAmount: '0.00',
        txHash: '',
      });
      setPhase('result');
    }
  }

  // Redirect to lobby if params are invalid. Runs on mount before any timer fires.
  useMountEffect(() => {
    if (gameId === null || tierId === null) {
      router.replace('/lobby');
      return;
    }

    // Skill games are handled by SkillDuelContent — no VRF timer needed
    if (gamePlugin && 'GameComponent' in gamePlugin) return;

    // Coin Flip: chooser sees choice UI, non-chooser skips to resolving with random side.
    if (gameId === 0) {
      if (!isChooser) {
        // Non-chooser: simulate opponent making a choice after a brief delay
        const opponentChoice: CoinSide = cryptoRandomByte() % 2 === 0 ? 'CARA' : 'CRUZ';
        const assignedChoice: CoinSide = opponentChoice === 'CARA' ? 'CRUZ' : 'CARA';
        setPlayerChoice(assignedChoice);
        setPhase('resolving');
        scheduleResolve(buildMockChoices(playerAddress, MOCK_OPPONENT_ADDRESS, assignedChoice));
      }
      return;
    }

    const timer = setTimeout(() => resolveDuel(), RESOLVE_DURATION_MS);
    return () => clearTimeout(timer);
  });

  function handleChoice(choice: CoinSide) {
    setPlayerChoice(choice);
    setPhase('resolving');

    // @security PRODUCTION: setChoice() on-chain MUST be called BEFORE VRF request.
    // The order is: player chooses → setChoice(duelId, choice) tx → VRF request tx.
    // Reversing this order allows choosing after seeing the seed. See docs/GAMES.md §v2.
    scheduleResolve(buildMockChoices(playerAddress, MOCK_OPPONENT_ADDRESS, choice));
  }

  function handleChoiceTimeout() {
    // Server would assign randomly — for mock, use crypto RNG
    const randomChoice: CoinSide = cryptoRandomByte() % 2 === 0 ? 'CARA' : 'CRUZ';
    setPlayerChoice(randomChoice);
    setPhase('resolving');

    // @security PRODUCTION: setChoice() on-chain MUST be called BEFORE VRF request.
    // The order is: player chooses → setChoice(duelId, choice) tx → VRF request tx.
    // Reversing this order allows choosing after seeing the seed. See docs/GAMES.md §v2.
    scheduleResolve(buildMockChoices(playerAddress, MOCK_OPPONENT_ADDRESS, randomChoice));
  }

  // @note Page Visibility: browser may throttle timers in background tabs.
  // Animation onComplete may be delayed but will still fire. No action needed
  // unless animation uses requestAnimationFrame (which IS throttled to 0fps).
  // CoinFlipAnimation uses setTimeout chains, which are throttled to 1/sec in background.
  // Worst case: animation takes longer in background, but result is correct.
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

  // Skill games (chess, pong) have their own component
  if (gamePlugin && 'GameComponent' in gamePlugin) {
    return (
      <SkillDuelContent
        // Cast justified: 'GameComponent' in gamePlugin narrows at runtime but TS
        // cannot narrow a discriminated union via an `in` guard on the component key.
        gamePlugin={gamePlugin as import('@/games/types').GamePlugin & { resolutionMode: 'skill' }}
        gameId={gameId}
        tierId={tierId}
      />
    );
  }

  const isWin = result?.outcome === 'win';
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

      {/* Nav — hide balance during resolving/animating to avoid spoiling the outcome */}
      <div className="relative z-10 w-full max-w-[1392px]">
        <DuelNav balance={balance} hideBalance={phase !== 'result'} />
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
          tierLabel={`Tier ${tierId}`}
        />
      </div>

      {/* Phase content — aria-live notifies screen readers of phase transitions */}
      <div
        className="relative z-10 mt-12 flex w-full max-w-[1392px] flex-col items-center"
        aria-live="polite"
      >
        {/*
          resolving + result phases use AnimatePresence for enter/exit transitions.
          The 'animating' phase is intentionally OUTSIDE AnimatePresence:
          AnimatePresence sets opacity:0 on enter, which per CSS spec forces
          transform-style:flat on all descendants, breaking the 3D coin flip.
        */}
        <AnimatePresence mode="wait">
          {phase === 'choosing' && (
            <motion.div
              key="choosing"
              variants={phaseVariants}
              initial="initial"
              animate="animate"
              exit="exit"
              transition={{ duration: 0.3 }}
              className="flex w-full flex-col items-center"
            >
              <CoinFlipChoice
                isChooser={isChooser}
                onChoice={handleChoice}
                onTimeout={handleChoiceTimeout}
              />
            </motion.div>
          )}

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
        {phase === 'animating' &&
          gamePlugin &&
          gamePlugin.resolutionMode === 'vrf' &&
          gameResult && (
            <ErrorBoundary title="Error en la animación">
              <div className="flex w-full flex-col items-center">
                <gamePlugin.Animation
                  result={gameResult}
                  playerAddress={playerAddress}
                  onComplete={handleAnimationComplete}
                />
              </div>
            </ErrorBoundary>
          )}
      </div>
    </div>
  );
}
