'use client';

import { useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { CoinVertical, DiceFive, ArrowsDownUp } from '@phosphor-icons/react/dist/ssr';
import type { Icon } from '@phosphor-icons/react';
import { cn } from '@/shared/lib/cn';
import { validateGameId, validateTierId } from '@/shared/lib/validate-params';
import { MatchmakingNav } from '@/matchmaking/ui/MatchmakingNav';
import { ContextPill } from '@/matchmaking/ui/ContextPill';
import { PlayerVsPlayer } from '@/matchmaking/ui/PlayerVsPlayer';
import { SearchingState } from '@/matchmaking/ui/SearchingState';
import { FoundState, PulseRings } from '@/matchmaking/ui/FoundState';
import {
  SEARCH_DURATION_MS,
  COUNTDOWN_SECONDS,
  MOCK_OPPONENT_ADDRESS,
  getGameById,
  getTierById,
} from '@/matchmaking/data/mock-matchmaking';
import { useWallet } from '@/wallet/context/MockWalletProvider';
import { useMountEffect } from '@/shared/hooks/useMountEffect';

type Phase = 'searching' | 'found';

const GAME_ICONS: Record<number, Icon> = {
  0: CoinVertical,
  1: DiceFive,
  2: ArrowsDownUp,
};

// Fallback address used only when the wallet is not yet connected (mock mode only).
const FALLBACK_PLAYER_ADDRESS = '0x7a3F0000000000000000000000000000000000012';

export function MatchmakingContent() {
  const router = useRouter();
  const params = useSearchParams();
  const { address, balance } = useWallet();

  // Validate URL params — redirect to lobby on any invalid/missing value.
  const gameId = validateGameId(params.get('game'));
  const tierId = validateTierId(params.get('tier'));

  const game = gameId !== null ? getGameById(gameId) : undefined;
  const tier = tierId !== null ? getTierById(tierId) : undefined;
  const GameIcon = gameId !== null ? (GAME_ICONS[gameId] ?? CoinVertical) : CoinVertical;
  const playerAddress = address ?? FALLBACK_PLAYER_ADDRESS;

  const [phase, setPhase] = useState<Phase>('searching');
  const [elapsedMs, setElapsedMs] = useState(0);
  const [countdown, setCountdown] = useState(COUNTDOWN_SECONDS);

  const elapsedTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const countdownRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // External system sync: start all timers on mount.
  // Phase transitions and navigation happen inside callbacks (event-driven),
  // avoiding effects that watch React state.
  useMountEffect(() => {
    if (gameId === null || tierId === null) {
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

      setPhase('found');

      // Start countdown directly in the phase callback — no effect watching phase.
      // Assign to ref synchronously before any tick fires so the cleanup below
      // always has a valid handle even if the component unmounts between the
      // setTimeout callback and the first interval tick.
      let count = COUNTDOWN_SECONDS;
      const interval = setInterval(() => {
        count -= 1;
        setCountdown(count);
        if (count <= 0) {
          clearInterval(interval);
          countdownRef.current = null;
          // Navigate OUTSIDE of setState updater to avoid "setState during render"
          router.push(`/duel?game=${gameId}&tier=${tierId}`);
        }
      }, 1000);
      countdownRef.current = interval;
    }, SEARCH_DURATION_MS);

    return () => {
      clearTimeout(phaseTimer);
      if (elapsedTimerRef.current) clearInterval(elapsedTimerRef.current);
      if (countdownRef.current) clearInterval(countdownRef.current);
    };
  });

  // Return null while redirect is in-flight (gameId/tierId null branch).
  if (gameId === null || tierId === null) {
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
      {/* Background glow — intensifies on found */}
      <div
        className="pointer-events-none absolute left-1/2 top-[180px] -translate-x-1/2"
        aria-hidden="true"
        style={{
          width: isFound ? 700 : 600,
          height: isFound ? 400 : 320,
          borderRadius: '50%',
          background: isFound
            ? 'radial-gradient(ellipse at center, var(--matchmaking-glow-found) 0%, transparent 70%)'
            : 'radial-gradient(ellipse at center, var(--matchmaking-glow-searching) 0%, transparent 70%)',
          transition: 'width 0.8s ease, height 0.8s ease, background 0.8s ease',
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
          gameName={game?.name ?? 'Coin Flip'}
          GameIcon={GameIcon}
          entryAmount={tier?.amount ?? '0.00'}
          tierLabel={`Tier ${tierId + 1}`}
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
      <div className="relative z-10 mt-8 flex flex-col items-center">
        {isFound ? (
          <FoundState countdown={countdown} />
        ) : (
          <SearchingState elapsedMs={elapsedMs} onCancel={handleCancel} />
        )}
      </div>
    </div>
  );
}
