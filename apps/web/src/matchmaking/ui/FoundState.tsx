'use client';

import { SKILL_GAME_TYPES } from '@cryptoduels/shared/types/duel';
import { AnimatePresence, m } from 'motion/react';
import { MatchTicket } from '@/matchmaking/ui/MatchTicket';
import { spring } from '@/shared/lib/motion';

interface FoundStateProps {
  countdown: number;
  gameName?: string;
  /** Numeric game type assigned by server (or preselected). Used to pick the correct status row. */
  gameId?: number;
  /** Tier line from the design, e.g. "tier $5". */
  tierLabel?: string;
  /** Pot held in escrow, e.g. "10,00 USDC". Omitted when unknown. */
  potLabel?: string;
  /** What the winner receives, e.g. "9,60 USDC". Omitted when unknown. */
  prizeLabel?: string;
  /** Stake chip for the ticket header. */
  stakeLabel?: string;
}

export function FoundState({
  countdown,
  gameName,
  gameId,
  tierLabel,
  potLabel,
  prizeLabel,
  stakeLabel,
}: FoundStateProps) {
  const isSkillGame =
    gameId !== undefined && (SKILL_GAME_TYPES as readonly number[]).includes(gameId);
  return (
    <div className="flex flex-col items-center gap-4" role="status" aria-live="assertive">
      {/* Eyebrow — the design's proof-of-life chip */}
      <span className="flex h-6 items-center gap-1.5 rounded-full bg-success/10 px-[9px]">
        <span className="size-1.5 rounded-full bg-success" aria-hidden="true" />
        <span className="font-display text-[9.5px] font-medium uppercase tracking-[0.12em] text-success">
          Rival encontrado
        </span>
      </span>

      {/* Match found heading */}
      <m.h2
        initial={{ opacity: 0, scale: 0.85, y: 16 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={spring.bouncy}
        className="font-display text-[36px] font-semibold tracking-[-0.02em] text-foreground text-center"
        style={{ textShadow: '0 0 32px var(--accent-text-glow)' }}
      >
        Rival encontrado.
      </m.h2>

      {(tierLabel || potLabel) && (
        <p className="max-w-[460px] text-center font-body text-[11.5px] text-text-muted">
          {[tierLabel, potLabel && `${potLabel} bloqueado en el contrato`]
            .filter(Boolean)
            .join(' · ')}
        </p>
      )}

      {/* The receipt: game, stake, pot and prize, with the countdown inside */}
      <MatchTicket
        gameName={gameName ?? 'Duelo'}
        stakeLabel={stakeLabel}
        potLabel={potLabel}
        prizeLabel={prizeLabel}
      >
        {gameName && (
          <m.p
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ ...spring.snappy, delay: 0.15 }}
            className="font-display text-[20px] font-semibold text-accent text-center"
          >
            {gameName}
          </m.p>
        )}

        {/* Countdown */}
        <div
          role="status"
          className="font-mono text-[20px] font-normal text-foreground text-center tabular-nums"
          aria-label={`El duelo comienza en ${countdown} segundos`}
        >
          Duelo comienza en{' '}
          <AnimatePresence mode="popLayout">
            <m.span
              key={countdown}
              initial={{ opacity: 0, scale: 1.4, y: -4 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.7, y: 4 }}
              transition={spring.snappy}
              className="inline-block text-accent font-semibold"
            >
              {countdown}
            </m.span>
          </AnimatePresence>
          ...
        </div>

        {/* VRF row */}
        <div className="flex items-center gap-2 mt-2">
          {/* Spinner */}
          <span
            className="inline-block size-3 rounded-full border-[1.5px] border-[var(--accent-border-translucent)] border-t-accent animate-spin"
            aria-hidden="true"
          />
          <span className="font-body text-[12px] font-normal text-text-muted">
            {isSkillGame ? 'Preparando duelo…' : 'VRF generando resultado on-chain…'}
          </span>
        </div>
      </MatchTicket>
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
