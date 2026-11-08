import type { Icon } from '@phosphor-icons/react';
import type { Phase } from '@/matchmaking/lib/derive-phase';
import { ContextPill } from '@/matchmaking/ui/ContextPill';
import { PulseRings } from '@/matchmaking/ui/FoundState';
import { MatchmakingNav } from '@/matchmaking/ui/MatchmakingNav';
import { PlayerVsPlayer } from '@/matchmaking/ui/PlayerVsPlayer';

interface MatchmakingHeaderProps {
  isFound: boolean;
  balance: string;
  phase: Phase;
  isWsReady: boolean;
  assignedGameName: string | undefined;
  AssignedGameIcon: Icon | undefined;
  entryAmount: string;
  tierId: number;
  playerAddress: `0x${string}`;
  opponentAddress: `0x${string}` | undefined;
}

/**
 * Visual header for the live matchmaking screen: background glow, pulse rings
 * (found state), nav, WS-connection notice, context pill, and the
 * player-vs-player circles. Pure presentational — all state lives in
 * `LiveMatchmaking`.
 */
export function MatchmakingHeader({
  isFound,
  balance,
  phase,
  isWsReady,
  assignedGameName,
  AssignedGameIcon,
  entryAmount,
  tierId,
  playerAddress,
  opponentAddress,
}: MatchmakingHeaderProps) {
  return (
    <>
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
          transition:
            'transform var(--motion-reveal) var(--motion-ease-reveal), background var(--motion-reveal) var(--motion-ease-reveal)',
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
          hideBalance={phase === 'searching' || phase === 'found' || phase === 'matching'}
        />
      </div>

      {/* WS connection status */}
      {!isWsReady && (
        <div className="relative z-10 mt-4">
          <span role="status" aria-live="polite" className="font-body text-[13px] text-warning">
            Conectando al servidor…
          </span>
        </div>
      )}

      {/* Context pill */}
      <div className="relative z-10 mt-8">
        <ContextPill
          gameName={assignedGameName}
          GameIcon={AssignedGameIcon}
          entryAmount={entryAmount}
          tierLabel={`Tier ${tierId}`}
        />
      </div>

      {/* Circles */}
      <div className="relative z-10 mt-12">
        <PlayerVsPlayer
          playerAddress={playerAddress}
          opponentAddress={opponentAddress}
          phase={phase === 'found' ? 'found' : 'searching'}
        />
      </div>
    </>
  );
}
