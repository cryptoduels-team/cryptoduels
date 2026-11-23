/**
 * Named indices for the `duels()` return tuple.
 *
 * The worker reads this struct positionally, so these numbers are the contract it
 * depends on. `skillAtMatch` was not in the struct when this comment was last
 * written; it claimed ten fields while the contract had twelve, and nothing was
 * checking. That is what `DUEL_FIELD_NAMES` and the ABI gate exist to prevent: the
 * index is only correct while the name at that index in the contract still matches.
 *
 * Append only. The contract is a UUPS proxy, so storage is append-only too, and
 * reordering would break every consumer that reads by position.
 */
export const DUEL_FIELD = {
  PLAYER1: 0,
  PLAYER2: 1,
  AMOUNT: 2,
  GAME_TYPE: 3,
  TIER: 4,
  STATUS: 5,
  CREATED_BLOCK: 6,
  VRF_REQUEST_HASH: 7,
  DRAW_SEED: 8,
  DRAW_SEED_STORED: 9,
  FEE_BPS_AT_MATCH: 10,
  SKILL_AT_MATCH: 11,
} as const;

/**
 * The contract's own name for each field, in the same order.
 *
 * A signature cannot carry this: `duels()` returns a tuple of types, and two
 * `uint256`s swap places without changing it. Names are the only place the
 * ordering is written down, so the gate compares them against the artifact.
 */
export const DUEL_FIELD_NAMES = {
  PLAYER1: 'player1',
  PLAYER2: 'player2',
  AMOUNT: 'amount',
  GAME_TYPE: 'gameType',
  TIER: 'tier',
  STATUS: 'status',
  CREATED_BLOCK: 'createdBlock',
  VRF_REQUEST_HASH: 'vrfRequestHash',
  DRAW_SEED: 'drawSeed',
  DRAW_SEED_STORED: 'drawSeedStored',
  FEE_BPS_AT_MATCH: 'feeBpsAtMatch',
  SKILL_AT_MATCH: 'skillAtMatch',
} as const satisfies Record<keyof typeof DUEL_FIELD, string>;

// Re-export the full vault ABI for parity gate consumers.
export { DUEL_RESOLVED_EVENT, vaultAbi } from './abi/vault.js';
export { vaultQueueAbi } from './abi/vault-queue.js';
