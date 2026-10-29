'use client';

import type { GameMeta } from '@cryptoduels/shared/constants/games';
import Link from 'next/link';
import { buttonVariants } from '@/shared/ui/button';

/**
 * One family of games — the two-column block from the master design's frame 11.
 *
 * Everything a card states comes from GAME_META: the name, the one-line rule
 * and the duration. The stake line is passed in, because it belongs to the tier
 * table rather than to the game. Nothing here decides which games are on the
 * page: the caller filters the registry and hands the result over.
 */

interface GamesFamilyProps {
  /** Family name, e.g. "Azar verificable". */
  title: string;
  /** How this family is queued, e.g. "Cola única · el servidor asigna el juego". */
  rule: string;
  games: readonly GameMeta[];
  /** Lowest stake available, e.g. "desde $1". */
  stakeLabel: string;
}

/**
 * "≈ 8 s" under a minute, "≈ 2 min" above it. Lives here, not in the page:
 * the page is a server component and RSC forbids passing functions as props
 * to client components (that crash was invisible to jsdom unit tests).
 */
function formatDuration(seconds: number): string {
  return seconds < 60 ? `≈ ${seconds} s` : `≈ ${Math.round(seconds / 60)} min`;
}

export function GamesFamily({ title, rule, games, stakeLabel }: GamesFamilyProps) {
  return (
    <section aria-label={title} className="flex flex-col gap-3">
      {/* Label row — frame 11: space-between, eyebrow + description */}
      <div className="flex w-full justify-between">
        <h2 className="font-display text-[18px] font-semibold text-foreground">{title}</h2>
        <p className="font-body text-[11.5px] text-text-muted">{rule}</p>
      </div>

      {/* Card row — frame 11: gap 12, responsive grid */}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {games.map((game) => (
          <article
            key={game.id}
            className="flex flex-col gap-3 rounded-lg bg-card border-border p-5"
          >
            <span className="font-display text-[8.5px] font-medium uppercase tracking-[0.12em] text-text-muted">
              {title}
            </span>
            <h3 className="font-display text-[16px] font-semibold text-foreground">{game.name}</h3>
            <p className="flex-1 font-body text-[11.5px] leading-relaxed text-text-secondary">
              {game.description}
            </p>
            <p className="font-mono text-[10px] text-text-muted tabular-nums">
              {formatDuration(game.durationSeconds)} · tier {stakeLabel}
            </p>
            <Link
              href="/lobby"
              className={buttonVariants({ variant: 'outline', size: 'sm' })}
              aria-label={`Jugar ${game.name} en la arena`}
            >
              Jugar
            </Link>
          </article>
        ))}
      </div>
    </section>
  );
}
