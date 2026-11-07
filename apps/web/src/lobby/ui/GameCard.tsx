'use client';

import type { Icon } from '@phosphor-icons/react';
import { ArrowRightIcon } from '@phosphor-icons/react/dist/ssr';
import { m, type Variants } from 'motion/react';
import { cn } from '@/shared/lib/cn';
import { spring } from '@/shared/lib/motion';

interface GameCardProps {
  icon: Icon;
  title: string;
  description: string;
  duration: string;
  isActive?: boolean;
  isComingSoon?: boolean;
  onClick?: () => void;
  variants?: Variants;
}

export function GameCard({
  icon: GameIcon,
  title,
  description,
  duration,
  isActive = false,
  isComingSoon = false,
  onClick,
  variants,
}: GameCardProps) {
  const Tag = onClick && !isComingSoon ? m.button : m.div;

  return (
    <Tag
      role="radio"
      aria-checked={isActive}
      aria-label={`${title} — ${isComingSoon ? 'Próximamente' : duration}`}
      onClick={isComingSoon ? undefined : onClick}
      whileHover={isComingSoon ? undefined : { scale: 1.01 }}
      whileTap={isComingSoon ? undefined : { scale: 0.98 }}
      transition={spring.interactive}
      variants={variants}
      style={
        isActive
          ? { borderColor: 'var(--accent)', backgroundColor: 'var(--accent-bg-faint)' }
          : undefined
      }
      className={cn(
        'w-full rounded-[2rem] p-2 text-left transition-colors duration-[var(--motion-interaction)]',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
        isComingSoon && 'pointer-events-none opacity-50',
        onClick && !isComingSoon && 'cursor-pointer',
        isActive
          ? 'ring-2 ring-accent/40 [box-shadow:var(--shadow-glow-accent)] border-transparent'
          : 'bg-background-subtle/50 border border-border-subtle/50 hover:border-border-bright',
      )}
    >
      {/* Inner bezel */}
      <div
        className={cn(
          'rounded-[calc(2rem-0.5rem)] bg-background px-6 py-6 shadow-[inset_0_1px_0_rgba(255,255,255,0.1)] transition-colors duration-[var(--motion-interaction)]',
          isActive ? 'bg-accent-bg-faint' : 'bg-background-surface',
        )}
      >
        <div className="flex items-center gap-5">
          {/* Icon container */}
          <div
            className={cn(
              'flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl transition-colors duration-[var(--motion-interaction)]',
              isActive
                ? 'bg-[var(--game-card-icon-bg-active)]'
                : 'bg-[var(--game-card-icon-bg-default)]',
            )}
            aria-hidden="true"
          >
            <GameIcon size={28} weight="light" className="text-accent" />
          </div>

          {/* Text block */}
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <span className="font-display text-[18px] font-semibold leading-tight text-foreground">
              {title}
            </span>
            <span className="font-display text-[13px] font-normal leading-snug text-text-muted">
              {description}
            </span>
            <span className="font-mono text-[11px] font-normal text-text-dimmed">{duration}</span>
          </div>

          {/* Arrow badge */}
          <div
            className="flex size-8 shrink-0 items-center justify-center rounded-full bg-background-elevated"
            aria-hidden="true"
          >
            <ArrowRightIcon size={16} weight="light" className="text-text-secondary" />
          </div>
        </div>
      </div>
    </Tag>
  );
}
