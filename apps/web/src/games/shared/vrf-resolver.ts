import type { INSTANT_GAME_TYPES } from '@cryptoduels/shared/types/duel';
import { createDefaultRegistry } from '@cryptoduels/shared/types/game-plugin';
import type { GameResult } from '../types';

/**
 * VRF result interpretation shared by every instant (seed-driven) game.
 *
 * The on-chain `GameResolver` hands each player a value derived from one seed,
 * and every client-side game was repeating the same ten lines around it: read
 * the assignment, resolve the winner, map winner/loser to player order, build
 * the `GameResult`. Only the game type and how a raw value is *displayed*
 * differ, so both are parameters and the logic lives here once.
 *
 * @security PARITY: this module MUST produce identical results to
 * GameResolver.sol. Parity is guaranteed by delegating to the canonical
 * `GamePluginRegistry`, which mirrors the contract logic and is property-tested
 * against it — never by re-deriving the winner here.
 *
 * Load characteristics: the registry is a module singleton built once at import
 * time. Interpreting a result allocates one array and one object per duel and
 * touches no global state, so it stays safe at thousands of concurrent duels.
 */
const registry = createDefaultRegistry();

/**
 * Only seed-driven games can be interpreted here. Chess and Pong report their
 * own outcome (no VRF), so passing them would compile and then throw at runtime.
 */
type InstantGameType = (typeof INSTANT_GAME_TYPES)[number];

/**
 * Renders the revealed values as human-readable strings, given the value of the
 * winner and the value of the loser (in that order).
 */
export type VrfDisplay = (winnerValue: bigint, loserValue: bigint) => readonly [string, string];

/**
 * Builds an `interpretResult` for one game type.
 *
 * @param gameType registry id of an INSTANT game (0 coin flip, 1 dice, 2 higher/lower, 5 RPS)
 * @param display optional renderer; the default is the 1-based number every
 *   dice-like game shows for a 0-based roll.
 */
export function createVrfResolver(
  gameType: InstantGameType,
  display?: VrfDisplay,
): (seed: bigint, players: [string, string]) => GameResult {
  return function interpretResult(seed: bigint, players: [string, string]): GameResult {
    const [p1Value, p2Value] = registry.getAssignment(gameType, seed);
    const winnerId = registry.resolve(
      gameType,
      seed,
      players[0] as `0x${string}`,
      players[1] as `0x${string}`,
    );

    const winnerIndex = players[0] === winnerId ? 0 : 1;
    const loserIndex = 1 - winnerIndex;
    const values = [p1Value, p2Value] as const;

    const [winnerDisplay, loserDisplay] = display
      ? display(values[winnerIndex], values[loserIndex])
      : [String(Number(values[winnerIndex]) + 1), String(Number(values[loserIndex]) + 1)];

    return {
      winnerId,
      loserId: winnerIndex === 0 ? players[1] : players[0],
      winnerDisplay,
      loserDisplay,
      isTie: false,
    };
  };
}
