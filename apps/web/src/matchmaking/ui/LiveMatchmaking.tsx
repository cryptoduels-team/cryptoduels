'use client';

import { GAME_META } from '@cryptoduels/shared/constants/games';
import { calculatePrize, TIERS } from '@cryptoduels/shared/constants/tiers';
// `type GameType` import is intentionally absent: assignedGameId is already
// narrowed by validateGameId / GameState.matchedGameType, so no `as GameType`
// cast appears below.
import { SKILL_GAME_TYPES } from '@cryptoduels/shared/types/duel';
import { AnimatePresence, m } from 'motion/react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';
import { formatUnits } from 'viem';
import { getGameIcon } from '@/games/registry';
import { COUNTDOWN_SECONDS, getTierById } from '@/matchmaking/data/matchmaking-data';
import { useCountdown } from '@/matchmaking/hooks/useCountdown';
import { useElapsedTimer } from '@/matchmaking/hooks/useElapsedTimer';
import { buildDuelUrl, generateRandomKeyHex } from '@/matchmaking/lib/build-duel-url';
import { derivePhase, PENDING_TIMEOUT_CODE } from '@/matchmaking/lib/derive-phase';
import { shouldRejoinQueue } from '@/matchmaking/lib/should-rejoin-queue';
import { ConfirmingState } from '@/matchmaking/ui/ConfirmingState';
import { FoundState } from '@/matchmaking/ui/FoundState';
import { MatchingState } from '@/matchmaking/ui/MatchingState';
import { MatchmakingHeader } from '@/matchmaking/ui/MatchmakingHeader';
import { SearchingState } from '@/matchmaking/ui/SearchingState';
import { useMountEffect } from '@/shared/hooks/useMountEffect';
import { trackEvent } from '@/shared/lib/analytics';
import { cn } from '@/shared/lib/cn';
import { formatUSDC } from '@/shared/lib/format';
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
  // Pot and prize come from the shared tier table through its one helper, so
  // the UI cannot drift from the formula SPEC.md §4.1 fixes and the Vault
  // implements. The design frames show different amounts; they are illustrative.
  const tierConfigForAmounts = tierId !== null ? TIERS.find((t) => t.id === tierId) : undefined;
  const potAmount = tierConfigForAmounts ? tierConfigForAmounts.entryAmount * 2n : undefined;
  const prizeAmount = tierConfigForAmounts ? calculatePrize(tierConfigForAmounts) : undefined;
  // Placeholder address used until the !address guard fires below. The value
  // is never reached by the render output (the guard returns earlier in the
  // commit phase). In live mode the wallet must come from useAccount() —
  // there is no mock fallback.
  const playerAddress: `0x${string}` = address ?? '0x0';

  // Phase is fully derived from WebSocket state (engram #1731, #1811).
  // A real server error always wins over the local sentinel (Fix 3).
  const [pendingTimedOut, setPendingTimedOut] = useState(false);

  // Time spent in search before being matched (set by the server).
  // Omitted when the server did not provide it (§S5).
  const [matchTimeS, setMatchTimeS] = useState<number | undefined>(undefined);

  const phase = derivePhase({
    lastError: ws.lastError ?? (pendingTimedOut ? PENDING_TIMEOUT_CODE : null),
    activeDuelId: ws.activeDuelId,
    matchPhase: ws.matchPhase,
  });

  // Pending timeout: start a one-shot timer while phase='matching'. The timer
  // fires setPendingTimedOut(true) → re-derive phase as 'confirming'. The effect
  // dep is ws.matchPhase (not derived phase) so the effect doesn't re-run
  // when pendingTimedOut flips and changes the derived phase.
  // react-doctor-disable-next-line react-doctor/no-cascading-set-state -- one boolean, set in mutually exclusive branches, never a cascade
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

  // Capture match time on the transition to 'found'. Declared here because it
  // reads elapsedMs, which only exists once the timer hook above has run.
  useEffect(() => {
    if (phase === 'found') {
      setMatchTimeS(elapsedMs / 1000);
    }
  }, [phase, elapsedMs]);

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
        ...(isSkillGame && preselectedGameId !== null ? { gameType: preselectedGameId } : {}),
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
  const isConfirming = phase === 'confirming';
  const isMatching = phase === 'matching';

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

      {/* Body — matches frame 02/03 composition, padding [20,64,24,64] */}
      <div className="relative z-10 flex w-full flex-1 flex-col items-center gap-4 px-[64px] pt-[20px] pb-[24px]">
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
                tierLabel={tierId !== null ? `Tier ${tierId}` : undefined}
                stakeLabel={tier?.amount ? `${tier.amount}` : undefined}
                potLabel={potAmount ? `${formatUnits(potAmount, 6)} USDC` : undefined}
                prizeLabel={prizeAmount ? `${formatUnits(prizeAmount, 6)} USDC` : undefined}
                matchTimeS={matchTimeS}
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
          ) : (
            <m.div key="searching" {...FADE_PROPS}>
              <SearchingState
                elapsedMs={elapsedMs}
                onCancel={handleCancel}
                tierLabel={tierId !== null ? `Tier ${tierId}` : undefined}
                playerAddress={playerAddress}
                stakedAmount={
                  tier?.amount
                    ? formatUSDC(BigInt(Math.round(parseFloat(tier.amount) * 1_000_000)))
                    : undefined
                }
              />
            </m.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
