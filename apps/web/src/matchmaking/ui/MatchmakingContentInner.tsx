'use client';

import { GAME_META } from '@cryptoduels/shared/constants/games';
import { calculatePrize, TIERS } from '@cryptoduels/shared/constants/tiers';
import { GameType, SKILL_GAME_TYPES } from '@cryptoduels/shared/types/duel';
import { AnimatePresence, m } from 'motion/react';
import dynamic from 'next/dynamic';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';
import { formatUnits } from 'viem';
import { MOCK_PLAYER_ADDRESS } from '@/duels/data/duel-constants';
import { getGameIcon } from '@/games/registry';
import { COUNTDOWN_SECONDS, getTierById } from '@/matchmaking/data/matchmaking-data';
import { generateRandomKeyHex } from '@/matchmaking/lib/build-duel-url';
import { ContextPill } from '@/matchmaking/ui/ContextPill';
import { FoundState, PulseRings } from '@/matchmaking/ui/FoundState';
import { MatchmakingNav } from '@/matchmaking/ui/MatchmakingNav';
import { SearchingState } from '@/matchmaking/ui/SearchingState';
import { useMountEffect } from '@/shared/hooks/useMountEffect';
import { cn } from '@/shared/lib/cn';
import { IS_MOCK_MODE } from '@/shared/lib/env';
import { formatUSDC } from '@/shared/lib/format';
import { cryptoRandomInt } from '@/shared/lib/random';
import { validateGameId, validateTierId } from '@/shared/lib/validate-params';
import { useWallet } from '@/wallet/context/WalletContext';

/** Mock search duration — only used in mock mode */
const MOCK_SEARCH_DURATION_MS = 5000;

type Phase = 'searching' | 'found';

function MatchmakingFallback() {
  return (
    <div className="flex min-h-[100dvh] items-center justify-center bg-background">
      <p className="font-display text-[16px] text-text-secondary">Cargando matchmaking…</p>
    </div>
  );
}

/**
 * Wraps the inner matchmaking content in a `<Suspense>` boundary so that
 * `useSearchParams()` (called inside `MockMatchmakingContent`) does not force
 * a full client-side bailout (Next.js 16 App Router requirement). The
 * page-level `<Suspense>` in `app/(matchmaking)/matchmaking/page.tsx` remains
 * for defense-in-depth.
 */
export function MatchmakingContentInner() {
  return (
    <Suspense fallback={<MatchmakingFallback />}>
      {IS_MOCK_MODE ? <MockMatchmakingContent /> : <LiveMatchmakingContent />}
    </Suspense>
  );
}

// ─── Live mode: real WebSocket matchmaking ──────────────────────────────

/**
 * Dynamic loader for `LiveMatchmaking` — avoids pulling WS code into mock builds.
 * Uses `next/dynamic` (canonical Next.js code-splitting) instead of a manual
 * `useEffect` + `import()` recipe.
 */
const LiveMatchmakingContent = dynamic(
  () => import('@/matchmaking/ui/LiveMatchmaking').then((mod) => mod.LiveMatchmaking),
  {
    ssr: false,
    loading: () => (
      <div className="flex min-h-[100dvh] items-center justify-center bg-background">
        <p className="font-display text-[16px] text-text-secondary">Conectando…</p>
      </div>
    ),
  },
);

// ─── Mock mode: client-side timers (unchanged from original) ────────────

