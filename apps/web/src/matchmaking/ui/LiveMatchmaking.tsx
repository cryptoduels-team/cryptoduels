'use client';

import { GAME_META } from '@cryptoduels/shared/constants/games';
// `type GameType` import is intentionally absent: assignedGameId is already
// narrowed by validateGameId / GameState.matchedGameType, so no `as GameType`
// cast appears below.
import { SKILL_GAME_TYPES } from '@cryptoduels/shared/types/duel';
import { AnimatePresence, m } from 'motion/react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';
import { useAccount } from 'wagmi';
import { CancelledState } from '@/duels/ui/CancelledState';
import { getGameIcon } from '@/games/registry';
import { COUNTDOWN_SECONDS, getTierById } from '@/matchmaking/data/matchmaking-data';
import { useCountdown } from '@/matchmaking/hooks/useCountdown';
import { useElapsedTimer } from '@/matchmaking/hooks/useElapsedTimer';
import {
  type EnterQueueWriter,
  useMatchmakingEntry,
} from '@/matchmaking/hooks/useMatchmakingEntry';
import { buildDuelUrl, generateRandomKeyHex } from '@/matchmaking/lib/build-duel-url';
import { derivePhase, PENDING_TIMEOUT_CODE } from '@/matchmaking/lib/derive-phase';
import { shouldRejoinQueue } from '@/matchmaking/lib/should-rejoin-queue';
import { BotOfferCard } from '@/matchmaking/ui/BotOfferCard';
import { ConfirmingState } from '@/matchmaking/ui/ConfirmingState';
import { FoundState } from '@/matchmaking/ui/FoundState';
import { MatchingState } from '@/matchmaking/ui/MatchingState';
import { MatchmakingHeader } from '@/matchmaking/ui/MatchmakingHeader';
import { SearchingState } from '@/matchmaking/ui/SearchingState';
import { CommitRequiredCard } from '@/queue/ui/CommitRequiredCard';
import { useMountEffect } from '@/shared/hooks/useMountEffect';
import { trackEvent } from '@/shared/lib/analytics';
import { cn } from '@/shared/lib/cn';
import { validateGameId, validateTierId } from '@/shared/lib/validate-params';
import { useWallet } from '@/wallet/context/WalletContext';
import type { WsConnectionState } from '@/ws/hooks/useWebSocket';
import { wsLog } from '@/ws/lib/ws-log';
import { ERROR_DESCRIPTIONS } from '@/ws/state/game-state';
import { useWsContext } from '@/ws/WebSocketProvider';

/** Max wait in 'matching' phase before anti-hang timeout fires.
 * The real path is: submit tx → receipt → log → decode → handler →
 * ack-able delivery by DeliveryManager. 30 s covers the full chain while
 * keeping the UI responsive; the cancel CTA remains available so this is
 * only an anti-hang net, not a forced wait.
 * (Fix 3 — matchmaking feedback hardening: raised from 15 s.) */
export const PENDING_TIMEOUT_MS = 30_000;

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
export function LiveMatchmaking(props: { entryWriter?: EnterQueueWriter } = {}) {
  return (
    <Suspense fallback={<LiveMatchmakingFallback />}>
      <LiveMatchmakingInner entryWriter={props.entryWriter} />
    </Suspense>
  );
}

