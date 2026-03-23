'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { CoinVertical, DiceFive, ArrowsDownUp } from '@phosphor-icons/react';
import type { Icon } from '@phosphor-icons/react';
import { cn } from '@/shared/lib/cn';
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

type Phase = 'searching' | 'found';

const GAME_ICONS: Record<number, Icon> = {
  0: CoinVertical,
  1: DiceFive,
  2: ArrowsDownUp,
};

const FALLBACK_PLAYER_ADDRESS = '0x7a3F0000000000000000000000000000000000012';

export function MatchmakingContent() {
  const router = useRouter();
  const params = useSearchParams();
  const { address, balance } = useWallet();

  const gameId = Number(params.get('game') ?? '0');
  const tierId = Number(params.get('tier') ?? '0');
  const game = getGameById(gameId);
  const tier = getTierById(tierId);
  const GameIcon = GAME_ICONS[gameId] ?? CoinVertical;
  const playerAddress = address ?? FALLBACK_PLAYER_ADDRESS;

  const [phase, setPhase] = useState<Phase>('searching');
  const [elapsedMs, setElapsedMs] = useState(0);
  const [countdown, setCountdown] = useState(COUNTDOWN_SECONDS);

  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const phaseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const countdownRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Tick elapsed time while searching
  useEffect(() => {
    if (phase !== 'searching') return;
    timerRef.current = setInterval(() => {
      setElapsedMs((ms) => ms + 1000);
    }, 1000);
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [phase]);

  // Auto-transition to found after SEARCH_DURATION_MS
  useEffect(() => {
    phaseTimerRef.current = setTimeout(() => {
      setPhase('found');
    }, SEARCH_DURATION_MS);
    return () => {
      if (phaseTimerRef.current) clearTimeout(phaseTimerRef.current);
    };
  }, []);

  // Countdown when found
  useEffect(() => {
    if (phase !== 'found') return;
    countdownRef.current = setInterval(() => {
      setCountdown((c) => {
        const next = c - 1;
        if (next <= 0) {
          clearInterval(countdownRef.current!);
          return 0;
        }
        return next;
      });
    }, 1000);
    return () => {
      if (countdownRef.current) clearInterval(countdownRef.current);
    };
  }, [phase]);

  // Navigate to duel when countdown reaches 0
  useEffect(() => {
    if (phase === 'found' && countdown === 0) {
      router.push('/duel');
    }
  }, [phase, countdown, router]);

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
          entryAmount={tier?.amount ?? '1.00'}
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