function MockMatchmakingContent() {
  const { push, replace } = useRouter();
  // URLSearchParams.get is a prototype method — destructuring loses its `this`
  // binding and crashes the page (engram bugfix/lobby-render-crash). Keep the
  // instance bound by retaining it as `searchParams`.
  const searchParams = useSearchParams();
  const { address, balance } = useWallet();

  const tierId = validateTierId(searchParams.get('tier'));
  // START boundary: matchmaking can begin a duel for this game, so retired
  // games are filtered here (lookup contexts keep the full registry).
  const preselectedGameId = validateGameId(searchParams.get('game'));
  const playablePreselectedGameId =
    preselectedGameId !== null && !GAME_META[preselectedGameId]?.retired ? preselectedGameId : null;
  // SKILL_GAME_TYPES is a literal-tuple readonly [3, 4]; widening to
  // `readonly number[]` lets `.includes()` accept the broader GameType union
  // returned by validateGameId. The membership check is the only logic that
  // needs the cast — assignedGameId stays narrowly typed below.
  const isSkillGame =
    playablePreselectedGameId !== null &&
    (SKILL_GAME_TYPES as readonly number[]).includes(playablePreselectedGameId);

  const tier = tierId !== null ? getTierById(tierId) : undefined;
  const _playerAddress = address ?? MOCK_PLAYER_ADDRESS;

  // Pot and prize from the shared tier table.
  const tierConfigForAmounts = tierId !== null ? TIERS.find((t) => t.id === tierId) : undefined;
  const potAmount = tierConfigForAmounts ? tierConfigForAmounts.entryAmount * 2n : undefined;
  const prizeAmount = tierConfigForAmounts ? calculatePrize(tierConfigForAmounts) : undefined;

  const [phase, setPhase] = useState<Phase>('searching');
  const [elapsedMs, setElapsedMs] = useState(0);
  const [countdown, setCountdown] = useState(COUNTDOWN_SECONDS);
  const [assignedGameId, setAssignedGameId] = useState<GameType | null>(
    isSkillGame ? playablePreselectedGameId : null,
  );

  const elapsedTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const countdownRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const assignedGameName = assignedGameId !== null ? GAME_META[assignedGameId]?.name : undefined;
  const AssignedGameIcon = assignedGameId !== null ? getGameIcon(assignedGameId) : undefined;

  useMountEffect(() => {
    if (tierId === null) {
      replace('/lobby');
      return;
    }

    elapsedTimerRef.current = setInterval(() => {
      setElapsedMs((ms) => ms + 1000);
    }, 1000);

    const phaseTimer = setTimeout(() => {
      if (elapsedTimerRef.current) clearInterval(elapsedTimerRef.current);

      // chosenGame is a registered GameType: either preselected (validated)
      // or a random pick from INSTANT_GAME_TYPES (also registered).
      let chosenGame: GameType;
      if (isSkillGame && preselectedGameId !== null) {
        chosenGame = preselectedGameId;
      } else {
        // L6: the queue only assigns active instant games (0/1/2). PPT (5)
        // was retired 2026-10-25, and skill games have separate queues.
        const ACTIVE_INSTANT = [GameType.COIN_FLIP, GameType.DICE, GameType.HIGHER_LOWER];
        chosenGame = ACTIVE_INSTANT[cryptoRandomInt(ACTIVE_INSTANT.length)] ?? GameType.COIN_FLIP;
      }
      setAssignedGameId(chosenGame);
      setPhase('found');

      let count = COUNTDOWN_SECONDS;
      const interval = setInterval(() => {
        count -= 1;
        if (count <= 0) {
          clearInterval(interval);
          countdownRef.current = null;
          push(`/duel?game=${chosenGame}&tier=${tierId}&k=${generateRandomKeyHex()}`);
          return;
        }
        setCountdown(count);
      }, 1000);
      countdownRef.current = interval;
    }, MOCK_SEARCH_DURATION_MS);

    return () => {
      clearTimeout(phaseTimer);
      if (elapsedTimerRef.current) clearInterval(elapsedTimerRef.current);
      if (countdownRef.current) clearInterval(countdownRef.current);
    };
  });

  const isFound = phase === 'found';
  const [matchTimeS, setMatchTimeS] = useState<number | undefined>(undefined);

  // Capture match time on transition to found. Both hooks stay above the early
  // return below: a hook declared after a conditional return changes order
  // between renders, which is exactly what React forbids.
  useEffect(() => {
    if (phase === 'found') {
      setMatchTimeS(elapsedMs / 1000);
    }
  }, [phase, elapsedMs]);

  if (tierId === null) return null;

  function handleCancel() {
    push('/lobby');
  }

  return (
    <div
      className={cn(
        'relative flex min-h-[100dvh] flex-col items-center',
        'bg-background px-6 pt-6',
      )}
    >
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

      {isFound && (
        <div
          className="pointer-events-none absolute"
          style={{ top: '50%', left: '50%', transform: 'translate(-50%, -50%)' }}
          aria-hidden="true"
        >
          <PulseRings />
        </div>
      )}

      <div className="relative z-10 w-full max-w-[1280px]">
        <MatchmakingNav
          balance={balance}
          hideBalance={phase === 'searching' || phase === 'found'}
        />
      </div>

      <div className="relative z-10 flex w-full flex-1 flex-col items-center px-[64px] pt-[20px] pb-[24px]">
        {/* Context pill — same as live mode (always shown) */}
        <div className="mb-2 mt-2">
          <ContextPill
            gameName={assignedGameName}
            GameIcon={AssignedGameIcon}
            entryAmount={tier?.amount ?? '0.00'}
            tierLabel={`Tier ${tierId}`}
          />
        </div>

        <AnimatePresence mode="wait">
          {isFound ? (
            <m.div
              key="found"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
            >
              <FoundState
                countdown={countdown}
                gameName={assignedGameName}
                tierLabel={tierId !== null ? `Tier ${tierId}` : undefined}
                stakeLabel={tier?.amount ? `${tier.amount}` : undefined}
                potLabel={potAmount !== undefined ? `${formatUnits(potAmount, 6)} USDC` : undefined}
                prizeLabel={
                  prizeAmount !== undefined ? `${formatUnits(prizeAmount, 6)} USDC` : undefined
                }
                matchTimeS={matchTimeS}
              />
            </m.div>
          ) : (
            <m.div
              key="searching"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
            >
              <SearchingState
                elapsedMs={elapsedMs}
                onCancel={handleCancel}
                tierLabel={tierId !== null ? `Tier ${tierId}` : undefined}
                gameName={assignedGameName}
                playerAddress={_playerAddress as `0x${string}`}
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
