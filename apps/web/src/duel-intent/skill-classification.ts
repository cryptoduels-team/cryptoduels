/**
 * Skill or chance, decided by the chain rather than by a literal in the UI.
 *
 * Two components and one hook each answered this with `gameType === 3 || gameType === 4`,
 * which is the same hardcoded list the worker had. It stops being true the moment an
 * admin reclassifies a game: on Saigon, `isSkillGameType(4)` is false, so pong is a
 * chance game on chain while the UI still treated it as skill and sent no VRF fee.
 *
 * The intent carries the answer the contract froze when it was opened. Read that.
 * The local list is only for intents created before the field existed, and the caller
 * can tell the difference because the frozen value is 0 in exactly that case.
 */
export const SKILL_SNAPSHOT_UNSET = 0;
export const SKILL_SNAPSHOT_CHANCE = 1;
export const SKILL_SNAPSHOT_SKILL = 2;

/** The games that were skill based when the field was introduced. Legacy only. */
export const LEGACY_SKILL_GAME_TYPES: readonly number[] = [3, 4];

/**
 * Whether joining or creating this game needs a VRF fee.
 *
 * @param skillAtCreation The frozen value from the intent: 0, 1 or 2.
 * @param gameType        Used only when the frozen value is 0 (legacy intent).
 */
export function isSkillGameFromSnapshot(skillAtCreation: number, gameType: number): boolean {
  if (skillAtCreation === SKILL_SNAPSHOT_SKILL) return true;
  if (skillAtCreation === SKILL_SNAPSHOT_CHANCE) return false;
  return LEGACY_SKILL_GAME_TYPES.includes(gameType);
}
