'use client';

import { SKILL_GAME_TYPES } from '@cryptoduels/shared/types/duel';
import { AnimatePresence, m } from 'motion/react';
import { MatchTicket } from '@/matchmaking/ui/MatchTicket';
import { spring } from '@/shared/lib/motion';

/**
 * Match found screen — composition matches frame 03:
 *   Body (vertical, gap 18, padding [24,64], justify center, align center, height fill)
 *   ├── Chip "Rival encontrado" (height 24, padding [0,9], $r-pill, success tint)
 *   ├── H1 "Rival encontrado." (fontSize 48, weight 800)
 *   ├── Sub (fontSize 11.5, text-muted) — dynamic data: time to match, tier, pot
 *   ├── Ticket (w 700, $background-surface, $line-strong, $r-lg)
 *   ├── CTAs (gap 10, align center)
 *   └── Note (fontSize 10.5, text-muted)
 *
 * Data sources:
 *   - Chip label: static "Rival encontrado" (uppercased by CSS)
 *   - Sub: matchTimeS, tierLabel, potLabel — omitted when unknown (§S5)
 *   - Ticket: gameName, stakeLabel, potLabel, prizeLabel
 *   - Note: static copy about the duel existing on Ronin
 */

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
  /** Time to find this match, in seconds (e.g. 7.2). Omitted when unknown. */
  matchTimeS?: number;
}

/** Chip — the proof-of-life eyebrow. */
function FoundChip() {
  return (
    <span className="flex h-6 w-max items-center gap-1.5 rounded-full px-[9px] border border-[rgba(255,255,255,0.07)] bg-[rgba(61,220,151,0.08)]">
      <span className="size-1.5 rounded-full bg-success" aria-hidden="true" />
      <span className="font-display text-[9.5px] font-medium uppercase tracking-[0.12em] text-success">
        Rival encontrado
      </span>
    </span>
  );
}

/** Sub line — dynamic metadata about the match. */
function FoundSub({
  matchTimeS,
  tierLabel,
  potLabel,
}: {
  matchTimeS?: number;
  tierLabel?: string;
  potLabel?: string;
}) {
  const parts: string[] = [];

  if (matchTimeS !== undefined) {
    parts.push(`Emparejado en ${matchTimeS.toFixed(1).replace('.', ',')} s`);
  }
  if (tierLabel) {
    parts.push(tierLabel);
  }
  if (potLabel) {
    parts.push(`${potLabel} bloqueado en el contrato`);
  }

  if (parts.length === 0) return null;

  return (
    <p className="max-w-[460px] text-center font-body text-[11.5px] text-text-muted">
      {parts.join(' · ')}
    </p>
  );
}

/** CTA buttons row — "Iniciar duelo" + "Ver historial". */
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

function FoundCTAs({ onEnter, onHistory }: { onEnter?: () => void; onHistory?: () => void }) {
  return (
    <div className="flex items-center gap-2.5">
      {onHistory && (
        <button
          type="button"
          onClick={onHistory}
          className="h-12 rounded-md px-[18px] font-display text-[14px] font-medium transition-colors hover:bg-white/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          Ver el duelo on-chain
        </button>
      )}
      <button
        type="button"
        onClick={onEnter}
        className="h-13 w-32 rounded-md bg-accent px-7 font-display text-[14px] font-semibold text-accent-foreground transition-colors hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
      >
        Entrar al duelo
      </button>
    </div>
  );
}

/** Note — static copy explaining on-chain existence. */
function FoundNote() {
  return (
    <p className="font-body text-[10.5px] text-text-muted">
      El duelo ya existe en Ronin. Si no entras, se resuelve igualmente cuando llega el VRF.
    </p>
  );
}

export function FoundState({
  countdown,
  gameName,
  gameId,
  tierLabel,
  potLabel,
  prizeLabel,
  stakeLabel,
  matchTimeS,
  onEnter,
  onHistory,
}: FoundStateProps & { onEnter?: () => void; onHistory?: () => void }) {
  const isSkillGame =
    gameId !== undefined && (SKILL_GAME_TYPES as readonly number[]).includes(gameId);
  return (
    <div
      className="flex w-full flex-col items-center gap-[18px]"
      role="status"
      aria-live="assertive"
    >
      {/* Chip */}
      <FoundChip />

      {/* H1 */}
      <m.h2
        initial={{ opacity: 0, scale: 0.85, y: 16 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={spring.bouncy}
        className="font-display text-[48px] font-extrabold tracking-[-0.02em] text-foreground text-center"
        style={{ textShadow: '0 0 32px var(--accent-text-glow)' }}
      >
        Rival encontrado.
      </m.h2>

      {/* Sub */}
      <FoundSub matchTimeS={matchTimeS} tierLabel={tierLabel} potLabel={potLabel} />

      {/* Ticket */}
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
        <div className="mt-2 flex items-center gap-2">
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

      {/* CTAs */}
      <FoundCTAs onEnter={onEnter} onHistory={onHistory} />

      {/* Note */}
      <FoundNote />
    </div>
  );
}
