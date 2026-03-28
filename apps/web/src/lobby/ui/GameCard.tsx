'use client';

import { motion } from 'framer-motion';
import { ArrowRight } from '@phosphor-icons/react/dist/ssr';
import type { Icon } from '@phosphor-icons/react';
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
}

export function GameCard({
  icon: GameIcon,
  title,
  description,
  duration,
  isActive = false,
  isComingSoon = false,
  onClick,
}: GameCardProps) {
  const Tag = onClick && !isComingSoon ? motion.button : motion.div;

  return (
    <Tag
      role={onClick && !isComingSoon ? 'button' : 'group'}
      aria-label={`${title} — ${isComingSoon ? 'Próximamente' : duration}`}
      onClick={isComingSoon ? undefined : onClick}
      whileHover={isComingSoon ? undefined : { scale: 1.01 }}
      whileTap={isComingSoon ? undefined : { scale: 0.98 }}
      transition={spring.interactive}
      style={isActive ? { borderColor: 'var(--accent)', backgroundColor: 'var(--accent-bg-faint)' } : undefined}
      className={cn(
        'contain-strict w-full rounded-2xl border p-1.5 text-left transition-all duration-200',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
        isComingSoon && 'pointer-events-none opacity-50',
        onClick && !isComingSoon && 'cursor-pointer',
        isActive
          ? 'border-transparent ring-1 ring-accent/40 [box-shadow:var(--shadow-glow-accent)]'
          : 'border-border-subtle bg-background-subtle hover:border-border-bright',
      )}
    >
      {/* Inner bezel */}
      <div
        className={cn(
          'rounded-[calc(1rem-6px)] px-6 py-[22px] shadow-[var(--shadow-inner)] transition-colors duration-200',
          isActive ? 'bg-accent-bg-faint' : 'bg-background-surface',
        )}
      >
        <div className="flex items-center gap-5">
          {/* Icon container */}
          <div
            className={cn(
              'flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-2xl transition-colors duration-200',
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
            <span className="font-mono text-[11px] font-normal text-text-dimmed">
              {duration}
            </span>
          </div>

          {/* Arrow badge */}
          <div
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-background-elevated"
            aria-hidden="true"
          >
            <ArrowRight size={16} weight="light" className="text-text-secondary" />
          </div>
        </div>
      </div>
    </Tag>
  );
}
