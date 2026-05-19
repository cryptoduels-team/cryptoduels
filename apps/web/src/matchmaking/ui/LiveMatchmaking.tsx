'use client';

import { GAME_META } from '@cryptoduels/shared/src/constants/games';
// `type GameType` import is intentionally absent: assignedGameId is already
// narrowed by validateGameId / GameState.matchedGameType, so no `as GameType`
// cast appears below.
import { SKILL_GAME_TYPES } from '@cryptoduels/shared/src/types/duel';
import { AnimatePresence, m } from 'motion/react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef } from 'react';
import { getGameIcon } from '@/games/registry';
import { COUNTDOWN_SECONDS, getTierById } from '@/matchmaking/data/matchmaking-data';
import { useBotOfferHandler } from '@/matchmaking/hooks/useBotOfferHandler';
import { useCountdown } from '@/matchmaking/hooks/useCountdown';
import { useElapsedTimer } from '@/matchmaking/hooks/useElapsedTimer';
import { buildDuelUrl, generateRandomKeyHex } from '@/matchmaking/lib/build-duel-url';
import { BotOfferState } from '@/matchmaking/ui/BotOfferState';
import { ContextPill } from '@/matchmaking/ui/ContextPill';
import { FoundState, PulseRings } from '@/matchmaking/ui/FoundState';
import { MatchmakingNav } from '@/matchmaking/ui/MatchmakingNav';
import { PlayerVsPlayer } from '@/matchmaking/ui/PlayerVsPlayer';
import { SearchingState } from '@/matchmaking/ui/SearchingState';
import { useMountEffect } from '@/shared/hooks/useMountEffect';
import { cn } from '@/shared/lib/cn';
import { validateGameId, validateTierId } from '@/shared/lib/validate-params';
import { useWallet } from '@/wallet/context/WalletContext';
import { ERROR_DESCRIPTIONS } from '@/ws/state/game-reducer';
import { useWsContext } from '@/ws/WebSocketProvider';

