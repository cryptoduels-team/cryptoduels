// Game name resolution — pure function extracted from mapping.ts for testability.
// This matches IGameResolver uint8 enum values in the contracts.

export const GAME_NAMES: string[] = ['UNKNOWN', 'COIN_FLIP', 'DICE', 'HIGHER_LOWER'];

/**
 * Resolve a game type uint8 to its human-readable name.
 * @param gameType — uint8 value from the contract (1=COIN_FLIP, 2=DICE, 3=HIGHER_LOWER)
 * @returns game name string; "UNKNOWN" for out-of-range values
 */
export function gameName(gameType: number): string {
  if (gameType >= 1 && gameType <= 3) {
    return GAME_NAMES[gameType];
  }
  return 'UNKNOWN';
}
