'use client';

import { motion } from 'framer-motion';
import type { MockTier } from '@/lobby/data/lobby-types';
import { cn } from '@/shared/lib/cn';
import { spring } from '@/shared/lib/motion';

interface TierCardProps {
  tier: MockTier;
  isSelected: boolean;
  onClick: () => void;
}

export function TierCard({ tier, isSelected, onClick }: TierCardProps) {
  return (
    <motion.button
      type="button"
      role="radio"
      aria-checked={isSelected}
      onClick={onClick}
      whileHover={{ scale: 1.02 }}
      whileTap={{ scale: 0.97 }}
      transition={spring.press}
      style={
        isSelected
          ? { borderColor: 'var(--accent)', backgroundColor: 'var(--accent-bg-faint)' }
          : undefined
      }
      className={cn(
        'w-full rounded-[24px] border p-[16px] text-left transition-all duration-200',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
        isSelected
          ? 'border-transparent bg-background-surface ring-1 ring-accent/30 [box-shadow:var(--shadow-glow-accent)]'
          : 'border-border bg-background-surface hover:border-border-bright',
      )}
    >
      {/* Amount row */}
      <div className="flex w-full items-end gap-1">
        <span className="font-mono text-[22px] font-bold leading-none text-foreground">
          {tier.amount}
        </span>
        <span className="font-mono text-[11px] font-medium leading-[1.6] text-usdc">USDC</span>
      </div>

      {/* Prize pool */}
      <div className="mt-1.5 font-display text-[12px] font-medium text-accent">
        Ganar {tier.prizePool}
      </div>

      {/* Fee */}
      <div className="mt-0.5 font-mono text-[10px] font-normal text-text-dimmed">
        {tier.feeLabel}
      </div>
    </motion.button>
  );
}