type Phase = 'searching' | 'offered' | 'found' | 'error';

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
  const { push, replace } = useRouter();
  // URLSearchParams.get must stay bound to its instance — destructuring loses
  // `this` (engram bugfix/lobby-render-crash).
  const searchParams = useSearchParams();
  const { address, balance } = useWallet();
  const ws = useWsContext();

  const tierId = validateTierId(searchParams.get('tier'));
  const preselectedGameId = validateGameId(searchParams.get('game'));
  // SKILL_GAME_TYPES is a literal-tuple readonly [3, 4]; widen to readonly
  // number[] so `.includes()` accepts the broader GameType union.
  const isSkillGame =
    preselectedGameId !== null &&
    (SKILL_GAME_TYPES as readonly number[]).includes(preselectedGameId);

  const tier = tierId !== null ? getTierById(tierId) : undefined;
  // Placeholder address used until the !address guard fires below. The value
  // is never reached by the render output (the guard returns earlier in the
  // commit phase). In live mode the wallet must come from useAccount() —
  // there is no mock fallback.
  const playerAddress: `0x${string}` = address ?? '0x0';

  // Phase is fully derived from external state (WebSocket reducer + ws.lastError)
  // — no useEffect-driven sync. Any server error maps to 'error' (not just
  // ALREADY_IN_DUEL) so the user always sees a recovery surface instead of a
  // frozen 'searching' spinner. Error wins over found defensively.
  //
  // Layer 20 (engram #1731): instant-resolved games (Cara o cruz, dado) advance
  // the match through `matched → resolving → resolved` in one server tick. When
  // those WS messages arrive in the same React batched update, treating only
  // `matched` as `'found'` causes the UI to skip FoundState entirely — the
  // reducer's final state is `'resolving'` (or `'resolved'`), `derivePhase`
  // falls through to `'searching'`, and "¡Oponente encontrado!" never renders.
  // Fix: once we have an active duel ID AND the server has progressed at least
  // to `matched`, stay on `'found'` for the full countdown lifetime. The
  // navigation to `/duel` runs from `useCountdown.onComplete`, so the user
  // sees the found-state UI through the resolve-in-flight phase.
  const POST_MATCH_PHASES: ReadonlyArray<typeof ws.matchPhase> = [
    'matched',
    'resolving',
    'resolved',
  ];
  function derivePhase(): Phase {
    if (ws.lastError !== null) return 'error';
    if (ws.activeDuelId !== null && POST_MATCH_PHASES.includes(ws.matchPhase))
      return 'found';
    if (ws.matchPhase === 'offered') return 'offered';
    return 'searching';
  }
  const phase: Phase = derivePhase();

  // Game type is assigned by server for instant games, or pre-selected for skill
  const assignedGameId = ws.matchedGameType ?? preselectedGameId;
  const assignedGameName =
    assignedGameId !== null ? GAME_META[assignedGameId]?.name : undefined;
  const AssignedGameIcon = assignedGameId !== null ? getGameIcon(assignedGameId) : undefined;

  const joinedRef = useRef(false);

  // Countdown drives the navigation to /duel. The redirect lives in onComplete
  // (an event handler), NOT in a useEffect — that satisfies react-doctor's
  // `nextjs-no-client-side-redirect` without resorting to suppression directives.
  const isMatchFound = phase === 'found';
  const countdown = useCountdown(isMatchFound, COUNTDOWN_SECONDS, () => {
    const targetTier = tierId ?? 0;
    const duelId = ws.activeDuelId;
    if (!duelId || assignedGameId === null) {
      // Race: duel cancelled / RESET_MATCH absorbed mid-countdown, or the
      // server skipped sending matchedGameType. Logging makes this visible
      // instead of silently navigating; redirect to /lobby beats freezing
      // the FoundState UI on "0".
      console.error(
        JSON.stringify({
          action: 'matchmaking:countdown_no_target',
          activeDuelId: duelId,
          matchedGameType: ws.matchedGameType,
          preselectedGameId,
          matchPhase: ws.matchPhase,
        }),
      );
      push('/lobby');
      return;
    }
    // Mark as "left the queue successfully via match" BEFORE the navigation
    // so the unmount cleanup (return () in useMountEffect below) does NOT
    // dispatch RESET_MATCH / send queue:leave. Without this, the cleanup
    // wipes `ws.opponent` and `ws.activeDuelId` exactly when /duel needs
    // them — the duel page then renders the LiveDuelFallback ("Cargando
    // duelo…") indefinitely because `opponentAddress === null`. Mirrors
    // the pattern in handleCancel / handleDeclineBot, which both flip
    // this ref before pushing to /lobby. Engram #1734 (Layer 21).
    joinedRef.current = false;
    // assignedGameId is GameType — narrowed by validateGameId and
    // GameState.matchedGameType. No cast required.
    push(
      buildDuelUrl({
        gameId: assignedGameId,
        tierId: targetTier,
        duelId,
        randomKeyHex: generateRandomKeyHex(),
      }),
    );
  });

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

  // Bot offer handler — Property #8 consent flow. Reset on every phase change
  // OUT of 'offered' so the user can act on the next offer cleanly.
  const botOfferHandler = useBotOfferHandler(ws.send);
  useEffect(() => {
    if (phase !== 'offered') botOfferHandler.reset();
  }, [phase, botOfferHandler]);

  // Join the queue on mount
  useMountEffect(() => {
    if (tierId === null) {
      replace('/lobby');
      return;
    }

    // Wait for WS to be connected before sending queue:join
    // The effect will re-check when ws.state changes
    return () => {
      // useCountdown owns its own interval cleanup — nothing to clear here.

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
          ? { gameType: preselectedGameId }
          : {}),
      },
    });
  }, [ws.state, tierId, isSkillGame, preselectedGameId, ws.send]);

  // (phase transitions are derived above — no useEffect-driven sync needed.)

  if (tierId === null) return null;

  // Block access without connected wallet
  if (!address) {
    return (
      <div className="flex min-h-[100dvh] flex-col items-center justify-center gap-4 bg-background px-6">
        <p className="font-body text-[15px] text-text-secondary">Conecta tu billetera para jugar</p>
        <m.button
          type="button"
          onClick={() => push('/lobby')}
          whileHover={{ scale: 1.03 }}
          whileTap={{ scale: 0.97 }}
          className="rounded-full bg-accent px-6 py-2.5 font-display text-[14px] font-semibold text-accent-foreground transition-colors hover:bg-accent-hover"
        >
          Volver al lobby
        </m.button>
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
    push('/lobby');
  }

  // Show opponent address — real or bot label
  const opponentAddress = ws.opponent ?? undefined;
  const isFound = phase === 'found';
  const isError = phase === 'error';
  const isOffered = phase === 'offered';

  function handleAcceptBot() {
    botOfferHandler.acceptBotOffer();
  }

  function handleDeclineBot() {
    // Mirror handleCancel: mark not-joined, reset client state so the unmount
    // cleanup does not double-send queue:leave (the handler already sends it).
    joinedRef.current = false;
    botOfferHandler.declineBotOffer();
    ws.dispatch({ type: 'RESET_MATCH' });
    push('/lobby');
  }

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
          <span className="font-body text-[13px] text-warning">Conectando al servidor…</span>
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
          phase={phase === 'found' ? 'found' : 'searching'}
          isBot={ws.isOpponentBot}
        />
      </div>

      {/* State content */}
      <div className="relative z-10 mt-8 flex flex-col items-center" aria-live="polite">
        <AnimatePresence mode="wait">
          {isError ? (
            <m.div
              key="error"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="flex flex-col items-center gap-4"
            >
              <p className="font-body text-[15px] text-text-secondary text-center max-w-[320px]">
                {(ws.lastError && ERROR_DESCRIPTIONS[ws.lastError]) ??
                  'No se pudo emparejar. Vuelve al lobby e intenta de nuevo.'}
              </p>
              <m.button
                type="button"
                onClick={() => push('/lobby')}
                whileHover={{ scale: 1.03 }}
                whileTap={{ scale: 0.97 }}
                className="rounded-full bg-accent px-6 py-2.5 font-display text-[14px] font-semibold text-accent-foreground transition-colors hover:bg-accent-hover"
              >
                Volver al lobby
              </m.button>
            </m.div>
          ) : isFound ? (
            <m.div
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
            </m.div>
          ) : isOffered ? (
            <m.div
              key="offered"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
            >
              <BotOfferState
                expiresInMs={ws.botOfferExpiresInMs ?? 0}
                elapsedSeconds={Math.floor(elapsedMs / 1000)}
                onAccept={handleAcceptBot}
                onDecline={handleDeclineBot}
              />
            </m.div>
          ) : (
            <m.div
              key="searching"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
            >
              <SearchingState elapsedMs={elapsedMs} onCancel={handleCancel} />
            </m.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
