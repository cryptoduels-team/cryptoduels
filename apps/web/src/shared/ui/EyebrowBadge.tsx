import type { ReactNode } from 'react';
import { cn } from '@/shared/lib/cn';

interface EyebrowBadgeProps {
  children: ReactNode;
  className?: string;
}

export function EyebrowBadge({ children, className }: EyebrowBadgeProps) {
  return (
    <span
      data-slot="badge"
      className={cn(
        'inline-block rounded-full px-3 py-[5px]',
        'font-display text-[10px] font-semibold uppercase tracking-[0.2em]',
        'border border-accent-border-subtle bg-accent-bg-subtle text-accent',
        className,
      )}
    >
      {children}
    </span>
  );
}
