'use client';

import { cn } from '@/shared/lib/cn';

interface FoundStateProps {
  countdown: number;
}

export function FoundState({ countdown }: FoundStateProps) {
  return (
    <div className="flex flex-col items-center gap-4" role="status" aria-live="assertive">
      {/* Match found heading */}
      <h2
        className="font-display text-[36px] font-bold tracking-[-0.02em] text-accent text-center"
        style={{ textShadow: '0 0 32px var(--accent-text-glow)' }}
      >
        ¡Oponente encontrado!
      </h2>

      {/* Countdown */}
      <p
        className="font-mono text-[20px] font-normal text-foreground text-center tabular-nums"
        aria-live="polite"
        aria-label={`El duelo comienza en ${countdown} segundos`}
      >
        Duelo comienza en{' '}
        <span className="text-accent font-semibold">{countdown}</span>
        ...
      </p>

      {/* VRF row */}
      <div className={cn('flex items-center gap-2 mt-2')}>
        {/* Spinner */}
        <span
          className="inline-block h-3 w-3 rounded-full border-[1.5px] border-[var(--accent-border-translucent)] border-t-accent animate-spin"
          aria-hidden="true"
        />
        <span className="font-body text-[12px] font-normal text-border-bright">
          VRF generando resultado on-chain...
        </span>
      </div>
    </div>
  );
}

/* Pulse rings rendered separately in MatchmakingContent as decorative background */
export function PulseRings() {
  return (
    <div
      className="pointer-events-none absolute inset-0 flex items-center justify-center"
      aria-hidden="true"
    >
      {/* Inner ring — 200px */}
      <span
        className="absolute rounded-full border animate-pulse-ring-inner"
        style={{
          width: 200,
          height: 200,
          borderColor: 'var(--accent-ring-outer)',
          boxShadow: '0 0 40px var(--accent-ring-outer-glow)',
        }}
      />
      {/* Outer ring — 280px */}
      <span
        className="absolute rounded-full border animate-pulse-ring-outer"
        style={{
          width: 280,
          height: 280,
          borderColor: 'var(--accent-glow-strong)',
        }}
      />
    </div>
  );
}
