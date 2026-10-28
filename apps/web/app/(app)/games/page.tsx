import { GAME_META, type GameMeta } from '@cryptoduels/shared/constants/games';
import { TIERS } from '@cryptoduels/shared/constants/tiers';
import { SKILL_GAME_TYPES } from '@cryptoduels/shared/types/duel';
import type { Metadata } from 'next';
import { GamesFamily } from '@/games/ui/GamesFamily';
import { TrustBanner } from '@/games/ui/TrustBanner';
import { Chip } from '@/shared/ui/Chip';

export const metadata: Metadata = {
  title: 'Juegos',
};

/**
 * Games — the composition of the master design's frame 11.
 *
 * The cards come from GAME_META and the stake line from TIERS, so the page
 * cannot drift from the registry: it used to be written by hand with five
 * games and no durations, which is how the sixth one went missing.
 *
 * Two claims from the frame are deliberately absent. The measured average wait
 * ("8,4 s en los últimos 7 días") has no counterpart in the app - the metric we
 * keep is resolution latency, not matchmaking wait - and the queue count ("5")
 * does not match how queues are actually sharded. Neither is invented here.
 */

const ALL_GAMES: readonly GameMeta[] = Object.values(GAME_META);
const SKILL_TYPES: readonly number[] = SKILL_GAME_TYPES;

const chanceGames = ALL_GAMES.filter((game) => !SKILL_TYPES.includes(game.id));
const skillGames = ALL_GAMES.filter((game) => SKILL_TYPES.includes(game.id));

/** "≈ 8 s" under a minute, "≈ 2 min" above it. */
function formatDuration(seconds: number): string {
  return seconds < 60 ? `≈ ${seconds} s` : `≈ ${Math.round(seconds / 60)} min`;
}

const lowestStake = `desde $${Number(TIERS[0].entryAmount) / 1_000_000}`;

export default function GamesPage() {
  return (
    <div className="flex min-h-[100dvh] flex-col">
      {/* Body — frame 11 geometry: gap 20, padding [26, 64] */}
      <main className="flex flex-1 flex-col gap-5 pt-6.5 pl-16 pr-16 pb-10">
        {/* Head — head */}
        <div className="flex w-full justify-between items-end">
          <div className="flex flex-col gap-2">
            <span className="font-display text-[9.5px] font-semibold uppercase tracking-[0.14em] text-text-muted">
              Juegos · {ALL_GAMES.length} modos
            </span>
            <h1 className="font-display text-[40px] font-semibold leading-[1.1] tracking-[-0.02em] text-foreground">
              Azar verificable. Habilidad real.
            </h1>
            <p className="font-body text-[13px] leading-relaxed text-text-secondary">
              Los juegos de azar comparten cola; los de habilidad tienen la suya. Siempre contra
              otra persona, nunca contra la casa.
            </p>
          </div>
          <Chip variant="win">Sin ventaja de casa</Chip>
        </div>

        {/* Azar verificable family */}
        <GamesFamily
          title="Azar verificable"
          rule="Cola única · el servidor asigna el juego al emparejar"
          games={chanceGames}
          formatDuration={formatDuration}
          stakeLabel={lowestStake}
        />

        {/* Habilidad family */}
        <GamesFamily
          title="Habilidad"
          rule="Cola por juego · el resultado lo decide el tablero"
          games={skillGames}
          formatDuration={formatDuration}
          stakeLabel={lowestStake}
        />

        {/* Trust Banner — trust-banner */}
        <TrustBanner
          chanceCount={chanceGames.length}
          skillCount={skillGames.length}
          custody="Ninguna"
          houseEdge="0 %"
          lowestStake={lowestStake}
        />
      </main>
    </div>
  );
}
