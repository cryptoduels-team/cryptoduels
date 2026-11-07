'use client';

import { GAME_META } from '@cryptoduels/shared/constants/games';
import { GameType, INSTANT_GAME_TYPES, SKILL_GAME_TYPES } from '@cryptoduels/shared/types/duel';
import { AnimatePresence, m } from 'motion/react';
import dynamic from 'next/dynamic';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useRef, useState } from 'react';
import { MOCK_OPPONENT_ADDRESS, MOCK_PLAYER_ADDRESS } from '@/duels/data/duel-constants';
import { getGameIcon } from '@/games/registry';
import { COUNTDOWN_SECONDS, getTierById } from '@/matchmaking/data/matchmaking-data';
import { generateRandomKeyHex } from '@/matchmaking/lib/build-duel-url';
import { ContextPill } from '@/matchmaking/ui/ContextPill';
import { FoundState, PulseRings } from '@/matchmaking/ui/FoundState';
import { MatchmakingNav } from '@/matchmaking/ui/MatchmakingNav';
import { PlayerVsPlayer } from '@/matchmaking/ui/PlayerVsPlayer';
import { SearchingState } from '@/matchmaking/ui/SearchingState';
import { useMountEffect } from '@/shared/hooks/useMountEffect';
import { cn } from '@/shared/lib/cn';
import { IS_MOCK_MODE } from '@/shared/lib/env';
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
  const preselectedGameId = validateGameId(searchParams.get('game'));
  // SKILL_GAME_TYPES is a literal-tuple readonly [3, 4]; widening to
  // `readonly number[]` lets `.includes()` accept the broader GameType union
  // returned by validateGameId. The membership check is the only logic that
  // needs the cast — assignedGameId stays narrowly typed below.
  const isSkillGame =
    preselectedGameId !== null &&
    (SKILL_GAME_TYPES as readonly number[]).includes(preselectedGameId);

  const tier = tierId !== null ? getTierById(tierId) : undefined;
  const playerAddress = address ?? MOCK_PLAYER_ADDRESS;

  const [phase, setPhase] = useState<Phase>('searching');
  const [elapsedMs, setElapsedMs] = useState(0);
  const [countdown, setCountdown] = useState(COUNTDOWN_SECONDS);
  const [assignedGameId, setAssignedGameId] = useState<GameType | null>(
    isSkillGame ? preselectedGameId : null,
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
        chosenGame =
          INSTANT_GAME_TYPES[cryptoRandomInt(INSTANT_GAME_TYPES.length)] ??
          INSTANT_GAME_TYPES[0] ??
          GameType.COIN_FLIP;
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

  if (tierId === null) return null;

  function handleCancel() {
    push('/lobby');
  }

  const isFound = phase === 'found';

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
          transition:
            'transform var(--motion-reveal) var(--motion-ease-reveal), background var(--motion-reveal) var(--motion-ease-reveal)',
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

      <div className="relative z-10 w-full max-w-[1392px]">
        <MatchmakingNav
          balance={balance}
          hideBalance={phase === 'searching' || phase === 'found'}
        />
      </div>

      <div className="relative z-10 mt-8">
        <ContextPill
          gameName={assignedGameName}
          GameIcon={AssignedGameIcon}
          entryAmount={tier?.amount ?? '0.00'}
          tierLabel={`Tier ${tierId}`}
        />
      </div>

      <div className="relative z-10 mt-12">
        <PlayerVsPlayer
          playerAddress={playerAddress}
          opponentAddress={isFound ? MOCK_OPPONENT_ADDRESS : undefined}
          phase={phase}
        />
      </div>

      <div className="relative z-10 mt-8 flex flex-col items-center" aria-live="polite">
        <AnimatePresence mode="wait">
          {isFound ? (
            <m.div
              key="found"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
            >
              <FoundState countdown={countdown} gameName={assignedGameName} />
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
