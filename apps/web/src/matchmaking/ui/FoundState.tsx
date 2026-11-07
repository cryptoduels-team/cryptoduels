'use client';

import { SKILL_GAME_TYPES } from '@cryptoduels/shared/types/duel';
import { AnimatePresence, m } from 'motion/react';
import { motionDelayS, motionDurationS, motionEase } from '@/shared/lib/motion-tokens';

interface FoundStateProps {
  countdown: number;
  gameName?: string;
  /** Numeric game type assigned by server (or preselected). Used to pick the correct status row. */
  gameId?: number;
}

export function FoundState({ countdown, gameName, gameId }: FoundStateProps) {
  const isSkillGame =
    gameId !== undefined && (SKILL_GAME_TYPES as readonly number[]).includes(gameId);
  return (
    <div className="flex flex-col items-center gap-4" role="status" aria-live="assertive">
      {/* Match found heading */}
      <m.h2
        initial={{ opacity: 0, scale: 0.85, y: 16 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: motionDurationS.enter, ease: motionEase.out }}
        className="font-display text-[36px] font-semibold tracking-[-0.02em] text-accent text-center"
        style={{ textShadow: '0 0 32px var(--accent-text-glow)' }}
      >
        ¡Oponente encontrado!
      </m.h2>

      {/* Game reveal */}
      {gameName && (
        <m.p
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{
            duration: motionDurationS.enter,
            ease: motionEase.out,
            delay: motionDelayS.stagger,
          }}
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
            transition={{ duration: motionDurationS.enter, ease: motionEase.out }}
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
