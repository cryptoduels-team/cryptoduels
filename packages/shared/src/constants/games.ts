import type { GameType } from '../types/duel';
import { GameType as GT } from '../types/duel';

export interface GameMeta {
  readonly id: GameType;
  readonly name: string;
  readonly slug: string;
  readonly description: string;
  readonly durationSeconds: number;
}

export const GAME_META: Readonly<Record<GameType, GameMeta>> = {
  [GT.COIN_FLIP]: {
    id: GT.COIN_FLIP,
    name: 'Cara o cruz',
    slug: 'coin-flip',
    description: 'Cara o cruz. Azar puro, resultado instantáneo.',
    durationSeconds: 8,
  },
  [GT.DICE]: {
    id: GT.DICE,
    name: 'Lanza dados',
    slug: 'dice-roll',
    description: 'Lanza el dado. El número más alto gana.',
    durationSeconds: 9,
  },
  [GT.HIGHER_LOWER]: {
    id: GT.HIGHER_LOWER,
    name: 'Mayor/menor',
    slug: 'higher-lower',
    description: 'Saca un número del 1–100. El más alto gana.',
    durationSeconds: 8,
  },
} as const;

/** Backward-compat: derived from GAME_META — do not edit directly. */
export const GAME_LABELS: Record<GameType, string> = Object.fromEntries(
  Object.values(GAME_META).map((g) => [g.id, g.name]),
) as Record<GameType, string>;

/** Backward-compat: derived from GAME_META — do not edit directly. */
export const GAME_DURATIONS: Record<GameType, number> = Object.fromEntries(
  Object.values(GAME_META).map((g) => [g.id, g.durationSeconds]),
) as Record<GameType, number>;
