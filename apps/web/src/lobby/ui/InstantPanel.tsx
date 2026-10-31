'use client';

import { GameType } from '@cryptoduels/shared/types/duel';
import { ArrowsDownUpIcon, CoinVerticalIcon, DiceFiveIcon } from '@phosphor-icons/react';
import { ArrowRightIcon } from '@phosphor-icons/react/dist/ssr';
import { m } from 'motion/react';
import { cn } from '@/shared/lib/cn';
import { spring } from '@/shared/lib/motion';

/**
 * Instant Panel — decorative display of instant (azar) games + search CTA.
 *
 * The panel shows the active instant games as non-interactive chips.
 * The player does NOT select a game here: the unique queue decides.
 * Per SPEC §5, only the 3 active instant games render (PPT retirado, Ajedrez = habilidad).
 *
 * Layout: vertical, gap 16, padding 24, surface background, line border, r-lg radius.
 *   - Panel head: title + subtitle
 *   - Games row: three game chips (non-interactive, decorative)
 *   - CTA row: search button + average wait
 *   - Steps: three numbered steps above top border
 *
 * Spec: S4 (Body → Main Row → Instant Panel), L6 (queue rule)
 */

interface InstantPanelProps {
  /** Selected tier amount to display on CTA. */
  selectedTierAmount: string;
  /** Called when the search CTA is clicked. */
  onSearch: () => void;
  /** Whether the search button should be disabled. */
  canSearch: boolean;
  /** Whether the wallet is connected. */
  isConnected: boolean;
  /** Average wait time from stats. */
  avgWaitTime?: string | null;
}

/** Icon map for the three active instant games. */
// Keys use the GameType enum (value import) so a renumbering breaks loudly;
// the map stays number-keyed because callers hold numeric ids.
const GAME_ICONS: Record<number, typeof CoinVerticalIcon> = {
  [GameType.COIN_FLIP]: CoinVerticalIcon,
  [GameType.DICE]: DiceFiveIcon,
  [GameType.HIGHER_LOWER]: ArrowsDownUpIcon,
};

const INSTANT_GAMES: { id: number; name: string }[] = [
  { id: 0, name: 'Cara o cruz' },
  { id: 1, name: 'Dados' },
  { id: 2, name: 'Mayor o menor' },
];

/** Steps — static copy, always renders. */
const STEPS = [
  { number: '01', text: 'Deposita USDC' },
  { number: '02', text: 'Entra a la cola' },
  { number: '03', text: 'Cobra el bote' },
] as const;

export function InstantPanel({
  selectedTierAmount,
  onSearch,
  canSearch,
  isConnected,
  avgWaitTime,
}: InstantPanelProps) {
  return (
    <div className="flex flex-1 flex-col gap-4 rounded-lg border border-line bg-surface p-6">
      {/* Panel head */}
      <div className="flex items-center justify-between">
        <div className="flex flex-col gap-1">
          <h2 className="font-display text-[19px] font-semibold leading-tight text-text-primary">
            Modo instantáneo
          </h2>
          <p className="text-[11.5px] leading-relaxed text-text-muted">
            Una sola cola para los tres juegos de azar. El servidor asigna el juego.
          </p>
        </div>
        {/* Frame 01 “Chip COLA ÚNICA”. The count is three, not the frame's four:
            PPT is retired (SPEC §5), so the badge and the chips tell the same story. */}
        <span className="shrink-0 rounded-full bg-usdc/10 px-[9px] py-[6px] font-mono text-[9.5px] tracking-[0.8px] text-usdc">
          COLA ÚNICA
        </span>
      </div>

      {/* Games row — decorative chips, no interaction */}
      <div className="flex w-full gap-2">
        {INSTANT_GAMES.map((game) => {
          const Icon = GAME_ICONS[game.id] ?? CoinVerticalIcon;
          return <GameChip key={game.id} name={game.name} Icon={Icon} />;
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

function GameChip({ name, Icon }: { name: string; Icon: typeof CoinVerticalIcon }) {
  return (
    <div
      className={cn(
        'flex h-[42px] flex-1 items-center gap-2 rounded-sm border border-line bg-card px-3',
      )}
      role="img"
      aria-label={name}
    >
      <Icon size={14} weight="light" className="shrink-0 text-text-secondary" />
      <span className="font-display text-[11px] text-text-secondary">{name}</span>
    </div>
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
