'use client';

import { motion } from 'framer-motion';
import { CoinVertical, DiceFive, ArrowsDownUp, ArrowRight } from '@phosphor-icons/react/dist/ssr';
import type { Icon } from '@phosphor-icons/react';
import { cn } from '@/shared/lib/cn';
import { spring } from '@/shared/lib/motion';
import type { MockGame } from '@/lobby/data/mock-lobby';

const ICON_MAP: Record<string, Icon> = {
  CoinVertical,
  DiceFive,
  ArrowsDownUp,
};

interface GameCardProps {
  game: MockGame;
  isActive: boolean;
  onClick: () => void;
}

export function GameCard({ game, isActive, onClick }: GameCardProps) {
  const GameIcon = ICON_MAP[game.iconName] ?? CoinVertical;

  return (
    <motion.button
      type="button"
      aria-pressed={isActive}
      onClick={onClick}
      style={isActive ? { borderColor: 'var(--accent)' } : undefined}
      whileTap={{ scale: 0.97 }}
      transition={spring.press}
      className={cn(
        'w-full rounded-[2rem] border p-1.5 text-left transition-all duration-200',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
        isActive
          ? 'border-transparent bg-background-subtle ring-1 ring-accent/30 [box-shadow:var(--shadow-glow-accent)]'
          : 'border-border-subtle bg-background-subtle hover:border-border-bright',
      )}
    >
      {/* Inner bezel */}
      <div
        className={cn(
          'rounded-[calc(2rem-6px)] px-6 py-[22px] shadow-[var(--shadow-inner)] transition-colors duration-200',
          isActive ? 'bg-accent-bg-faint' : 'bg-background-surface',
        )}
      >
        <div className="flex items-center gap-5">
          {/* Icon */}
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

          {/* Text */}
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <span className="font-display text-[18px] font-semibold leading-tight text-foreground">
              {game.name}
            </span>
            <span className="font-display text-[13px] font-normal leading-snug text-text-muted">
              {game.description}
            </span>
            <span className="font-mono text-[11px] font-normal text-text-dimmed">
              {game.duration}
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
    </motion.button>
  );
}
