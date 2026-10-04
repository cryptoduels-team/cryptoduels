import type { GameId } from '@/history/data/types';

/**
 * Coverage sentinel data for `duel-columns.tsx`.
 *
 * Co-located with the column definitions so adding a new `GameId` forces
 * editing this map — making it impossible to introduce a game without an
 * explicit icon decision. The test reads `GAME_ICON_COVERAGE` and asserts
 * every entry is `true` for every member of `GAME_ID_LIST`.
 *
 * Pattern mirrors `RegistryIconCoverage` from the P4.3 grade-up.
 */
export const GAME_ID_LIST = [
  'coin-flip',
  'dice-roll',
  'higher-lower',
  'rock-paper-scissors',
] as const satisfies readonly GameId[];

export const GAME_ICON_COVERAGE: Record<GameId, boolean> = {
  'coin-flip': true,
  'dice-roll': true,
  'higher-lower': true,
  'rock-paper-scissors': true,
};
