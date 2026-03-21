import { cn } from '@/shared/lib/cn';

interface EyebrowBadgeProps {
  children: React.ReactNode;
  className?: string;
}

export function EyebrowBadge({ children, className }: EyebrowBadgeProps) {
  return (
    <span
      className={cn(
        'inline-block rounded-full px-3 py-[5px]',
        'font-display text-[10px] font-semibold uppercase tracking-[0.2em]',
        'border border-[rgba(16,185,129,0.19)] bg-[rgba(16,185,129,0.08)] text-accent',
        className,
      )}
    >
      {children}
    </span>
  );
}