function LiveMatchmakingInner({ entryWriter }: { entryWriter?: EnterQueueWriter }) {
  const { push, replace } = useRouter();
  // URLSearchParams.get must stay bound to its instance — destructuring loses
  // `this` (engram bugfix/lobby-render-crash).
  const searchParams = useSearchParams();
  const { address, balance } = useWallet();
  // The entry write needs wagmi connected, not just the wallet context: a write
  // issued while the connector is still connecting hangs (observed in tests and
  // would strand a real page load racing the connection).
  const wagmiStatus = useAccount().status;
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
  // A real server error always wins over the local sentinel (Fix 3).
  const [pendingTimedOut, setPendingTimedOut] = useState(false);

  const phase = derivePhase({
    lastError: ws.lastError ?? (pendingTimedOut ? PENDING_TIMEOUT_CODE : null),
    activeDuelId: ws.activeDuelId,
    matchPhase: ws.matchPhase,
    forceCancelledDuelId: ws.forceCancelledDuel?.duelId ?? null,
  });

  // Pending timeout: start a one-shot timer while phase='matching'. The timer
  // fires setPendingTimedOut(true) → re-derive phase as 'confirming'. The effect
  // dep is ws.matchPhase (not derived phase) so the effect doesn't re-run
  // when pendingTimedOut flips and changes the derived phase.
  // react-doctor-disable-next-line react-doctor/no-cascading-set-state -- single boolean state (pendingTimedOut); the setter runs in mutually-exclusive branches (reset on phase change vs. one-shot timeout), never a cascade. useReducer for one boolean would be over-engineering.
  useEffect(() => {
    if (ws.matchPhase !== 'pending') {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- single boolean reset on phase exit; mutually-exclusive branches, non-looping; canonical effect-sync pattern
      setPendingTimedOut(false);
      return;
    }
    const timer = setTimeout(() => {
      setPendingTimedOut(true);
      // Telemetry: the timer firing is a real event worth measuring.
      wsLog.info('match:pending_timeout', { matchPhase: ws.matchPhase, tier: tierId });
      trackEvent('match_pending_timeout', { tier: tierId ?? 0 });
    }, PENDING_TIMEOUT_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [ws.matchPhase, tierId]);

  // Game type is assigned by server for instant games, or pre-selected for skill
  const assignedGameId = ws.matchedGameType ?? preselectedGameId;
  const assignedGameName = assignedGameId !== null ? GAME_META[assignedGameId]?.name : undefined;
  const AssignedGameIcon = assignedGameId !== null ? getGameIcon(assignedGameId) : undefined;

  const joinedRef = useRef(false);
  // Tracks the previous WS connection state so the join effect can detect the
  // rising edge back into 'connected' (a reconnect) vs. the first connect.
  const prevWsStateRef = useRef<WsConnectionState>('disconnected');

  // ADR-0036 T5 follow-up: the commit needs BOTH entries on-chain. Sign the
  // entry here (the lobby QueueSection path signs but never announces; this
  // route announced but never signed) and only join Redis after the receipt.
  // gameType 3/4 are skill games selected in the URL; the instant bucket gets
  // the game from the pairing, and the entry locks only the tier — pass 0-safe
  // gameType for the entry call (vault keys entries by (tierId, gameType)).
  const entryGameType = preselectedGameId ?? 0;
  const entry = useMatchmakingEntry(entryGameType, tierId ?? 0, entryWriter);

  // Countdown drives navigation to /duel. Redirect in onComplete (not useEffect)
  // to satisfy nextjs-no-client-side-redirect (engram #1734 Layer 21).
  // Analytics: fire `duel_created` once when the client learns a duel is matched.
  const isMatchFound = phase === 'found';
  const countdown = useCountdown(isMatchFound, COUNTDOWN_SECONDS, () => {
    // Fire duel_created in the navigation callback (outside render body).
    if (assignedGameId !== null) {
      trackEvent('duel_created', {
        gameType: assignedGameId,
        tier: tierId ?? 0,
      });
    }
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
    if (!entry.entryReady) return;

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
        ...(isSkillGame && preselectedGameId !== null ? { gameType: preselectedGameId } : {}),
      },
    });
  }, [ws.state, ws.matchPhase, tierId, isSkillGame, preselectedGameId, ws.send, entry.entryReady]);

  // Kick the entry signing once, after mount, when the wallet is connected.
  // A failure lands in entry.phase='failed' and the UI shows the mapped error
  // with a retry — the search never arms without a confirmed entry.
  useEffect(() => {
    if (
      tierId === null ||
      !address ||
      entry.entryReady ||
      entry.phase === 'signing' ||
      entry.phase === 'waiting'
    )
      return;
    if (entry.phase === 'failed' || entry.phase === 'sent') return;
    // A write issued while the wagmi connector is still connecting hangs
    // (writeContractAsync never resolves), and a page load can race the
    // connection. Only sign once wagmi itself is connected.
    if (wagmiStatus !== 'connected') return;
    void entry.signEntry();
  }, [wagmiStatus, tierId, address, entry.entryReady, entry.phase, entry.signEntry]);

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
  const isConfirming = phase === 'confirming';
  const isMatching = phase === 'matching';
  const isCancelled = phase === 'cancelled';
  // Constitution #8: the bot offer replaces the searching state while live.
  const isOffering = ws.botOffer !== null && !isFound && !isError && !isConfirming && !isCancelled;
  // Commit UX (queue-entry-payments follow-up): the pairing CTA follows the
  // player — a commit_required arriving while the player is on /matchmaking
  // renders the same create-duel card the lobby shows.
  const isCommitting =
    ws.commitRequired !== null && !isFound && !isError && !isConfirming && !isCancelled;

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
      />

      {/* State content */}
      <div className="relative z-10 mt-8 flex flex-col items-center" aria-live="polite">
        <AnimatePresence mode="wait">
          {isError ? (
            <m.div key="error" {...FADE_PROPS} className="flex flex-col items-center gap-4">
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
            <m.div key="found" {...FADE_PROPS}>
              <FoundState
                countdown={countdown}
                gameName={assignedGameName}
                gameId={assignedGameId ?? undefined}
              />
            </m.div>
          ) : isConfirming ? (
            <m.div key="confirming" {...FADE_PROPS}>
              <ConfirmingState onCancel={handleCancel} />
            </m.div>
          ) : isMatching ? (
            <m.div key="matching" {...FADE_PROPS}>
              <MatchingState onCancel={handleCancel} />
            </m.div>
          ) : isCancelled ? (
            <m.div key="cancelled" {...FADE_PROPS}>
              <CancelledState
                reason={ws.forceCancelledDuel?.reason ?? 'emergency'}
                onPlayAgain={() =>
                  push(`/matchmaking?game=${assignedGameId ?? preselectedGameId}&tier=${tierId}`)
                }
                onBackToLobby={() => push('/lobby')}
              />
            </m.div>
          ) : isCommitting && ws.commitRequired !== null ? (
            <m.div key="commit" {...FADE_PROPS} className="flex justify-center">
              <CommitRequiredCard commitRequired={ws.commitRequired} />
            </m.div>
          ) : isOffering ? (
            <m.div key="bot-offer" {...FADE_PROPS} className="flex justify-center">
              <BotOfferCard />
            </m.div>
          ) : (
            <m.div key="searching" {...FADE_PROPS}>
              <SearchingState elapsedMs={elapsedMs} onCancel={handleCancel} />
            </m.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
