'use client';

/**
 * Live duel content — receives real on-chain results via WebSocket.
 *
 * Reads `duelId`, `game` and `tier` from the URL, listens for
 * `duel:resolved` from the WS reducer, then verifies on-chain via
 * `useDuelOnChainResolver` (WS is a hint; on-chain is authoritative).
 *
 * Flow:
 *   1. Read duelId, gameId, tierId from URL params
 *   2. Wait for duel:resolved from WS (no pre-VRF choice phase)
 *   3. Interpret seed with game plugin, show animation
 *   4. Show result (win/lose/prize)
 *   5. Navigate to lobby or play again
 */

import type { TierConfig } from '@cryptoduels/shared/constants/tiers';
import { TIERS } from '@cryptoduels/shared/constants/tiers';
import { AnimatePresence, m } from 'motion/react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useReducer } from 'react';
import { usePublicClient } from 'wagmi';
import { CHAIN_ID } from '@/contracts/addresses';
import { useDuelOnChainResolver } from '@/duels/hooks/useDuelOnChainResolver';
import type { OnResolvedPayload } from '@/duels/hooks/useDuelOnChainResolver.types';
import { phaseVariants } from '@/duels/lib/phase-variants';
import { CancelledState } from '@/duels/ui/CancelledState';
import { DuelContextPill } from '@/duels/ui/DuelContextPill';
import { DuelNav } from '@/duels/ui/DuelNav';
import {
  DuelConnectWalletGate,
  getGlowColor,
  LiveDuelFallback,
} from '@/duels/ui/live-duel-helpers';
import { initialLiveDuelState, liveDuelReducer } from '@/duels/ui/live-duel-reducer';
import { ResolvingState } from '@/duels/ui/ResolvingState';
import { ResultState } from '@/duels/ui/ResultState';
import { SkillDuelContent } from '@/duels/ui/SkillDuelContent';
import { StuckDuelRecovery } from '@/duels/ui/StuckDuelRecovery';
import { VerifyingState } from '@/duels/ui/VerifyingState';
import { getGame, getGameIcon } from '@/games/registry';
import { getTierById } from '@/matchmaking/data/matchmaking-data';
import { useMountEffect } from '@/shared/hooks/useMountEffect';
import { useWakeLock } from '@/shared/hooks/useWakeLock';
import { cn } from '@/shared/lib/cn';
import { motionDurationS, motionEase } from '@/shared/lib/motion-tokens';
import { validateDuelId, validateGameId, validateTierId } from '@/shared/lib/validate-params';
import ErrorBoundary from '@/shared/ui/ErrorBoundary';
import { useWallet } from '@/wallet/context/WalletContext';
import { useWsContext } from '@/ws/WebSocketProvider';

// Shared motion props for the phase panels inside the AnimatePresence below.
// Each panel keeps its own literal `key` (AnimatePresence tracks enter/exit by
// key) and varies only its children — the transition config is identical.
/**
 * The URL param is validated as a positive-int string, but a malformed value
 * that slipped through a test double must not crash the duel screen: an
 * unusable id simply means the recovery affordance cannot render.
 */
function toDuelId(raw: string | null): bigint | undefined {
  if (raw === null) return undefined;
  try {
    const id = BigInt(raw);
    return id > 0n ? id : undefined;
  } catch (err) {
    // Observed-silence is not zero-cost: a corrupted URL hiding the recovery
    // affordance must be debuggable from the console.
    console.warn('Malformed duelId in URL:', raw, err);
    return undefined;
  }
}

const PHASE_PANEL_PROPS = {
  variants: phaseVariants,
  initial: 'initial',
  animate: 'animate',
  exit: 'exit',
  transition: { duration: motionDurationS.enter, ease: motionEase.out },
  className: 'flex w-full flex-col items-center',
} as const;

/**
 * Wraps `LiveDuelContentInner` in a `<Suspense>` boundary so that
 * `useSearchParams()` does not force a full client-side bailout (Next.js 16
 * App Router requirement). The page-level `<Suspense>` in
 * `app/(matchmaking)/duel/page.tsx` remains for defense-in-depth.
 */
