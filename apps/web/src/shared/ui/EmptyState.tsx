import Link from 'next/link';
import type { Icon } from '@phosphor-icons/react';
import { cn } from '@/shared/lib/cn';

interface ActionConfig {
  label: string;
  href: string;
}

interface EmptyStateProps {
  icon: Icon;
  title: string;
  description: string;
  action?: ActionConfig;
  secondaryAction?: ActionConfig;
  className?: string;
}

export function EmptyState({
  icon: IconComponent,
  title,
  description,
  action,
  secondaryAction,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center gap-4 py-16 text-center',
        className,
      )}
      role="status"
      aria-label={title}
    >
      {/* Icon */}
      <div
        className="flex h-16 w-16 items-center justify-center rounded-2xl border border-border bg-background-surface"
        aria-hidden="true"
      >
        <IconComponent size={28} weight="light" className="text-text-muted" />
      </div>

      {/* Text */}
      <div className="flex flex-col gap-1.5">
        <h3 className="font-display text-[16px] font-semibold text-foreground">
          {title}
        </h3>
        <p className="max-w-[280px] text-[14px] leading-relaxed text-text-secondary">
          {description}
        </p>
      </div>

      {/* Actions */}
      {(action || secondaryAction) && (
        <div className="flex items-center gap-3 pt-2">
          {action && (
            <Link
              href={action.href}
              className={cn(
                'rounded-full px-5 py-2',
                'font-display text-[14px] font-semibold text-white',
                'bg-accent hover:bg-accent-hover transition-colors',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background',
              )}
            >
              {action.label}
            </Link>
          )}
          {secondaryAction && (
            <Link
              href={secondaryAction.href}
              className={cn(
                'rounded-full px-5 py-2',
                'font-display text-[14px] font-medium text-text-secondary',
                'border border-border hover:border-border-bright hover:text-foreground transition-colors',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background',
              )}
            >
              {secondaryAction.label}
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
