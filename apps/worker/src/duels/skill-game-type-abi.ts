/**
 * The vault getter that answers "is this game type skill or chance".
 *
 * Declared once so the reaper and the creator cannot drift apart, and kept out of
 * the worker's curated `vaultAbi` because that one is checked by the parity gate and
 * adding a getter there is a wider change than this wiring needs.
 */
export const SKILL_GAME_TYPE_ABI = [
  {
    inputs: [{ name: '', type: 'uint8' }],
    name: 'isSkillGameType',
    outputs: [{ name: '', type: 'bool' }],
    stateMutability: 'view',
    type: 'function',
  },
] as const;
