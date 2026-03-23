import { cn } from '@/shared/lib/cn';
import type { MockTier } from '@/lobby/data/mock-lobby';

interface TierCardProps {
  tier: MockTier;
  isSelected: boolean;
  onClick: () => void;
}

export function TierCard({ tier, isSelected, onClick }: TierCardProps) {
  return (
    <button
      type="button"
      aria-pressed={isSelected}
      onClick={onClick}
      className={cn(
        'w-full rounded-[24px] p-[16px] text-left transition-all duration-200',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
        isSelected
          ? 'border border-accent bg-background-surface shadow-[var(--shadow-glow-accent)]'
          : 'border border-border bg-background-surface hover:border-border-bright',
      )}
    >
      {/* Amount row */}
      <div className="flex items-end gap-1 w-full">
        <span className="font-mono text-[22px] font-bold leading-none text-foreground">
          {tier.amount}
        </span>
        <span className="font-mono text-[11px] font-medium leading-[1.6] text-usdc">
          USDC
        </span>
      </div>

      {/* Prize pool */}
      <div className="mt-1.5 font-display text-[12px] font-medium text-accent">
        Ganar {tier.prizePool}
      </div>

      {/* Fee */}
      <div className="mt-0.5 font-mono text-[10px] font-normal text-text-dimmed">
        {tier.feeLabel}
      </div>
    </button>
  );
}
