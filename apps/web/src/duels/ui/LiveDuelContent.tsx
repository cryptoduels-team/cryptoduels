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
 *   2. If CoinFlip (gameId=0): show choice UI, send duel:choose
 *   3. Wait for duel:resolved from WS
 *   4. Interpret seed with game plugin, show animation
 *   5. Show result (win/lose/prize)
 *   6. Navigate to lobby or play again
 */

import { TIERS } from '@cryptoduels/shared/src/constants/tiers';
import { type CoinSide, GameType } from '@cryptoduels/shared/src/types/duel';
import { AnimatePresence, motion } from 'framer-motion';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { usePublicClient } from 'wagmi';
import { CHAIN_ID } from '@/contracts/addresses';
import { useDuelOnChainResolver } from '@/duels/hooks/useDuelOnChainResolver';
import { phaseVariants } from '@/duels/lib/phase-variants';
import type { DuelPhase, DuelResult } from '@/duels/types';
import { DuelContextPill } from '@/duels/ui/DuelContextPill';
import { DuelNav } from '@/duels/ui/DuelNav';
import { ResolvingState } from '@/duels/ui/ResolvingState';
import { ResultState } from '@/duels/ui/ResultState';
import { SkillDuelContent } from '@/duels/ui/SkillDuelContent';
import { CoinFlipChoice } from '@/games/coin-flip/CoinFlipChoice';
import { getGame, getGameIcon } from '@/games/registry';
import type { GameResult } from '@/games/types';
import { getTierById } from '@/matchmaking/data/matchmaking-data';
import { useMountEffect } from '@/shared/hooks/useMountEffect';
import { useWakeLock } from '@/shared/hooks/useWakeLock';
import { cn } from '@/shared/lib/cn';
import { cryptoRandomByte } from '@/shared/lib/random';
import { validateDuelId, validateGameId, validateTierId } from '@/shared/lib/validate-params';
import ErrorBoundary from '@/shared/ui/ErrorBoundary';
import { useWallet } from '@/wallet/context/WalletContext';
import { useWsContext } from '@/ws/WebSocketProvider';

function getGlowColor(phase: DuelPhase, isWin: boolean): string {
  if (phase === 'choosing' || phase === 'resolving') return 'var(--matchmaking-glow-searching)';
  return isWin ? 'var(--duel-glow-win)' : 'var(--duel-glow-lose)';
}

function LiveDuelFallback() {
  return (
    <div className="flex min-h-[100dvh] items-center justify-center bg-background">
      <p className="font-display text-[16px] text-text-secondary">Cargando duelo…</p>
    </div>
  );
}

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
  const router = useRouter();
  const params = useSearchParams();
  const { address, balance } = useWallet();
  const ws = useWsContext();

  const gameId = validateGameId(params.get('game'));
  const tierId = validateTierId(params.get('tier'));
  const duelId = validateDuelId(params.get('duelId'));

  const gamePlugin = gameId !== null ? getGame(gameId) : undefined;
  const tier = tierId !== null ? getTierById(tierId) : undefined;
  const tierConfig = tierId !== null ? TIERS.find((t) => t.id === tierId) : undefined;
  // In live mode there is NO mock fallback — both wallet addresses must come
  // from authoritative sources (`useAccount()` for player, WS server for
  // opponent). The resolver hook below accepts nullable addresses and gates
  // its effects internally; JSX consumers below the wallet/opponent guards
  // see the narrowed non-null values directly.
  const opponentAddress = ws.opponent ?? null;

  const [phase, setPhase] = useState<DuelPhase>(() =>
    gameId === GameType.COIN_FLIP ? 'choosing' : 'resolving',
  );
  const [result, setResult] = useState<DuelResult | null>(null);
  const [gameResult, setGameResult] = useState<GameResult | null>(null);
  const [playerChoice, setPlayerChoice] = useState<CoinSide | null>(null);

  const [isChooser] = useState(() => cryptoRandomByte() % 2 === 0);

  useWakeLock(phase !== 'result');

  useMountEffect(() => {
    if (gameId === null || tierId === null) {
      router.replace('/lobby');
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
    playerChoice,
    gamePlugin,
    tierConfig,
    tierAmount: tier?.amount ?? '0.00',
    onResolved: ({ result: duelResult, gameResult: resolved }) => {
      setResult(duelResult);
      if (resolved !== null) {
        setGameResult(resolved);
        setPhase('animating');
      } else {
        setPhase('result');
      }
    },
  });

  // For non-chooser CoinFlip, skip straight to resolving
  useMountEffect(() => {
    if (gameId !== GameType.COIN_FLIP) return;
    if (!isChooser) {
      const assignedChoice: CoinSide = cryptoRandomByte() % 2 === 0 ? 'CARA' : 'CRUZ';
      setPlayerChoice(assignedChoice);
      setPhase('resolving');
    }
  });

  function handleChoice(choice: CoinSide) {
    setPlayerChoice(choice);
    setPhase('resolving');

    // Send choice to server (cosmetic for CoinFlip — VRF determines outcome)
    if (duelId) {
      ws.send({
        type: 'duel:choose',
        requestId: crypto.randomUUID(),
        payload: {
          duelId,
          choice,
          timestamp: Date.now(),
        },
      });
    }
  }

  function handleChoiceTimeout() {
    const randomChoice: CoinSide = cryptoRandomByte() % 2 === 0 ? 'CARA' : 'CRUZ';
    setPlayerChoice(randomChoice);
    setPhase('resolving');
  }

  function handleAnimationComplete() {
    setPhase('result');
  }

  function handlePlayAgain() {
    if (gameId === null || tierId === null) return;
    ws.dispatch({ type: 'RESET_MATCH' });
    ws.send({ type: 'queue:leave' });
    router.push(`/matchmaking?game=${gameId}&tier=${tierId}`);
  }

  if (gameId === null || tierId === null) return null;

  // Block render until the wallet is connected. In live mode the player
  // address is authoritative — there is no mock fallback.
  if (!address) {
    return (
      <div className="flex min-h-[100dvh] flex-col items-center justify-center gap-4 bg-background px-6">
        <p className="font-body text-[15px] text-text-secondary">Conecta tu billetera para jugar</p>
        <motion.button
          type="button"
          onClick={() => router.push('/lobby')}
          whileHover={{ scale: 1.03 }}
          whileTap={{ scale: 0.97 }}
          className="rounded-full bg-accent px-6 py-2.5 font-display text-[14px] font-semibold text-accent-foreground transition-colors hover:bg-accent-hover"
        >
          Volver al lobby
        </motion.button>
      </div>
    );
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
  // showing the zero placeholder would produce incoherent results because the
  // resolver mixes choices keyed by address with the on-chain seed mapping.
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

      {/* Bot indicator */}
      {ws.isOpponentBot && (
        <div className="relative z-10 mt-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-surface-elevated px-3 py-1 font-display text-[11px] font-medium text-text-secondary">
            <span className="h-1.5 w-1.5 rounded-full bg-opponent-blue" aria-hidden="true" />
            Jugando contra Bot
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
              <ResolvingState playerAddress={address} opponentAddress={opponentAddress} />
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
                playerAddress={address}
                opponentAddress={opponentAddress}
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
