import { cn } from '@/shared/lib/cn';

interface EyebrowBadgeProps {
  children: React.ReactNode;
  className?: string;
}

export function EyebrowBadge({ children, className }: EyebrowBadgeProps) {
  return (
    <span
      className={cn(
        'inline-block rounded-full px-3.5 py-1.5',
        'font-display text-[10px] font-bold uppercase tracking-[0.2em]',
        'border border-accent-border-subtle bg-accent-bg-subtle text-accent',
        className,
      )}
    >
      {children}
    </span>
  );
}
