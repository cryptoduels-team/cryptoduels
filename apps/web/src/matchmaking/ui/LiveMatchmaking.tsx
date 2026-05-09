'use client';

import { GAME_META } from '@cryptoduels/shared/src/constants/games';
import type { GameType } from '@cryptoduels/shared/src/types/duel';
import { SKILL_GAME_TYPES } from '@cryptoduels/shared/src/types/duel';
import { AnimatePresence, motion } from 'framer-motion';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';
import { getGameIcon } from '@/games/registry';
import { COUNTDOWN_SECONDS, getTierById } from '@/matchmaking/data/matchmaking-data';
import { useElapsedTimer } from '@/matchmaking/hooks/useElapsedTimer';
import { ContextPill } from '@/matchmaking/ui/ContextPill';
import { FoundState, PulseRings } from '@/matchmaking/ui/FoundState';
import { MatchmakingNav } from '@/matchmaking/ui/MatchmakingNav';
import { PlayerVsPlayer } from '@/matchmaking/ui/PlayerVsPlayer';
import { SearchingState } from '@/matchmaking/ui/SearchingState';
import { useMountEffect } from '@/shared/hooks/useMountEffect';
import { cn } from '@/shared/lib/cn';
import { validateGameId, validateTierId } from '@/shared/lib/validate-params';
import { useWallet } from '@/wallet/context/WalletContext';
import { useWsContext } from '@/ws/WebSocketProvider';

type Phase = 'searching' | 'found' | 'error';

function LiveMatchmakingFallback() {
  return (
    <div className="flex min-h-[100dvh] items-center justify-center bg-background">
      <p className="font-display text-[16px] text-text-secondary">Conectando…</p>
    </div>
  );
}

/**
 * Live matchmaking — connects to the worker via WebSocket.
 *
 * Wraps `LiveMatchmakingInner` in a `<Suspense>` boundary so that
 * `useSearchParams()` does not force a full client-side bailout (Next.js 16
 * App Router requirement). The page-level `<Suspense>` in
 * `app/(matchmaking)/matchmaking/page.tsx` remains for defense-in-depth.
 *
 * Flow:
 *   1. Sends `queue:join` with tier (and gameType for skill games)
 *   2. Waits for `match:pending` then `match:found` from server
 *   3. On `match:found`: shows opponent, starts countdown, navigates to /duel
 *
 * The bot is transparent — if opponent is the bot address, UI shows "Bot".
 */
export function LiveMatchmaking() {
  return (
    <Suspense fallback={<LiveMatchmakingFallback />}>
      <LiveMatchmakingInner />
    </Suspense>
  );
}

