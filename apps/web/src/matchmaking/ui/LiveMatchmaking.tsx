'use client';

import { GAME_META } from '@cryptoduels/shared/src/constants/games';
// `type GameType` import is intentionally absent: assignedGameId is already
// narrowed by validateGameId / GameState.matchedGameType, so no `as GameType`
// cast appears below.
import { SKILL_GAME_TYPES } from '@cryptoduels/shared/src/types/duel';
import { AnimatePresence, m } from 'motion/react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';
import { getGameIcon } from '@/games/registry';
import { COUNTDOWN_SECONDS, getTierById } from '@/matchmaking/data/matchmaking-data';
import { useBotOfferHandler } from '@/matchmaking/hooks/useBotOfferHandler';
import { useCountdown } from '@/matchmaking/hooks/useCountdown';
import { useElapsedTimer } from '@/matchmaking/hooks/useElapsedTimer';
import { buildDuelUrl, generateRandomKeyHex } from '@/matchmaking/lib/build-duel-url';
import { derivePhase } from '@/matchmaking/lib/derive-phase';
import { shouldRejoinQueue } from '@/matchmaking/lib/should-rejoin-queue';
import { BotOfferState } from '@/matchmaking/ui/BotOfferState';
import { FoundState } from '@/matchmaking/ui/FoundState';
import { MatchingState } from '@/matchmaking/ui/MatchingState';
import { MatchmakingHeader } from '@/matchmaking/ui/MatchmakingHeader';
import { SearchingState } from '@/matchmaking/ui/SearchingState';
import { useMountEffect } from '@/shared/hooks/useMountEffect';
import { cn } from '@/shared/lib/cn';
import { validateGameId, validateTierId } from '@/shared/lib/validate-params';
import { useWallet } from '@/wallet/context/WalletContext';
import type { WsConnectionState } from '@/ws/hooks/useWebSocket';
import { ERROR_DESCRIPTIONS } from '@/ws/state/game-reducer';
import { useWsContext } from '@/ws/WebSocketProvider';

/** Max wait in 'matching' phase before error recovery (engram #1811). */
export const PENDING_TIMEOUT_MS = 15_000;

// Shared fade transition for the state panels inside the AnimatePresence below.
// Each panel keeps its own literal `key` and varies only its children.
const FADE_PROPS = {
  initial: { opacity: 0 },
  animate: { opacity: 1 },
  exit: { opacity: 0 },
} as const;

function LiveMatchmakingFallback() {
  return (
    <div className="flex min-h-[100dvh] items-center justify-center bg-background">
      <p className="font-display text-[16px] text-text-secondary">Conectando…</p>
    </div>
  );
}

