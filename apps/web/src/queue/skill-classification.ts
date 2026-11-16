/**
 * Skill or chance, decided by the chain rather than by a literal in the UI.
 *
 * Skill games (Chess=3, Pong=4) send 0 value to createDuelFromQueue.
 * Chance games forward the VRF fee as msg.value.
 *
 * When the contract changes the classification, this set is the single source
 * of truth for the client.
 */
import { SKILL_GAME_TYPES } from '@cryptoduels/shared/types/duel';

/** The games that require 0 value for createDuelFromQueue. */
export const SKILL_GAME_TYPE_VALUES: ReadonlySet<number> = new Set(SKILL_GAME_TYPES);

/** Whether creating this game from queue needs a VRF fee attached. */
export function isSkillGame(gameType: number): boolean {
  return SKILL_GAME_TYPE_VALUES.has(gameType);
}
