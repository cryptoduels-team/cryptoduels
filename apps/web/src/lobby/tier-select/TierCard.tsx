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
      style={
        effectiveSelected
          ? { borderColor: 'var(--accent)', backgroundColor: 'var(--accent-bg-faint)' }
          : undefined
      }
      className={cn(
        'w-full rounded-[24px] border p-4 text-left transition-colors duration-[var(--motion-interaction)]',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
        disabled
          ? 'border-border bg-background-surface opacity-50 cursor-not-allowed'
          : effectiveSelected
            ? 'border-transparent bg-background-surface ring-2 ring-accent/30 [box-shadow:var(--shadow-glow-accent)]'
            : 'border-border bg-background-surface hover:border-border-bright',
      )}
    >
      {/* Amount row */}
      <div className="flex w-full items-end gap-1">
        <span className="font-mono text-[22px] font-bold leading-none text-foreground">
          {tier.amount}
        </span>
        <span className="font-mono text-[11px] font-medium leading-[1.6] text-text-muted">
          USDC
        </span>
      </div>

      {/* Prize pool */}
      <div className="mt-1.5 font-display text-[12px] font-medium text-accent">
        Ganar {tier.prizePool}
      </div>

      {/* Fee */}
      <div className="mt-0.5 font-mono text-[11px] font-normal text-text-dimmed">
        {tier.feeLabel}
      </div>

      {/* Unavailability indicator */}
      {disabled && (
        <div className="mt-1 font-mono text-[11px] font-normal text-text-dimmed">No disponible</div>
      )}
    </m.button>
  );
}
