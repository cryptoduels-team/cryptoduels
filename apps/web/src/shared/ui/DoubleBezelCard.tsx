import type { ReactNode } from 'react';
import { cn } from '@/shared/lib/cn';

interface DoubleBezelCardProps {
  children: ReactNode;
  variant?: 'default' | 'active' | 'muted';
  className?: string;
  outerClassName?: string;
}

export function DoubleBezelCard({
  children,
  variant = 'default',
  className,
  outerClassName,
}: DoubleBezelCardProps) {
  return (
    <div
      data-slot="card-outer"
      className={cn(
        'rounded-[2rem] p-2',
        variant === 'default' && 'border border-border-subtle bg-background-subtle',
        variant === 'active' &&
          'border border-accent bg-background-subtle shadow-[var(--shadow-glow-accent)]',
        variant === 'muted' && 'border border-border bg-background-subtle',
        outerClassName,
      )}
    >
      <div
        data-slot="card-inner"
        className={cn(
          'rounded-[calc(2rem-0.5rem)] shadow-[var(--shadow-inner)] px-6 py-6',
          variant === 'active' ? 'bg-accent-bg-faint' : 'bg-background-surface',
          className,
        )}
      >
        {children}
      </div>
    </div>
  );
}
