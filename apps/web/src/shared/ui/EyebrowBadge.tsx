import { cn } from '@/shared/lib/cn';

interface EyebrowBadgeProps {
  children: React.ReactNode;
  className?: string;
}

export function EyebrowBadge({ children, className }: EyebrowBadgeProps) {
  return (
    <span
      data-slot="badge"
      className={cn(
        'inline-block rounded-full px-3 py-[5px]',
        'font-display text-[10px] font-semibold uppercase tracking-[0.2em]',
        'border border-[var(--accent-border-subtle)] bg-[var(--accent-bg-subtle)] text-accent',
        className,
      )}
    >
      {children}
    </span>
  );
}
