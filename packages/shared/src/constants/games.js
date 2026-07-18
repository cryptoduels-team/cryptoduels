import { GameType as GT } from '../types/duel';
export const GAME_META = Object.freeze({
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
});
/** Backward-compat: derived from GAME_META — do not edit directly. */
export const GAME_LABELS = Object.freeze(Object.fromEntries(Object.values(GAME_META).map((g) => [g.id, g.name])));
/** Backward-compat: derived from GAME_META — do not edit directly. */
export const GAME_DURATIONS = Object.freeze(Object.fromEntries(Object.values(GAME_META).map((g) => [g.id, g.durationSeconds])));
//# sourceMappingURL=games.js.map