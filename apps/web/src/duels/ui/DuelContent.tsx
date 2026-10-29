'use client';

import { AnimatePresence, m } from 'motion/react';
import dynamic from 'next/dynamic';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect } from 'react';
import { MOCK_OPPONENT_ADDRESS, MOCK_PLAYER_ADDRESS } from '@/duels/data/duel-constants';
import { useMockDuelMachine } from '@/duels/hooks/useMockDuelMachine';
import { phaseVariants } from '@/duels/lib/phase-variants';
import type { DuelPhase } from '@/duels/types';
import { DuelContextPill } from '@/duels/ui/DuelContextPill';
import { DuelNav } from '@/duels/ui/DuelNav';
import { ResolvingState } from '@/duels/ui/ResolvingState';
import { ResultState } from '@/duels/ui/ResultState';
import { SkillDuelContent } from '@/duels/ui/SkillDuelContent';
// Dynamic import: mock-duel.ts has assertMockMode() at module scope — static import
// would crash when NEXT_PUBLIC_MOCK_MODE=false.
import { getGame, getGameIcon } from '@/games/registry';
import { getTierById } from '@/matchmaking/data/matchmaking-data';
import { useWakeLock } from '@/shared/hooks/useWakeLock';
import { cn } from '@/shared/lib/cn';
import { IS_MOCK_MODE } from '@/shared/lib/env';
import { validateGameId, validateTierId } from '@/shared/lib/validate-params';
import ErrorBoundary from '@/shared/ui/ErrorBoundary';
import { useWallet } from '@/wallet/context/WalletContext';

function getGlowColor(phase: DuelPhase, isWin: boolean): string {
  if (phase === 'resolving') return 'var(--matchmaking-glow-searching)';
  return isWin ? 'var(--duel-glow-win)' : 'var(--duel-glow-lose)';
}

function DuelFallback() {
  return (
    <div className="flex min-h-[100dvh] items-center justify-center bg-background">
      <p className="font-display text-[16px] text-text-secondary">Cargando duelo…</p>
    </div>
  );
}

/**
 * Ticker bar for mock mode — game + tier info.
 */
