'use client';

import { m } from 'motion/react';
import type { MockTier } from '@/lobby/data/lobby-types';
import { cn } from '@/shared/lib/cn';
import { spring } from '@/shared/lib/motion';

interface TierCardProps {
  tier: MockTier;
  isSelected: boolean;
  onClick: () => void;
  disabled?: boolean;
}

/** Format the tier eyebrow: "TIER 01", "TIER 02", etc. */
function tierEyebrow(id: number): string {
  return `TIER ${String(id).padStart(2, '0')}`;
}

export function TierCard({ tier, isSelected, onClick, disabled = false }: TierCardProps) {
  function handleClick() {
    if (disabled) return;
    onClick();
  }

  // Disabled visual takes precedence over selected styling
  const effectiveSelected = disabled ? false : isSelected;

  return (
    <m.button
      type="button"
      role="radio"
      aria-checked={effectiveSelected}
      aria-disabled={disabled || undefined}
      onClick={handleClick}
      whileHover={{ scale: disabled ? 1 : 1.02 }}
      whileTap={{ scale: disabled ? 1 : 0.97 }}
      transition={spring.press}
      className={cn(
        'group flex w-full flex-col rounded-3xl border p-4 text-left transition-colors duration-200',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
        disabled
          ? 'border-border bg-background-surface opacity-50'
          : effectiveSelected
            ? 'border-accent bg-background-surface [box-shadow:var(--shadow-glow-accent)]'
            : 'border-border bg-background-surface hover:border-border-bright',
      )}
    >
      {/* Top row: eyebrow + fee % in corner */}
      <div className="flex items-center justify-between">
        <span className="font-display text-[10px] font-semibold uppercase tracking-[0.1em] text-text-muted">
          {tierEyebrow(tier.id)}
        </span>
        <span className="font-mono text-[11px] font-medium text-text-dimmed">
          {tier.feeBps > 0 ? `${(tier.feeBps / 100).toFixed(0)}%` : ''}
        </span>
      </div>

      {/* Amount — large */}
      <div className="mt-2 flex items-baseline gap-1">
        <span className="font-mono text-[28px] font-bold leading-none text-foreground">
          ${tier.amount}
        </span>
        <span className="font-mono text-[12px] font-medium text-text-muted">USDC</span>
      </div>

      {/* Prize pool */}
      <div className="mt-1.5 font-display text-[13px] font-medium text-accent">
        Ganas {tier.prizePool} USDC
      </div>

      {/* Unavailability indicator */}
      {disabled && (
        <div className="mt-1.5 font-mono text-[10px] font-normal text-text-dimmed">
          No disponible
        </div>
      )}
    </m.button>
  );
}