/**
 * Live matchmaking — connects to the worker via WebSocket.
 * Wraps inner component in Suspense for Next.js App Router useSearchParams().
 * Flow: queue:join → match:pending → match:found → countdown → /duel.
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

  // Phase is fully derived from WebSocket state (engram #1731, #1811).
  // pendingTimedOut flips after PENDING_TIMEOUT_MS in 'matching', forcing 'error'.
  const [pendingTimedOut, setPendingTimedOut] = useState(false);

  const phase = derivePhase({
    lastError: pendingTimedOut ? 'PENDING_TIMEOUT' : ws.lastError,
    activeDuelId: ws.activeDuelId,
    matchPhase: ws.matchPhase,
  });

  // Pending timeout: start a one-shot timer while phase='matching'. The timer
  // fires setPendingTimedOut(true) → re-derive phase as 'error'. The effect
  // dep is ws.matchPhase (not derived phase) so the effect doesn't re-run
  // when pendingTimedOut flips and changes the derived phase.
  // react-doctor-disable-next-line react-doctor/no-cascading-set-state -- single boolean state (pendingTimedOut); the setter runs in mutually-exclusive branches (reset on phase change vs. one-shot timeout), never a cascade. useReducer for one boolean would be over-engineering.
  useEffect(() => {
    if (ws.matchPhase !== 'pending') {
      // react-doctor-disable-next-line react-hooks-js/set-state-in-effect -- single boolean reset on phase exit; mutually-exclusive branches, non-looping; canonical effect-sync pattern
      setPendingTimedOut(false);
      return;
    }
    const timer = setTimeout(() => {
      setPendingTimedOut(true);
    }, PENDING_TIMEOUT_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [ws.matchPhase]);

  // Game type is assigned by server for instant games, or pre-selected for skill
  const assignedGameId = ws.matchedGameType ?? preselectedGameId;
  const assignedGameName =
    assignedGameId !== null ? GAME_META[assignedGameId]?.name : undefined;
  const AssignedGameIcon = assignedGameId !== null ? getGameIcon(assignedGameId) : undefined;

  const joinedRef = useRef(false);
  // Tracks the previous WS connection state so the join effect can detect the
  // rising edge back into 'connected' (a reconnect) vs. the first connect.
  const prevWsStateRef = useRef<WsConnectionState>('disconnected');

  // Countdown drives navigation to /duel. Redirect in onComplete (not useEffect)
  // to satisfy nextjs-no-client-side-redirect (engram #1734 Layer 21).
  const isMatchFound = phase === 'found';
  const countdown = useCountdown(isMatchFound, COUNTDOWN_SECONDS, () => {
    const targetTier = tierId ?? 0;
    const duelId = ws.activeDuelId;
    if (!duelId || assignedGameId === null) {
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
    // Flip before navigation so unmount cleanup skips queue:leave (engram #1734).
    joinedRef.current = false;
    push(
      buildDuelUrl({
        gameId: assignedGameId,
        tierId: targetTier,
        duelId,
        randomKeyHex: generateRandomKeyHex(),
      }),
    );
  });

  // Elapsed timer: only ticks while phase='searching' AND server confirms searching.
  // WS hiccups don't reset time — matchPhase survives reconnects.
  const elapsedTimerActive = phase === 'searching' && ws.matchPhase === 'searching';
  const elapsedMs = useElapsedTimer(elapsedTimerActive);

  // Bot offer handler — Property #8 consent flow. Reset on every phase change
  // OUT of 'offered' so the user can act on the next offer cleanly.
  const botOfferHandler = useBotOfferHandler(ws.send);
  useEffect(() => {
    if (phase !== 'offered') botOfferHandler.reset();
  }, [phase, botOfferHandler]);

  // Mount: redirect if no tier; cleanup sends queue:leave on unmount (unless
  // handleCancel / countdown navigation cleared joinedRef first).
  useMountEffect(() => {
    if (tierId === null) {
      replace('/lobby');
      return;
    }
    return () => {
      if (joinedRef.current) {
        ws.send({ type: 'queue:leave' });
        ws.dispatch({ type: 'RESET_MATCH' });
      }
    };
  });

  // Send queue:join on connect, AND re-send after a reconnect. The first join
  // is gated by joinedRef (idempotent). A reconnect re-announces because the
  // worker drops the player from the queue once its grace period elapses, so a
  // silent reconnect would otherwise leave the client "searching" with no
  // server-side entry — the contador-00:00 / re-Sign-in loop the director hit.
  useEffect(() => {
    const prevState = prevWsStateRef.current;
    prevWsStateRef.current = ws.state;
    if (tierId === null) return;

    const firstJoin = ws.state === 'connected' && !joinedRef.current;
    const reJoin = shouldRejoinQueue({
      prevState,
      state: ws.state,
      hasJoined: joinedRef.current,
      matchPhase: ws.matchPhase,
    });
    if (!firstJoin && !reJoin) return;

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
  }, [ws.state, ws.matchPhase, tierId, isSkillGame, preselectedGameId, ws.send]);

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
    joinedRef.current = false; // prevent unmount double-send
    ws.dispatch({ type: 'RESET_MATCH' });
    ws.send({ type: 'queue:leave' });
    push('/lobby');
  }

  // Show opponent address — real or bot label
  const opponentAddress = ws.opponent ?? undefined;
  const isFound = phase === 'found';
  const isError = phase === 'error';
  const isOffered = phase === 'offered';
  const isMatching = phase === 'matching';

  function handleAcceptBot() {
    botOfferHandler.acceptBotOffer();
  }

  function handleDeclineBot() {
    joinedRef.current = false; // mirror handleCancel (no double-send)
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
      <MatchmakingHeader
        isFound={isFound}
        balance={balance}
        phase={phase}
        isWsReady={isWsReady}
        assignedGameName={assignedGameName}
        AssignedGameIcon={AssignedGameIcon}
        entryAmount={tier?.amount ?? '0.00'}
        tierId={tierId}
        playerAddress={playerAddress}
        opponentAddress={opponentAddress}
        isBot={ws.isOpponentBot}
      />

      {/* State content */}
      <div className="relative z-10 mt-8 flex flex-col items-center" aria-live="polite">
        <AnimatePresence mode="wait">
          {isError ? (
            <m.div
              key="error"
              {...FADE_PROPS}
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
              {...FADE_PROPS}
            >
              <FoundState
                countdown={countdown}
                gameName={assignedGameName}
                isBot={ws.isOpponentBot}
              />
            </m.div>
          ) : isMatching ? (
            <m.div
              key="matching"
              {...FADE_PROPS}
            >
              <MatchingState onCancel={handleCancel} />
            </m.div>
          ) : isOffered ? (
            <m.div
              key="offered"
              {...FADE_PROPS}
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
              {...FADE_PROPS}
            >
              <SearchingState elapsedMs={elapsedMs} onCancel={handleCancel} />
            </m.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
