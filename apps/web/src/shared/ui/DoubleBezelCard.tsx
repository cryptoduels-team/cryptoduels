import { cn } from '@/shared/lib/cn';

interface DoubleBezelCardProps {
  children: React.ReactNode;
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
      className={cn(
        'rounded-[2rem] p-1.5',
        variant === 'default' && 'border border-border-subtle bg-background-subtle',
        variant === 'active' &&
          'border border-accent bg-background-subtle shadow-[0_0_20px_0_rgba(16,185,129,0.15)]',
        variant === 'muted' && 'border border-border bg-background-subtle',
        outerClassName,
      )}
    >
      <div
        className={cn(
          'rounded-[calc(2rem-6px)] shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] px-6 py-[22px]',
          variant === 'default' && 'bg-background-surface',
          variant === 'active' && 'bg-[rgba(16,185,129,0.03)]',
          variant === 'muted' && 'bg-background-surface',
          className,
        )}
      >
        {children}
      </div>
    </div>
  );
}
