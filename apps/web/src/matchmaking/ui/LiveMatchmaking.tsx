'use client';

// `type GameType` import intentionally absent: assignedGameId is already narrowed by
// validateGameId / GameState.matchedGameType, so no `as GameType` cast appears below.
import { GAME_META } from '@cryptoduels/shared/constants/games';
import { SKILL_GAME_TYPES } from '@cryptoduels/shared/types/duel';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';
import { getGameIcon } from '@/games/registry';
import { COUNTDOWN_SECONDS, getTierById } from '@/matchmaking/data/matchmaking-data';
import { useCountdown } from '@/matchmaking/hooks/useCountdown';
import { useElapsedTimer } from '@/matchmaking/hooks/useElapsedTimer';
import { buildDuelUrl, generateRandomKeyHex } from '@/matchmaking/lib/build-duel-url';
import { derivePhase, PENDING_TIMEOUT_CODE } from '@/matchmaking/lib/derive-phase';
import { shouldRejoinQueue } from '@/matchmaking/lib/should-rejoin-queue';
import { MatchmakingHeader } from '@/matchmaking/ui/MatchmakingHeader';
import {
  clearEntryConfirmed,
  entryConfirmedRecently,
  entryGraceRemainingMs,
} from '@/queue/use-queue-write';
import { useQueueEntry } from '@/queue/useQueueEntry';
import { useMountEffect } from '@/shared/hooks/useMountEffect';
import { trackEvent } from '@/shared/lib/analytics';
import { cn } from '@/shared/lib/cn';
import { validateGameId, validateTierId } from '@/shared/lib/validate-params';
import { useWallet } from '@/wallet/context/WalletContext';
import type { WsConnectionState } from '@/ws/hooks/useWebSocket';
import { wsLog } from '@/ws/lib/ws-log';
import { ERROR_DESCRIPTIONS } from '@/ws/state/game-state';
import { useWsContext } from '@/ws/WebSocketProvider';
import {
  EntryErrorScreen,
  LiveMatchmakingFallback,
  PENDING_TIMEOUT_MS,
  StateContent,
  WalletRequiredScreen,
} from './live-matchmaking-chrome';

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
  // URLSearchParams.get must stay bound to its instance — destructuring loses `this` (engram bugfix/lobby-render-crash).
  const searchParams = useSearchParams();
  const { address, balance } = useWallet();
  const ws = useWsContext();
  // lobby-one-button: the on-chain entry is signed by the lobby CTA; this route only announces.
  const {
    entry,
    error: entryError,
    isLoading: entryLoading,
    isFetching: entryFetching,
    settled: entrySettled,
    entryRaw,
    entryRawAtCommit,
    refetch: refetchEntry,
  } = useQueueEntry();
  const hasLiveEntry = entry?.active === true; // `entry === null` = read pending
  const noLiveEntry = entry !== null && !entry.active;
  const tierId = validateTierId(searchParams.get('tier'));
  const preselectedGameId = validateGameId(searchParams.get('game'));
  // SKILL_GAME_TYPES is a readonly [3, 4]; widened so `.includes()` takes the GameType union.
  const isSkillGame =
    preselectedGameId !== null &&
    (SKILL_GAME_TYPES as readonly number[]).includes(preselectedGameId);

  const tier = tierId !== null ? getTierById(tierId) : undefined;
  // Placeholder address until the !address guard fires; never rendered. Live mode:
  // the wallet must come from useAccount() — there is no mock fallback.
  const playerAddress: `0x${string}` = address ?? '0x0';

  // Phase fully derives from WebSocket state; a real server error wins over the local sentinel.
  const [pendingTimedOut, setPendingTimedOut] = useState(false);

  const phase = derivePhase({
    lastError: ws.lastError ?? (pendingTimedOut ? PENDING_TIMEOUT_CODE : null),
    activeDuelId: ws.activeDuelId,
    matchPhase: ws.matchPhase,
    forceCancelledDuelId: ws.forceCancelledDuel?.duelId ?? null,
  });

  const joinedRef = useRef(false);
  // R2-M1 race fix: recoveryPending holds the bounce from arm to settle —
  // mount-post-expiry never arms, so those immediately bounce.
  const [recoveryPending, setRecoveryPending] = useState(false);
  // Tracks the previous WS state so the join effect detects the rising edge into 'connected' (reconnect) vs. first connect.
  const prevWsStateRef = useRef<WsConnectionState>('disconnected');

  // S5 predicate (effect + render): no live entry while still searching.
  // New gate clauses go HERE, once; the join gate mirrors it via hasLiveEntry
  // (opposite polarity). Stale reads converge via useQueueEntry's refetch —
  // evicting on the stale snapshot is the bounce-leave-rejoin loop (obs 6990).
  // !entryFetching guards the background revalidation on mount (also the real
  // remount guard); !joinedRef: a shipped queue:join must never be evicted
  // (unmount cleanup would send queue:leave); entrySettled excludes the
  // never-resolved state; entryRaw===entryRawAtCommit holds while a settled
  // raw is one render ahead of the parsed entry (converged recovery).
  const noLiveEntrySearching =
    address &&
    !joinedRef.current &&
    !entryLoading &&
    !entryFetching &&
    entrySettled &&
    noLiveEntry &&
    entryRaw === entryRawAtCommit &&
    // Receipt outranks the read (entryConfirmedRecently): a zero read right
    // after paying is node lag (director, 2026-12-01); real absence still
    // bounces (window 30s). A pending recovery re-judgement keeps holding —
    // bouncing before its settle re-introduces the loop (R2-M1).
    !entryConfirmedRecently() &&
    !recoveryPending &&
    phase === 'searching' &&
    ws.commitRequired === null;

  // Pending timeout: a one-shot timer while ws.matchPhase='pending' flips pendingTimedOut
  // → phase re-derived as 'confirming'. Dep is ws.matchPhase (not the derived phase) so
  // the pendingTimedOut flip doesn't re-run the effect.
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

  // Countdown drives navigation to /duel; redirect in onComplete (not useEffect) per
  // nextjs-no-client-side-redirect; fires `duel_created` once on match.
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
      wsLog.error('matchmaking:countdown_no_target', {
        activeDuelId: duelId,
        matchedGameType: ws.matchedGameType,
        preselectedGameId,
        matchPhase: ws.matchPhase,
      });
      push('/lobby');
      return;
    }
    // Flip before navigation so unmount cleanup skips queue:leave.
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

  // Elapsed timer: only ticks while phase='searching' AND the server confirms; WS hiccups don't reset it.
  const elapsedTimerActive = phase === 'searching' && ws.matchPhase === 'searching';
  const elapsedMs = useElapsedTimer(elapsedTimerActive);

  // Mount: redirect if no tier; cleanup sends queue:leave on unmount (unless handleCancel / countdown cleared joinedRef first).
  useMountEffect(() => {
    if (tierId === null) {
      replace('/lobby');
      return;
    }
    return () => {
      if (joinedRef.current) {
        ws.send({ type: 'queue:leave' });
        ws.dispatch({ type: 'RESET_MATCH' });
        // Same leave-intent contract as handleCancel: the stamp must not
        // outlive a real leave (R1 dedupe — symmetry, not fund risk: the
        // entry is on-chain alive ≤30s, but the contract is cleaner true).
        clearEntryConfirmed();
      }
    };
  });

  // Send queue:join on connect, AND re-send after a reconnect: the first join is gated
  // by joinedRef (idempotent); the worker drops the player once its queue grace period
  // elapses, so a silent reconnect would leave the client "searching" loop.
  useEffect(() => {
    const prevState = prevWsStateRef.current;
    prevWsStateRef.current = ws.state;
    if (tierId === null) return;

    // No queue:join without a live on-chain entry (single door, ADR-0036 T5);
    // phase/commitRequired clauses mirror the S5 bounce predicate below.
    const firstJoin =
      ws.state === 'connected' &&
      !joinedRef.current &&
      hasLiveEntry &&
      phase === 'searching' &&
      ws.commitRequired === null;
    const reJoin =
      hasLiveEntry &&
      shouldRejoinQueue({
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
  }, [
    ws.state,
    ws.matchPhase,
    phase,
    ws.commitRequired,
    tierId,
    isSkillGame,
    preselectedGameId,
    hasLiveEntry,
    ws.send,
  ]);

  // S5 bounce: no live entry while still searching → /lobby. joinedRef is
  // read INSIDE the effect: the join effect (same commit) may have already
  // flipped it — evicting on the render-time snapshot bounced the player
  // before the join ran (obs 6990, option-B runs).
  useEffect(() => {
    if (noLiveEntrySearching && !joinedRef.current) {
      replace('/lobby');
    }
  }, [noLiveEntrySearching, replace]);

  // Grace recovery (R1-H1): nothing else re-renders this page after a
  // confirmed signature — without the window-close refetch a player stays on
  // "Buscando" with escrowed funds. One-shot; recoveryPending gates the bounce.
  useEffect(() => {
    if (!entrySettled || !noLiveEntry || phase !== 'searching') return;
    const remaining = entryGraceRemainingMs();
    if (remaining === 0) return;
    setRecoveryPending(true);
    const timer = setTimeout(() => {
      // .finally, not then/catch (JD-M-1806): a refetch that settles with
      // changed-but-inactive data (expired struct, post-releaseExpiredEntry
      // zero) or errors must also release — refetch() never rejects (TanStack attaches promise.catch(noop)) — the old identity discriminator
      // latched recoveryPending forever. The re-judgement is the S5 gate:
      // the parse reflects the raw (entryRaw===entryRawAtCommit) and the
      // stamp is past its window.
      void refetchEntry().finally(() => setRecoveryPending(false));
    }, remaining);
    return () => {
      clearTimeout(timer);
      setRecoveryPending(false);
    };
  }, [entrySettled, noLiveEntry, phase, refetchEntry]);

  if (tierId === null) return null;

  if (entryError !== null) {
    return (
      <EntryErrorScreen
        error={entryError}
        onBack={() => push('/lobby')}
        onRetry={() => void refetchEntry()}
      />
    );
  }

  // No live entry → the S5 redirect owns this URL: render nothing.
  // Same ref-time gate as the bounce effect above (first-render race).
  if (noLiveEntrySearching && !joinedRef.current) {
    return null;
  }

  // Block access without connected wallet
  if (!address) {
    return <WalletRequiredScreen onBack={() => push('/lobby')} />;
  }

  function handleCancel() {
    joinedRef.current = false; // prevent unmount double-send
    ws.dispatch({ type: 'RESET_MATCH' });
    ws.send({ type: 'queue:leave' });
    // A real leave: the grace stamp must not outlive the entry it vouched for.
    clearEntryConfirmed();
    push('/lobby');
  }

  // Show opponent address — real or bot label
  const opponentAddress = ws.opponent ?? undefined;
  const isFound = phase === 'found';
  const isError = phase === 'error';
  const isConfirming = phase === 'confirming';
  const isMatching = phase === 'matching';
  const isCancelled = phase === 'cancelled';
  // The bot offer replaces the searching state while live.
  const isOffering = ws.botOffer !== null && !isFound && !isError && !isConfirming && !isCancelled;
  // Commit UX: a commit_required on /matchmaking renders the same create-duel card the lobby shows.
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
        <StateContent
          isError={isError}
          errorDescription={
            (ws.lastError && ERROR_DESCRIPTIONS[ws.lastError]) ??
            'No se pudo emparejar. Vuelve al lobby e intenta de nuevo.'
          }
          isFound={isFound}
          isConfirming={isConfirming}
          isMatching={isMatching}
          isCancelled={isCancelled}
          isCommitting={isCommitting}
          isOffering={isOffering}
          countdown={countdown}
          assignedGameName={assignedGameName}
          assignedGameId={assignedGameId}
          onCancel={handleCancel}
          onPlayAgain={() =>
            push(`/matchmaking?game=${assignedGameId ?? preselectedGameId}&tier=${tierId}`)
          }
          onBackToLobby={() => push('/lobby')}
          commitRequired={ws.commitRequired}
          reason={ws.forceCancelledDuel?.reason ?? 'emergency'}
          elapsedMs={elapsedMs}
        />
      </div>
    </div>
  );
}
