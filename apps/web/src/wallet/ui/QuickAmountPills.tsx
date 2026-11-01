'use client';

import { cn } from '@/shared/lib/cn';
import { Button } from '@/shared/ui/button';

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
          <Button
            key={amount}
            type="button"
            size="sm"
            variant={isSelected ? 'outline' : 'ghost'}
            onClick={() => onSelect(amountStr)}
            aria-pressed={isSelected}
            aria-label={`Seleccionar ${amount} USDC`}
            className={cn(
              // rounded-full: these are pills, as the component name says and
              // as they rendered before the Button migration. Button ships
              // rounded-md, so without this line the shape would regress.
              // bg-background-subtle keeps the resting fill the pills had before
              // they moved to Button: the ghost variant only styles hover, so
              // without it an unselected amount reads as plain text.
              'rounded-full border border-border bg-background-subtle font-mono font-normal',
              isSelected && 'border-accent font-semibold text-accent',
            )}
          >
            {amount}
          </Button>
        );
      })}
    </fieldset>
  );
}