function LiveMatchmakingInner() {
  const router = useRouter();
  const params = useSearchParams();
  const { address, balance } = useWallet();
  const ws = useWsContext();

  const tierId = validateTierId(params.get('tier'));
  const preselectedGameId = validateGameId(params.get('game'));
  const isSkillGame =
    preselectedGameId !== null &&
    (SKILL_GAME_TYPES as readonly number[]).includes(preselectedGameId);

  const tier = tierId !== null ? getTierById(tierId) : undefined;
  // Placeholder address used until the !address guard fires below. The value
  // is never reached by the render output (the guard returns earlier in the
  // commit phase). In live mode the wallet must come from useAccount() —
  // there is no mock fallback.
  const playerAddress: `0x${string}` = address ?? '0x0';

  const [phase, setPhase] = useState<Phase>('searching');
  const [countdown, setCountdown] = useState(COUNTDOWN_SECONDS);

  // Game type is assigned by server for instant games, or pre-selected for skill
  const assignedGameId = ws.matchedGameType ?? preselectedGameId;
  const assignedGameName =
    assignedGameId !== null ? GAME_META[assignedGameId as GameType]?.name : undefined;
  const AssignedGameIcon = assignedGameId !== null ? getGameIcon(assignedGameId) : undefined;

  const countdownRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const joinedRef = useRef(false);

  // Elapsed timer ticks while we are searching. Stops on match-found or
  // on ALREADY_IN_DUEL error. The hook owns its own setInterval cleanup.
  //
  // Derivation rationale:
  //   - `phase === 'searching'` — local state. Becomes `'error'` on
  //     ALREADY_IN_DUEL, `'found'` on match. Both stop the timer.
  //   - `ws.matchPhase === 'searching'` — server-confirmed phase. Becomes
  //     `'matched'` / `'resolving'` / `'resolved'` once the server progresses
  //     the duel; positive matching ensures we stop on every non-search
  //     phase, not just `'matched'`.
  //   - We INTENTIONALLY do NOT include `ws.state === 'connected'`. WS
  //     hiccups (`'reconnecting'` / `'connecting'`) must NOT reset the
  //     visible elapsed time — `matchPhase` survives reconnects and is
  //     the authoritative "are we still searching" signal.
  const elapsedTimerActive = phase === 'searching' && ws.matchPhase === 'searching';
  const elapsedMs = useElapsedTimer(elapsedTimerActive);

  // Join the queue on mount
  useMountEffect(() => {
    if (tierId === null) {
      router.replace('/lobby');
      return;
    }

    // Wait for WS to be connected before sending queue:join
    // The effect will re-check when ws.state changes
    return () => {
      if (countdownRef.current) clearInterval(countdownRef.current);

      // Send queue:leave on unmount if the player joined but did NOT
      // explicitly cancel (handleCancel sets joinedRef to false first).
      // Covers: browser back, programmatic navigation, tab close.
      if (joinedRef.current) {
        ws.send({ type: 'queue:leave' });
        ws.dispatch({ type: 'RESET_MATCH' });
      }
    };
  });

  // Send queue:join when connected. Elapsed timer is handled separately
  // by useElapsedTimer above — this effect only fires the join message.
  useEffect(() => {
    if (tierId === null || joinedRef.current) return;
    if (ws.state !== 'connected') return;

    joinedRef.current = true;
    ws.send({
      type: 'queue:join',
      payload: {
        tier: tierId,
        ...(isSkillGame && preselectedGameId !== null
          ? { gameType: preselectedGameId as GameType }
          : {}),
      },
    });
  }, [ws.state, tierId, isSkillGame, preselectedGameId, ws.send]);

  // React to matchPhase changes from WebSocket reducer.
  // Elapsed timer stops automatically via useElapsedTimer (matchPhase
  // dependency in `elapsedTimerActive`).
  useEffect(() => {
    if (ws.matchPhase === 'matched' && ws.activeDuelId && phase !== 'found') {
      setPhase('found');

      // Start countdown → navigate to duel
      let count = COUNTDOWN_SECONDS;
      const interval = setInterval(() => {
        count -= 1;
        if (count <= 0) {
          clearInterval(interval);
          countdownRef.current = null;
          const gameId = ws.matchedGameType ?? 0;
          const bytes = new Uint8Array(8);
          crypto.getRandomValues(bytes);
          const key = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
          router.push(`/duel?game=${gameId}&tier=${tierId}&duelId=${ws.activeDuelId}&k=${key}`);
          return;
        }
        setCountdown(count);
      }, 1000);
      countdownRef.current = interval;
    }
    // Cleanup: clear countdown interval on unmount OR when the effect re-runs.
    // If matchPhase later transitions away from 'matched' (e.g. server reset),
    // the next effect invocation must not stack a new interval on top of the
    // previous one. Same guard for unmount during the 'found' phase.
    return () => {
      if (countdownRef.current) {
        clearInterval(countdownRef.current);
        countdownRef.current = null;
      }
    };
  }, [ws.matchPhase, ws.activeDuelId, ws.matchedGameType, tierId, router, phase]);

  // Handle ALREADY_IN_DUEL error — stop searching and show error state.
  // Elapsed timer stops automatically via useElapsedTimer (phase
  // dependency in `elapsedTimerActive`).
  useEffect(() => {
    if (ws.lastError === 'ALREADY_IN_DUEL' && phase === 'searching') {
      setPhase('error');
    }
  }, [ws.lastError, phase]);

  if (tierId === null) return null;

  // Block access without connected wallet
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

  function handleCancel() {
    // Mark as not joined BEFORE sending queue:leave so the unmount cleanup
    // does not double-send (Bug 3 fix).
    joinedRef.current = false;

    // Reset matchmaking state BEFORE navigating to prevent race condition:
    // server could match the player after queue:leave is sent but before
    // the server processes it. With matchPhase reset to 'idle', any stale
    // match:found arriving after cancel will be ignored by the reducer guard.
    ws.dispatch({ type: 'RESET_MATCH' });
    ws.send({ type: 'queue:leave' });
    router.push('/lobby');
  }

  // Show opponent address — real or bot label
  const opponentAddress = ws.opponent ?? undefined;
  const isFound = phase === 'found';
  const isError = phase === 'error';

  // Show connection warning when WS is not connected
  const isWsReady = ws.state === 'connected';

  return (
    <div
      className={cn(
        'relative flex min-h-[100dvh] flex-col items-center',
        'bg-background px-6 pt-6',
      )}
    >
      {/* Background glow */}
      <div
        className="pointer-events-none absolute left-1/2 top-[180px] -translate-x-1/2"
        aria-hidden="true"
        style={{
          width: 700,
          height: 400,
          borderRadius: '50%',
          background: isFound
            ? 'radial-gradient(ellipse at center, var(--matchmaking-glow-found) 0%, transparent 70%)'
            : 'radial-gradient(ellipse at center, var(--matchmaking-glow-searching) 0%, transparent 70%)',
          transform: `scale(${isFound ? 1 : 0.857})`,
          transition: 'transform 0.8s ease-out, background 0.8s ease-out',
        }}
      />

      {/* Pulse rings (found state) */}
      {isFound && (
        <div
          className="pointer-events-none absolute"
          style={{ top: '50%', left: '50%', transform: 'translate(-50%, -50%)' }}
          aria-hidden="true"
        >
          <PulseRings />
        </div>
      )}

      {/* Nav */}
      <div className="relative z-10 w-full max-w-[1392px]">
        <MatchmakingNav
          balance={balance}
          hideBalance={phase === 'searching' || phase === 'found'}
        />
      </div>

      {/* WS connection status */}
      {!isWsReady && (
        <div className="relative z-10 mt-4">
          <span className="font-body text-[13px] text-warning">Conectando al servidor...</span>
        </div>
      )}

      {/* Context pill */}
      <div className="relative z-10 mt-8">
        <ContextPill
          gameName={assignedGameName}
          GameIcon={AssignedGameIcon}
          entryAmount={tier?.amount ?? '0.00'}
          tierLabel={`Tier ${tierId}`}
        />
      </div>

      {/* Circles */}
      <div className="relative z-10 mt-12">
        <PlayerVsPlayer
          playerAddress={playerAddress}
          opponentAddress={opponentAddress}
          phase={phase === 'error' ? 'searching' : phase}
          isBot={ws.isOpponentBot}
        />
      </div>

      {/* State content */}
      <div className="relative z-10 mt-8 flex flex-col items-center" aria-live="polite">
        <AnimatePresence mode="wait">
          {isError ? (
            <motion.div
              key="error"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="flex flex-col items-center gap-4"
            >
              <p className="font-body text-[15px] text-text-secondary text-center max-w-[320px]">
                Tienes un duelo pendiente. Vuelve al lobby para continuar.
              </p>
              <motion.button
                type="button"
                onClick={() => router.push('/lobby')}
                whileHover={{ scale: 1.03 }}
                whileTap={{ scale: 0.97 }}
                className="rounded-full bg-accent px-6 py-2.5 font-display text-[14px] font-semibold text-accent-foreground transition-colors hover:bg-accent-hover"
              >
                Volver al lobby
              </motion.button>
            </motion.div>
          ) : isFound ? (
            <motion.div
              key="found"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
            >
              <FoundState
                countdown={countdown}
                gameName={assignedGameName}
                isBot={ws.isOpponentBot}
              />
            </motion.div>
          ) : (
            <motion.div
              key="searching"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
            >
              <SearchingState elapsedMs={elapsedMs} onCancel={handleCancel} />
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