function MockTicker({
  gameName,
  tierId,
  tierAmount,
}: {
  gameName: string;
  tierId: number;
  tierAmount: string;
}) {
  return (
    <div
      className="flex h-8 w-full items-center justify-between bg-surface px-16"
      style={{ border: '1px solid var(--line)' }}
    >
      <span className="font-display text-[9px] font-medium uppercase tracking-[0.12em] text-text-muted">
        {gameName} · Tier {tierId} · {tierAmount} USDC
      </span>
      <div className="flex items-center gap-2">
        <span className="size-[5px] rounded-full bg-success" aria-hidden="true" />
        <span className="font-display text-[9px] font-medium text-text-muted">RONIN · MOCK</span>
      </div>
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

/**
 * Dynamic loader for `LiveDuelContent` — avoids pulling WS code into mock builds.
 *
 * `next/dynamic` is the canonical Next.js pattern for client-only code-splitting:
 * it returns a stable component, handles the loading boundary internally, and
 * skips SSR (`ssr: false`). Replaces the manual `useEffect` + `import()` +
 * `setState` recipe — fewer renders, no race window, no extra effect.
 */
const LiveDuelContentLoader = dynamic(
  () => import('@/duels/ui/LiveDuelContent').then((mod) => mod.LiveDuelContent),
  { ssr: false, loading: () => <DuelFallback /> },
);

/** Mock mode duel content — orchestrates routing, wallet, wake lock and delegates
 *  duel state to `useMockDuelMachine`. */
function MockDuelContent() {
  const { push, replace } = useRouter();
  // URLSearchParams.get must stay bound — destructuring loses `this`
  // (engram bugfix/lobby-render-crash).
  const searchParams = useSearchParams();
  const { address, balance } = useWallet();

  // Validate URL params — redirect to lobby on any invalid/missing value.
  const gameId = validateGameId(searchParams.get('game'));
  const tierId = validateTierId(searchParams.get('tier'));

  // Redirect runs in an effect, NOT during render. Two requirements:
  // 1. NOT in render body — React 19 strict-mode renders twice + concurrent
  //    renders can be discarded, yielding duplicate navigations and history
  //    races.
  // 2. REACTIVE to param changes — useMountEffect would miss the case where
  //    client-side navigation patches the URL with invalid params while the
  //    duel page stays mounted, leaving the user on a blank page indefinitely.
  // `router.replace` to the same target is idempotent, so re-triggering on
  // param change is safe.
  useEffect(() => {
    if (gameId === null || tierId === null) replace('/lobby');
  }, [gameId, tierId, replace]);

  if (gameId === null || tierId === null) {
    return null;
  }

  const gamePlugin = getGame(gameId);
  const tier = getTierById(tierId);
  // Mock-mode placeholder: when no wallet is connected we still render the
  // duel UI with a dummy address. The whole component is gated behind
  // `IS_MOCK_MODE` so this never reaches production.
  const playerAddress = address ?? MOCK_PLAYER_ADDRESS;

  // Skill games (chess, pong) have their own component. Narrowing via the
  // discriminant tag (`resolutionMode`) is the canonical TS pattern — no cast.
  if (gamePlugin?.resolutionMode === 'skill') {
    return <SkillDuelContent gamePlugin={gamePlugin} gameId={gameId} tierId={tierId} />;
  }

  return (
    <MockVrfDuel
      gameId={gameId}
      tierId={tierId}
      gamePlugin={gamePlugin}
      tier={tier}
      playerAddress={playerAddress}
      balance={balance}
      onPlayAgain={() => push(`/matchmaking?game=${gameId}&tier=${tierId}`)}
      pinPhase={searchParams.get('k')?.startsWith('pin') ?? false}
    />
  );
}

interface MockVrfDuelProps {
  gameId: number;
  tierId: number;
  gamePlugin: ReturnType<typeof getGame>;
  tier: ReturnType<typeof getTierById>;
  playerAddress: `0x${string}`;
  balance: string;
  onPlayAgain: () => void;
  /** E2E-only: hold the duel in its resolving phase (see pinPhase in the hook). */
  pinPhase?: boolean;
}

/**
 * Renders the VRF mock duel UI. Split from `MockDuelContent` so the parent
 * stays small and the hook only runs when we've actually committed to a VRF
 * flow (skill duels short-circuit above).
 */
function MockVrfDuel({
  gameId,
  tierId,
  gamePlugin,
  tier,
  playerAddress,
  balance,
  onPlayAgain,
  pinPhase,
}: MockVrfDuelProps) {
  const tierAmount = tier?.amount ?? '0.00';

  const { phase, result, gameResult, handleAnimationComplete } = useMockDuelMachine({
    gameId,
    tierId,
    playerAddress,
    gamePlugin,
    tierAmount,
    pinPhase,
  });

  useWakeLock(phase !== 'result'); // Keep screen awake during resolving/animating

  const isWin = result?.outcome === 'win';
  const glowColor = getGlowColor(phase, isWin);

  return (
    <div className={cn('relative flex min-h-[100dvh] flex-col items-center', 'bg-background px-6')}>
      {/* Background radial glow — stays fixed, content scrolls over it */}
      <div
        className="pointer-events-none absolute left-1/2 top-[200px] -translate-x-1/2 transition-opacity duration-[800ms] ease-out"
        aria-hidden="true"
        style={{
          width: 680,
          height: 360,
          borderRadius: '50%',
          background: `radial-gradient(ellipse at center, ${glowColor} 0%, transparent 70%)`,
        }}
      />

      {/* Shell: Nav + Ticker */}
      <div className="relative z-10 flex w-full max-w-[1280px] flex-col gap-0">
        <DuelNav balance={balance} hideBalance={phase !== 'result'} />
        <MockTicker
          gameName={gamePlugin?.name ?? 'Coin Flip'}
          tierId={tierId}
          tierAmount={tierAmount}
        />
      </div>

      {/* Context pill — the frame's own element; it already existed before this
          frame was rebuilt, so it is reused instead of being re-drawn. */}
      <div className="relative z-10 mt-8">
        <DuelContextPill
          gameName={gamePlugin?.name ?? 'Coin Flip'}
          GameIcon={getGameIcon(gameId)}
          phase={phase}
          outcome={result?.outcome}
          entryAmount={tierAmount}
          prizeAmount={result?.prizeAmount}
          tierLabel={`Tier ${tierId}`}
        />
      </div>

      {/* Body — scrollable frame content */}
      <div
        className="relative z-10 flex w-full max-w-[1280px] flex-col gap-4"
        // 98px = duel nav + mock ticker + the page's top rhythm; if either
        // chrome changes height, this number has to move with it.
        style={{ minHeight: 'calc(100dvh - 98px)' }}
        aria-live="polite"
      >
        {/*
          resolving + result phases use AnimatePresence for enter/exit transitions.
          The 'animating' phase is intentionally OUTSIDE AnimatePresence:
          AnimatePresence sets opacity:0 on enter, which per CSS spec forces
          transform-style:flat on all descendants, breaking the 3D coin flip.
        */}
        <AnimatePresence mode="wait">
          {phase === 'resolving' && (
            <m.div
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
                entryAmount={tierAmount}
              />
            </m.div>
          )}

          {phase === 'result' && result && (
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
                result={result}
                playerAddress={playerAddress}
                opponentAddress={MOCK_OPPONENT_ADDRESS}
                onPlayAgain={onPlayAgain}
              />
            </m.div>
          )}
        </AnimatePresence>

        {/* Game animation — NO AnimatePresence, NO m.div opacity wrapper.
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
