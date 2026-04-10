'use client';

import { cn } from '@/shared/lib/cn';

interface QuickAmountPillsProps {
  amounts: readonly number[];
  selected: string;
  onSelect: (amount: string) => void;
  className?: string;
}

export function QuickAmountPills({
  amounts,
  selected,
  onSelect,
  className,
}: QuickAmountPillsProps) {
  return (
    <fieldset
      className={cn('flex flex-wrap items-center gap-2 border-0 p-0 m-0', className)}
      aria-label="Montos rápidos"
    >
      {amounts.map((amount) => {
        const amountStr = amount.toFixed(2);
        const isSelected = selected === amountStr || selected === String(amount);

        return (
          <button
            key={amount}
            type="button"
            onClick={() => onSelect(amountStr)}
            className={cn(
              'rounded-full px-4 py-2',
              'font-mono text-[13px]',
              'bg-background-subtle transition-colors',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent',
              isSelected
                ? 'border border-accent font-semibold text-accent'
                : 'border border-border font-medium text-text-secondary hover:border-border-bright',
            )}
            aria-pressed={isSelected}
            aria-label={`Seleccionar ${amount} USDC`}
          >
            {amount}
          </button>
        );
      })}
    </fieldset>
  );
}
