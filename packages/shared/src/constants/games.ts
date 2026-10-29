import { GameType as GT } from '../types/duel';

export interface GameMeta {
  readonly id: GT;
  readonly name: string;
  readonly slug: string;
  readonly description: string;
  readonly durationSeconds: number;
  /** Retired games stay in the registry (on-chain history resolves them)
   *  but no UI may list them as playable (docs/product/GAMES.md). */
  readonly retired?: boolean;
}

export const GAME_META: Record<GT, GameMeta> = Object.freeze({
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
  [GT.CHESS]: {
    id: GT.CHESS,
    name: 'Ajedrez',
    slug: 'chess',
    description: 'Estrategia pura. 1 minuto por jugador.',
    durationSeconds: 120,
  },
  [GT.PONG]: {
    id: GT.PONG,
    name: 'Pong',
    slug: 'pong',
    description: 'Reflejos contra reflejos en tiempo real.',
    durationSeconds: 120,
  },
  [GT.ROCK_PAPER_SCISSORS]: {
    id: GT.ROCK_PAPER_SCISSORS,
    name: 'Piedra, papel o tijera',
    slug: 'rock-paper-scissors',
    description: 'El sistema asigna piedra, papel o tijera. El ganador se decide con la semilla.',
    durationSeconds: 8,
    retired: true,
  },
} as const satisfies Record<GT, GameMeta>);

/** Backward-compat: derived from GAME_META — do not edit directly. */
export const GAME_LABELS: Record<GT, string> = Object.freeze(
  Object.fromEntries(Object.values(GAME_META).map((g) => [g.id, g.name])) as Record<GT, string>,
);

/** Backward-compat: derived from GAME_META — do not edit directly. */
export const GAME_DURATIONS: Record<GT, number> = Object.freeze(
  Object.fromEntries(Object.values(GAME_META).map((g) => [g.id, g.durationSeconds])) as Record<
    GT,
    number
  >,
);
