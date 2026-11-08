'use client';

import { ArrowRightIcon } from '@phosphor-icons/react/dist/ssr';
import { m } from 'motion/react';
import type { ReactNode } from 'react';
import { cn } from '@/shared/lib/cn';
import { motionDurationS, motionEase } from '@/shared/lib/motion-tokens';

interface WalletOptionProps {
  name: string;
  description: string;
  icon: ReactNode;
  iconBg: string;
  badge?: string;
  disabled?: boolean;
  muted?: boolean;
  onClick: () => void;
}

export function WalletOption({
  name,
  description,
  icon,
  iconBg,
  badge,
  disabled = false,
  muted = false,
  onClick,
}: WalletOptionProps) {
  return (
    <m.button
      type="button"
      disabled={disabled}
      onClick={onClick}
      data-variant={muted ? 'muted' : 'default'}
      whileHover={disabled ? undefined : { scale: 1.01 }}
      whileTap={disabled ? undefined : { scale: 0.98 }}
      transition={{ duration: motionDurationS.interaction, ease: motionEase.interaction }}
      className={cn(
        'group w-full rounded-2xl border text-left transition-colors duration-[var(--motion-interaction)]',
        'flex flex-col gap-1.5 px-4 pt-4 pb-3',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--modal-inner)]',
        muted
          ? [
              'border-wallet-option-muted-border bg-wallet-option-muted-bg',
              'hover:border-border-bright hover:bg-background-elevated',
            ]
          : [
              'border-[var(--border-bright)] bg-[var(--background-elevated)]',
              'hover:border-[var(--accent)] hover:shadow-[0_0_16px_var(--accent-glow-hover)]',
            ],
        disabled && 'pointer-events-none opacity-50',
      )}
      aria-label={`Conectar con ${name}`}
    >
      {/* Main row */}
      <div className="flex w-full items-center justify-between">
        <div className="flex items-center gap-3">
          {/* Icon container */}
          <div
            className="flex size-10 shrink-0 items-center justify-center rounded-[10px]"
            style={{ backgroundColor: iconBg }}
          >
            {icon}
          </div>

          {/* Name + optional badge */}
          <div className="flex items-center gap-2">
            <span
              className={cn(
                'font-display text-[15px] font-semibold',
                muted ? 'text-text-secondary' : 'text-foreground',
              )}
            >
              {name}
            </span>
            {badge && (
              <span
                className={cn(
                  'inline-flex items-center rounded-full px-2 py-0.5',
                  'font-display text-[10px] font-semibold uppercase tracking-[0.12em]',
                  'border border-accent-border-subtle bg-accent-bg-subtle text-accent',
                )}
              >
                {badge}
              </span>
            )}
          </div>
        </div>

        {/* Arrow */}
        <ArrowRightIcon
          size={16}
          weight="light"
          className={cn(
            'transition-transform duration-[var(--motion-interaction)] group-hover:translate-x-0.5',
            muted ? 'text-text-dimmed' : 'text-text-muted',
          )}
          aria-hidden="true"
        />
      </div>

      {/* Description */}
      <p className="font-body text-[12px] text-text-muted pl-[52px]">{description}</p>
    </m.button>
  );
}
