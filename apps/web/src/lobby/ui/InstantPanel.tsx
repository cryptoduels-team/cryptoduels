'use client';

import type { Icon } from '@phosphor-icons/react';
import { ArrowsDownUpIcon, CoinVerticalIcon, DiceFiveIcon, SwordIcon } from '@phosphor-icons/react';
import { ArrowRightIcon } from '@phosphor-icons/react/dist/ssr';
import { m } from 'motion/react';
import { cn } from '@/shared/lib/cn';
import { spring } from '@/shared/lib/motion';

/**
 * Instant Panel — instant game mode selection + CTA.
 *
 * Layout: vertical, gap 16, padding 24, surface background, line border, r-lg radius.
 *   - Panel head: title + subtitle + pill chip
 *   - Games row: four game cards (42px high, 14×14 icons)
 *   - CTA row: primary button + average wait
 *   - Steps: three numbered steps above top border
 *
 * Spec: S4 (Body → Main Row → Instant Panel)
 */

interface InstantPanelProps {
  selectedTierAmount: string;
  onSearch: () => void;
  canSearch: boolean;
  isConnected: boolean;
  avgWaitTime?: string | null;
  onSelectGame: (id: number) => void;
  selectedGameId: number;
}

/** Icon map for the four instant games. */
const GAME_ICONS: Record<number, Icon> = {
  0: CoinVerticalIcon,
  1: DiceFiveIcon,
  2: ArrowsDownUpIcon,
  3: SwordIcon,
  5: SwordIcon,
};

const INSTANT_GAMES: { id: number; name: string }[] = [
  { id: 0, name: 'Cara o cruz' },
  { id: 1, name: 'Dados' },
  { id: 2, name: 'Mayor o menor' },
  { id: 3, name: 'Ajedrez' },
  { id: 5, name: 'Piedra, papel o tijera' },
];

export function InstantPanel({
  selectedTierAmount,
  onSearch,
  canSearch,
  isConnected,
  avgWaitTime,
  onSelectGame,
  selectedGameId,
}: InstantPanelProps) {
  return (
    <div className="flex flex-1 flex-col gap-4 rounded-xl border border-line bg-surface p-6">
      {/* Panel head */}
      <div className="flex items-center justify-between">
        <div className="flex flex-col gap-1">
          <h2 className="font-display text-[19px] font-semibold leading-tight text-text-primary">
            Modo instantáneo
          </h2>
          <p className="text-[11.5px] leading-relaxed text-text-muted">
            Una sola cola para los cuatro juegos de azar. El servidor asigna el juego.
          </p>
        </div>

        {/* Pill chip */}
        <span className="flex h-6 items-center rounded-full px-[9px]">
          <span className="font-display text-[9.5px] font-semibold uppercase tracking-[0.08em] text-brand">
            Cola única
          </span>
        </span>
      </div>

      {/* Games row */}
      <div className="flex w-full gap-2">
        {INSTANT_GAMES.map((game) => {
          const Icon = GAME_ICONS[game.id] ?? CoinVerticalIcon;
          return (
            <GameMiniCard
              key={game.id}
              id={game.id}
              name={game.name}
              Icon={Icon}
              isSelected={selectedGameId === game.id}
              onClick={() => onSelectGame(game.id)}
            />
          );
        })}
      </div>

      {/* CTA row */}
      <div className="flex items-center justify-between pt-1">
        <SearchButton
          tierAmount={selectedTierAmount}
          onClick={onSearch}
          disabled={!canSearch && isConnected}
        />

        {avgWaitTime ? (
          <div className="flex flex-col items-end gap-0.5">
            <span className="font-display text-[8.5px] font-medium uppercase tracking-[0.1em] text-text-muted">
              Espera media
            </span>
            <span className="font-display text-[12px] font-medium text-text-primary">
              {avgWaitTime}
            </span>
          </div>
        ) : null}
      </div>

      {/* Steps */}
      <div className="flex flex-col gap-3.5 border-t border-line pt-3.5">
        <div className="flex items-center gap-3.5">
          {STEPS.map((step) => (
            <div key={step.number} className="flex items-center gap-2">
              <span className="font-display text-[9px] font-semibold text-brand">
                {step.number}
              </span>
              <span className="font-display text-[11px] text-text-muted">{step.text}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/** Steps — static copy, always renders. */
const STEPS = [
  { number: '01', text: 'Deposita USDC' },
  { number: '02', text: 'Entra a la cola' },
  { number: '03', text: 'Cobra el bote' },
] as const;

function GameMiniCard({
  id: _id,
  name,
  Icon,
  isSelected,
  onClick,
}: {
  id: number;
  name: string;
  Icon: Icon;
  isSelected: boolean;
  onClick: () => void;
}) {
  return (
    <m.button
      type="button"
      onClick={onClick}
      whileHover={{ scale: 1.02 }}
      whileTap={{ scale: 0.97 }}
      transition={spring.press}
      className={cn(
        'flex h-[42px] flex-1 items-center gap-2 rounded-sm border px-3 transition-colors duration-200',
        isSelected ? 'border-brand/60 bg-elevated' : 'border-line bg-card hover:border-line-strong',
      )}
      aria-pressed={isSelected}
      aria-label={name}
    >
      <Icon size={14} weight="light" className="shrink-0 text-text-secondary" />
      <span className="font-display text-[11px] text-text-secondary">{name}</span>
    </m.button>
  );
}

function SearchButton({
  tierAmount,
  onClick,
  disabled,
}: {
  tierAmount: string;
  onClick: () => void;
  disabled: boolean;
}) {
  return (
    <m.button
      type="button"
      onClick={onClick}
      disabled={disabled}
      whileHover={disabled ? undefined : { scale: 1.02 }}
      whileTap={disabled ? undefined : { scale: 0.97 }}
      transition={spring.press}
      className={cn(
        'flex h-[52px] items-center gap-2 rounded-sm bg-brand px-7 font-display text-[14.5px] font-semibold text-brand-ink transition-colors duration-200',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2',
        'disabled:cursor-not-allowed disabled:opacity-50',
      )}
    >
      <span>Buscar duelo · {tierAmount} USDC</span>
      <ArrowRightIcon size={16} weight="bold" className="shrink-0 text-brand-ink" />
    </m.button>
  );
}