export function LiveDuelContent() {
  return (
    <Suspense fallback={<LiveDuelFallback />}>
      <LiveDuelContentInner />
    </Suspense>
  );
}

function LiveDuelContentInner() {
  const { push, replace } = useRouter();
  // URLSearchParams.get must stay bound — destructuring loses `this`
  // (engram bugfix/lobby-render-crash).
  const searchParams = useSearchParams();
  const { address, balance } = useWallet();
  const ws = useWsContext();

  const gameId = validateGameId(searchParams.get('game'));
  const tierId = validateTierId(searchParams.get('tier'));
  const duelId = validateDuelId(searchParams.get('duelId'));

  const gamePlugin = gameId !== null ? getGame(gameId) : undefined;
  const tier = tierId !== null ? getTierById(tierId) : undefined;
  const tierConfig = tierId !== null ? TIERS.find((t: TierConfig) => t.id === tierId) : undefined;
  // In live mode there is NO mock fallback — both wallet addresses must come
  // from authoritative sources (`useAccount()` for player, WS server for
  // opponent). The resolver hook below accepts nullable addresses and gates
  // its effects internally; JSX consumers below the wallet/opponent guards
  // see the narrowed non-null values directly.
  const opponentAddress = ws.opponent ?? null;

  const [state, dispatch] = useReducer(liveDuelReducer, { gameId }, initialLiveDuelState);
  const { phase, result, gameResult, cancelReason } = state;

  // Release the wake lock on both terminal phases — result and cancelled both
  // end the time-sensitive part of the duel (no reason to keep the screen on).
  useWakeLock(phase !== 'result' && phase !== 'cancelled' && phase !== 'verifying');

  useMountEffect(() => {
    if (gameId === null || tierId === null) {
      replace('/lobby');
      return;
    }
  });

  // @security On-chain verification: reads DuelResolved event to get seed, winner, and txHash.
  // Both WS and polling paths converge here — WS data alone is never trusted for results.
  const publicClient = usePublicClient({ chainId: CHAIN_ID });

  useDuelOnChainResolver({
    duelId,
    phase,
    wsMatchPhase: ws.matchPhase,
    wsDuelResult: ws.duelResult,
    publicClient,
    playerAddress: address,
    opponentAddress,
    gamePlugin,
    tierConfig,
    tierAmount: tier?.amount ?? '0.00',
    onResolved: (payload: OnResolvedPayload) => {
      if (payload.gameResult !== null) {
        dispatch({
          type: 'RESOLVED_WITH_ANIMATION',
          result: payload.result,
          gameResult: payload.gameResult,
        });
      } else {
        dispatch({ type: 'RESOLVED_NO_ANIMATION', result: payload.result });
      }
    },
    // Duel Reaper force-cancelled the duel (VRF never resolved). Reason comes
    // from the WS signal when present; the on-chain poll only knows it's
    // CANCELLED. The web's game-reducer tolerates unknown reason tokens from
    // a rolling deploy (falls back to 'emergency'), so the dispatch stays
    // compatible even if the worker still sends the old 'timeout'.
    onCancelled: () => {
      dispatch({ type: 'FORCE_CANCELLED', reason: ws.forceCancelledDuel?.reason ?? 'emergency' });
    },
    // VRF callback never arrived and the on-chain poll exceeded its budget
    // (RESOLVE_POLL_TIMEOUT_MS). Do NOT jump to cancellation — the real
    // settlement window on-chain is much longer (up to 350 blocks ≈ 15 min).
    // Enter the honest pending "verifying" phase instead and keep polling.
    onTimeout: () => {
      dispatch({ type: 'ENTER_VERIFYING' });
    },
    wsForceCancelledDuelId: ws.forceCancelledDuel?.duelId ?? null,
  });

  function handleAnimationComplete() {
    dispatch({ type: 'ANIMATION_COMPLETED' });
  }

  function handlePlayAgain() {
    if (gameId === null || tierId === null) return;
    ws.dispatch({ type: 'RESET_MATCH' });
    ws.send({ type: 'queue:leave' });
    push(`/matchmaking?game=${gameId}&tier=${tierId}`);
  }

  if (gameId === null || tierId === null) return null;

  // Block render until the wallet is connected. In live mode the player
  // address is authoritative — there is no mock fallback.
  if (!address) {
    return <DuelConnectWalletGate onBackToLobby={() => push('/lobby')} />;
  }

  // Skill games. Narrowing via the discriminant tag (`resolutionMode`) is the
  // canonical TS pattern — no cast. Skill components handle the nullable
  // opponent themselves (the lobby UI inside renders without it until WS
  // delivers it).
  if (gamePlugin?.resolutionMode === 'skill') {
    return (
      <SkillDuelContent
        gamePlugin={gamePlugin}
        gameId={gameId}
        tierId={tierId}
        wsDuelId={duelId ?? ws.activeDuelId ?? undefined}
        wsOpponent={ws.opponent ?? undefined}
      />
    );
  }

  // VRF (instant) games render the opponent address in `ResolvingState` and
  // `ResultState`. Block render until the WS server has emitted the opponent —
  // showing the zero placeholder would produce incoherent results.
  if (opponentAddress === null) {
    return <LiveDuelFallback />;
  }

  // Derive icon AFTER the gameId/tierId guard so we don't briefly compute
  // the icon for game 0 when params are invalid (would flash before the
  // mount-effect redirect).
  const GameIcon = getGameIcon(gameId);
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
        className="pointer-events-none absolute left-1/2 top-[200px] -translate-x-1/2 transition-opacity duration-[--motion-reveal] [transition-timing-function:var(--motion-ease-reveal)]"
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
        <DuelNav balance={balance} hideBalance={phase !== 'result' && phase !== 'cancelled'} />
      </div>

      {/* Bot indicator */}
      {ws.isOpponentBot && (
        <div className="relative z-10 mt-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-surface-elevated px-3 py-1 font-display text-[11px] font-medium text-text-secondary">
            <span className="size-1.5 rounded-full bg-opponent-blue" aria-hidden="true" />
            Jugando contra bot
          </span>
        </div>
      )}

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

      {/* Phase content */}
      <div
        className="relative z-10 mt-12 flex w-full max-w-[1392px] flex-col items-center"
        aria-live="polite"
      >
        <AnimatePresence mode="wait">
          {/* The stuck-duel affordance is phase-independent and mounts on every
              non-result phase: a duel can cross its on-chain deadline while the
              WS flow sits in resolving OR verifying (skill attestation, reconnect),
              and the player must be able to recover from wherever they are. It
              renders null itself unless the chain really says stuck. */}
          {phase !== 'result' && phase !== 'cancelled' && (
            <StuckDuelRecovery duelId={toDuelId(duelId)} />
          )}

          {phase === 'resolving' && (
            <m.div key="resolving" {...PHASE_PANEL_PROPS}>
              <ResolvingState playerAddress={address} opponentAddress={opponentAddress} />
            </m.div>
          )}

          {phase === 'verifying' && (
            <m.div key="verifying" {...PHASE_PANEL_PROPS}>
              <VerifyingState
                playerAddress={address}
                opponentAddress={opponentAddress}
                onBackToLobby={() => push('/lobby')}
              />
            </m.div>
          )}

          {phase === 'result' && result && (
            <m.div key="result" {...PHASE_PANEL_PROPS}>
              <ResultState
                result={result}
                playerAddress={address}
                opponentAddress={opponentAddress}
                onPlayAgain={handlePlayAgain}
              />
            </m.div>
          )}

          {phase === 'cancelled' && (
            <m.div key="cancelled" {...PHASE_PANEL_PROPS}>
              <CancelledState
                reason={cancelReason ?? 'emergency'}
                onPlayAgain={handlePlayAgain}
                onBackToLobby={() => push('/lobby')}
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
                  playerAddress={address}
                  onComplete={handleAnimationComplete}
                />
              </div>
            </ErrorBoundary>
          )}
      </div>
    </div>
  );
}
