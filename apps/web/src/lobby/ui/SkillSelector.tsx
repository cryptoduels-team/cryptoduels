'use client';

import { PingPongIcon, SwordIcon } from '@phosphor-icons/react';
import { ArrowRightIcon } from '@phosphor-icons/react/dist/ssr';
import { useState } from 'react';
import { cn } from '@/shared/lib/cn';

/**
 * Skill Selector — radio group for skill-based game selection.
 *
 * Displays Chess (Ajedrez) and Pong as selectable options with role="radio".
 * When a game is selected, a CTA navigates to `/matchmaking?game=N&tier=N`.
 *
 * Spec: L6 (skill games use per-game queues), Pen design (horizontal selector)
 */

interface SkillSelectorProps {
  onNavigate: (gameId: number, tierId: number | null) => void;
  selectedTierId: number | null;
  disabled?: boolean;
}

const SKILL_GAMES = [
  { id: 3, name: 'Ajedrez', icon: SwordIcon },
  { id: 4, name: 'Pong', icon: PingPongIcon },
] as const;

export function SkillSelector({ onNavigate, selectedTierId, disabled }: SkillSelectorProps) {
  const [selectedGameId, setSelectedGameId] = useState<number | null>(null);

  function handleSelect(gameId: number) {
    setSelectedGameId((prev) => (prev === gameId ? null : gameId));
  }

  function handleSearch() {
    if (selectedGameId !== null && selectedTierId !== null) {
      onNavigate(selectedGameId, selectedTierId);
    }
  }

  const hasSelection = selectedGameId !== null;
  const selectedGameName = SKILL_GAMES.find((g) => g.id === selectedGameId)?.name ?? 'Ajedrez';

  return (
    <div className="flex flex-col gap-3">
      {/* Label */}
      <p className="font-display text-[12px] font-medium text-text-secondary">
        Juegos de habilidad
      </p>

      {/* Radio group */}
      <div className="flex gap-2" role="radiogroup" aria-label="Selecciona un juego de habilidad">
        {SKILL_GAMES.map((game) => {
          const Icon = game.icon;
          const isSelected = selectedGameId === game.id;
          return (
            // biome-ignore lint/a11y/useSemanticElements: button with role="radio" needed for custom styling
            <button
              key={game.id}
              type="button"
              role="radio"
              aria-checked={isSelected}
              aria-label={game.name}
              disabled={disabled}
              onClick={() => handleSelect(game.id)}
              className={cn(
                'flex flex-1 items-center gap-2 rounded-sm border px-4 py-3 transition-colors',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent',
                isSelected
                  ? 'border-accent/60 bg-accent/5 text-accent'
                  : 'border-line bg-card text-text-secondary hover:border-line-strong',
                disabled && 'pointer-events-none opacity-50',
              )}
            >
              <Icon size={16} weight="light" className="shrink-0" />
              <span className="font-display text-[13px] font-medium">{game.name}</span>
            </button>
          );
        })}
      </div>

      {/* CTA — only shown when a skill game is selected */}
      {hasSelection && (
        <button
          type="button"
          onClick={handleSearch}
          disabled={selectedTierId === null || disabled}
          className={cn(
            'flex h-[44px] w-full items-center justify-center gap-2 rounded-sm bg-accent',
            'font-display text-[13px] font-semibold text-accent-foreground transition-colors',
            'hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent',
            (selectedTierId === null || disabled) &&
              'pointer-events-none cursor-not-allowed opacity-50',
          )}
        >
          {`Buscar duelo · ${selectedGameName}`}
          <ArrowRightIcon size={16} weight="bold" className="shrink-0" />
        </button>
      )}
    </div>
  );
}
