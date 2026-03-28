'use client';

import { useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import { cn } from '@/shared/lib/cn';
import { validateGameId, validateTierId } from '@/shared/lib/validate-params';
import { MatchmakingNav } from '@/matchmaking/ui/MatchmakingNav';
import { ContextPill } from '@/matchmaking/ui/ContextPill';
import { PlayerVsPlayer } from '@/matchmaking/ui/PlayerVsPlayer';
import { SearchingState } from '@/matchmaking/ui/SearchingState';
import { FoundState, PulseRings } from '@/matchmaking/ui/FoundState';
import { GAME_META } from '@cryptoduels/shared/src/constants/games';
import { GameType, INSTANT_GAME_TYPES, SKILL_GAME_TYPES } from '@cryptoduels/shared/src/types/duel';
// @security All mock modules below have assertMockMode() at module scope —
// they throw in production builds regardless of env var misconfiguration.
import {
  SEARCH_DURATION_MS,
  COUNTDOWN_SECONDS,
  MOCK_OPPONENT_ADDRESS,
  getTierById,
} from '@/matchmaking/data/mock-matchmaking';
import { MOCK_PLAYER_ADDRESS } from '@/duels/data/mock-duel';
import { getGameIcon } from '@/games/registry';
import { useWallet } from '@/wallet/context/MockWalletProvider';
import { useMountEffect } from '@/shared/hooks/useMountEffect';

type Phase = 'searching' | 'found';

// INSTANT_GAME_TYPES imported from shared — single source of truth

/** Requires `<Suspense>` boundary in parent — provided by `app/(matchmaking)/matchmaking/page.tsx`. */
export function MatchmakingContent() {
  const router = useRouter();
  const params = useSearchParams();
  const { address, balance } = useWallet();

  // tierId always from URL — game is assigned by server (mock: random) for instant,
  // or pre-selected for skill games (e.g. ?game=3 for chess).
  const tierId = validateTierId(params.get('tier'));
  const preselectedGameId = validateGameId(params.get('game'));
  const isSkillGame = preselectedGameId !== null
    && (SKILL_GAME_TYPES as readonly number[]).includes(preselectedGameId);

  const tier = tierId !== null ? getTierById(tierId) : undefined;
  const playerAddress = address ?? MOCK_PLAYER_ADDRESS;

  const [phase, setPhase] = useState<Phase>('searching');
  const [elapsedMs, setElapsedMs] = useState(0);
  const [countdown, setCountdown] = useState(COUNTDOWN_SECONDS);
  const [assignedGameId, setAssignedGameId] = useState<number | null>(
    isSkillGame ? preselectedGameId : null,
  );

  const elapsedTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const countdownRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Derived from assignedGameId once known
  const assignedGameName =
    assignedGameId !== null ? GAME_META[assignedGameId as GameType]?.name : undefined;
  const AssignedGameIcon =
    assignedGameId !== null ? getGameIcon(assignedGameId) : undefined;

  // External system sync: start all timers on mount.
  // Phase transitions and navigation happen inside callbacks (event-driven),
  // avoiding effects that watch React state.
  useMountEffect(() => {
    if (tierId === null) {
      router.replace('/lobby');
      return;
    }

    // Tick elapsed time while searching
    elapsedTimerRef.current = setInterval(() => {
      setElapsedMs((ms) => ms + 1000);
    }, 1000);

    // Auto-transition to found after SEARCH_DURATION_MS; then start countdown
    const phaseTimer = setTimeout(() => {
      // Stop the elapsed timer when match is found
      if (elapsedTimerRef.current) clearInterval(elapsedTimerRef.current);

      // Determine game: preselected for skill games, random for instant
      let chosenGame: number;
      if (isSkillGame && preselectedGameId !== null) {
        chosenGame = preselectedGameId;
      } else {
        // Mock only — modulo bias (~0.4%) acceptable here.
        // Production: server uses rejection sampling or VRF-based assignment.
        const buf = new Uint8Array(1);
        crypto.getRandomValues(buf);
        chosenGame = INSTANT_GAME_TYPES[buf[0]! % INSTANT_GAME_TYPES.length]!;
      }
      setAssignedGameId(chosenGame);

      setPhase('found');

      // Start countdown directly in the phase callback — no effect watching phase.
      let count = COUNTDOWN_SECONDS;
      const interval = setInterval(() => {
        count -= 1;
        if (count <= 0) {
          clearInterval(interval);
          countdownRef.current = null;
          // Unique key forces DuelContent remount (same route = stale state otherwise)
          const bytes = new Uint8Array(8);
          crypto.getRandomValues(bytes);
          const key = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
          router.push(`/duel?game=${chosenGame}&tier=${tierId}&k=${key}`);
          return;
        }
        setCountdown(count);
      }, 1000);
      countdownRef.current = interval;
    }, SEARCH_DURATION_MS);

    return () => {
      clearTimeout(phaseTimer);
      if (elapsedTimerRef.current) clearInterval(elapsedTimerRef.current);
      if (countdownRef.current) clearInterval(countdownRef.current);
    };
  });

  // Return null while redirect is in-flight (tierId null branch).
  if (tierId === null) {
    return null;
  }

  function handleCancel() {
    router.push('/lobby');
  }

  const isFound = phase === 'found';

  return (
    <div
      className={cn(
        'relative flex min-h-[100dvh] flex-col items-center',
        'bg-background px-6 pt-6',
      )}
    >
      {/* Background glow — GPU-safe: fixed size + scale instead of animating width/height */}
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
        <MatchmakingNav balance={balance} />
      </div>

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
          opponentAddress={isFound ? MOCK_OPPONENT_ADDRESS : undefined}
          phase={phase}
        />
      </div>

      {/* State content — searching or found */}
      <div className="relative z-10 mt-8 flex flex-col items-center" aria-live="polite">
        <AnimatePresence mode="wait">
          {isFound ? (
            <motion.div key="found" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
              <FoundState countdown={countdown} gameName={assignedGameName} />
            </motion.div>
          ) : (
            <motion.div key="searching" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
              <SearchingState elapsedMs={elapsedMs} onCancel={handleCancel} />
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
