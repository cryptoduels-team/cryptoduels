import { cva, type VariantProps } from 'class-variance-authority';
import type { ReactNode } from 'react';

import { cn } from '@/shared/lib/cn';

/**
 * Status chip. The design's rule is colour plus a word, never colour alone
 * (design/HANDOFF-v2.md §5), so every variant also renders its dot and the
 * caller always passes a label: a black-and-white screenshot stays readable.
 */
const chipVariants = cva(
  'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-display text-[10px] font-semibold uppercase tracking-[0.12em] whitespace-nowrap',
  {
    variants: {
      variant: {
        neutral: 'border-border bg-background-elevated text-text-secondary',
        win: 'border-win/40 bg-win/10 text-win',
        loss: 'border-loss/40 bg-loss/10 text-loss',
        warn: 'border-warn/40 bg-warn/10 text-warn',
        usdc: 'border-usdc/40 bg-usdc/10 text-usdc',
        tier: 'border-accent-border-subtle bg-accent-bg-subtle text-accent',
      },
    },
    defaultVariants: { variant: 'neutral' },
  },
);

const dotVariants = cva('size-1.5 shrink-0 rounded-full', {
  variants: {
    variant: {
      neutral: 'bg-text-secondary',
      win: 'bg-win',
      loss: 'bg-loss',
      warn: 'bg-warn',
      usdc: 'bg-usdc',
      tier: 'bg-accent',
    },
  },
  defaultVariants: { variant: 'neutral' },
});

export function Chip({
  children,
  variant = 'neutral',
  className,
}: {
  children: ReactNode;
  className?: string;
} & VariantProps<typeof chipVariants>) {
  return (
    <span
      data-slot="chip"
      data-variant={variant}
      className={cn(chipVariants({ variant, className }))}
    >
      <span data-slot="chip-dot" className={cn(dotVariants({ variant }))} aria-hidden="true" />
      {children}
    </span>
  );
}

export { chipVariants };
