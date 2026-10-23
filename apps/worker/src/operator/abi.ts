/**
 * Named indices for the `duels()` return tuple.
 *
 * The on-chain Duel struct (CryptoDuelsVault.sol) has 10 fields in this order:
 *   player1, player2, amount, gameType, tier, status, createdBlock, vrfRequestHash,
 *   drawSeed, drawSeedStored
 *
 * Using named constants prevents silent breakage when the struct changes.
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

// Re-export the full vault ABI for parity gate consumers.
export { DUEL_RESOLVED_EVENT, vaultAbi } from './abi/vault.js';
