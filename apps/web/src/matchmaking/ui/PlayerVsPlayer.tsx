import type { ReactNode } from 'react';
import { cn } from '@/shared/lib/cn';
import { truncateAddress } from '@/shared/lib/format';

interface PlayerVsPlayerProps {
  playerAddress: string;
  opponentAddress?: string;
  phase: 'searching' | 'found';
  /** Whether the opponent is the transparent bot */
  isBot?: boolean;
}

function CircleLabel({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span className={cn('font-mono text-[12px] font-normal text-text-dimmed', className)}>
      {children}
    </span>
  );
}

function PlayerCircleXl({ address }: { address: string }) {
  return (
    <div className="flex flex-col items-center gap-3">
      <div
        className={cn(
          'relative flex h-[140px] w-[140px] flex-col items-center justify-center rounded-full',
          'border-2 border-accent bg-background-surface',
        )}
        style={{
          boxShadow: '0 0 24px var(--accent-glow), 0 1px 0 var(--inset-highlight) inset',
        }}
        role="img"
        aria-label={`Tu dirección: ${address}`}
      >
        <div className="flex flex-col items-center gap-1 px-3">
          <span className="font-mono text-[11px] font-medium text-foreground leading-tight">
            {address.slice(0, 6)}
          </span>
          <span className="font-mono text-[11px] font-medium text-foreground leading-tight">
            ...{address.slice(-4)}
          </span>
          {/* green dot */}
          <div className="mt-1 flex items-center gap-1">
            <span className="h-1.5 w-1.5 rounded-full bg-accent" aria-hidden="true" />
            <span className="font-display text-[11px] font-medium text-accent">Tú</span>
          </div>
        </div>
      </div>
      <CircleLabel>{truncateAddress(address)}</CircleLabel>
    </div>
  );
}

function OpponentCircleSearching() {
  return (
    <div className="flex flex-col items-center gap-3">
      <div
        className={cn(
          'flex h-[140px] w-[140px] items-center justify-center rounded-full',
          'border-2 border-dashed bg-[var(--searching-bg)]',
          'border-[var(--accent-border-translucent)]',
        )}
        style={{
          boxShadow: '0 0 24px var(--matchmaking-glow-searching)',
        }}
        role="img"
        aria-label="Buscando oponente"
      >
        <span className="font-display text-[52px] font-bold text-accent select-none">?</span>
      </div>
      <CircleLabel>Buscando...</CircleLabel>
    </div>
  );
}

function OpponentCircleFound({ address, isBot }: { address: string; isBot?: boolean }) {
  const label = isBot ? 'Bot' : 'Oponente';
  return (
    <div className="flex flex-col items-center gap-3">
      <div
        className={cn(
          'relative flex h-[140px] w-[140px] flex-col items-center justify-center rounded-full',
          'border-2 bg-[var(--opponent-bg)]',
          'border-[var(--opponent-blue)]',
        )}
        style={{
          boxShadow: '0 0 24px var(--opponent-blue-glow), 0 1px 0 var(--inset-highlight) inset',
        }}
        role="img"
        aria-label={`${label}: ${isBot ? 'Bot' : address}`}
      >
        <div className="flex flex-col items-center gap-1 px-3">
          {isBot ? (
            <span className="font-display text-[18px] font-bold text-foreground leading-tight">
              Bot
            </span>
          ) : (
            <>
              <span className="font-mono text-[11px] font-medium text-foreground leading-tight">
                {address.slice(0, 6)}
              </span>
              <span className="font-mono text-[11px] font-medium text-foreground leading-tight">
                ...{address.slice(-4)}
              </span>
            </>
          )}
          <div className="mt-1 flex items-center gap-1">
            <span className="h-1.5 w-1.5 rounded-full bg-opponent-blue" aria-hidden="true" />
            <span className="font-display text-[11px] font-medium text-opponent-blue">
              {label}
            </span>
          </div>
        </div>
      </div>
      <CircleLabel>{isBot ? 'Bot transparente' : truncateAddress(address)}</CircleLabel>
    </div>
  );
}

export function PlayerVsPlayer({ playerAddress, opponentAddress, phase, isBot }: PlayerVsPlayerProps) {
  return (
    <div className="flex items-center justify-center gap-16" aria-label="Jugadores enfrentados">
      <PlayerCircleXl address={playerAddress} />

      {/* VS */}
      <div className="flex h-[140px] items-center justify-center w-[100px]">
        <span
          className="font-display text-[36px] font-bold tracking-[-0.04em] text-accent select-none"
          style={{ textShadow: '0 0 24px var(--accent-border-translucent)' }}
          aria-hidden="true"
        >
          VS
        </span>
      </div>

      {phase === 'found' && opponentAddress ? (
        <OpponentCircleFound address={opponentAddress} isBot={isBot} />
      ) : (
        <OpponentCircleSearching />
      )}
    </div>
  );
}
