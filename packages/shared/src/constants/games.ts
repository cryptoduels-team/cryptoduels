import { GameType as GT } from '../types/duel';

export interface GameMeta {
  readonly id: GT;
  readonly name: string;
  readonly slug: string;
  readonly description: string;
  readonly durationSeconds: number;
  /** Retired games stay in the registry (on-chain history resolves them)
   *  but no UI may list them as playable (docs/product/GAMES.md).
   *  Presence-only: `retired: true` — there is no "un-retire" flag. */
  readonly retired?: true;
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
    name: 'Dados',
    slug: 'dice-roll',
    // Frame 11's card copy: the rule in one sentence, same as the design.
    description: 'Dos tiradas distintas. La más alta se lleva el bote.',
    durationSeconds: 9,
  },
  [GT.HIGHER_LOWER]: {
    id: GT.HIGHER_LOWER,
    name: 'Mayor o menor',
    slug: 'higher-lower',
    description: 'Saca un número del 1–100. El más alto gana.',
    durationSeconds: 8,
  },
  [GT.CHESS]: {
    id: GT.CHESS,
    name: 'Ajedrez',
    slug: 'chess',
    // Frame 11's card copy, corrected: the worker validates with chess.js and
    // settles on-chain via resolveSkillDuel with the replay hash. It does not
    // sign the result — claiming that would be false about a money path.
    description: 'Chess.js valida cada movimiento. El resultado se liquida on-chain con el replay.',
    durationSeconds: 120,
  },
  [GT.PONG]: {
    id: GT.PONG,
    name: 'Pong',
    slug: 'pong',
    // Frame 11 says "Próximamente en la arena"; Pong already ships (it is in
    // PLAYABLE_GAME_IDS and playable from /practica), so the card describes
    // what exists instead of announcing it.
    description: 'Netcode autoritativo en el worker. Física determinista a 60 Hz.',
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

/** Ids a player may start a duel for: retired games are excluded at every
 *  offering boundary (listing, URL validation), while display/resolution of
 *  historical duels still resolves them (docs/product/GAMES.md). */
export const PLAYABLE_GAME_IDS: readonly GT[] = Object.freeze(
  Object.values(GAME_META)
    .filter((game) => !game.retired)
    .map((game) => game.id),
);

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
