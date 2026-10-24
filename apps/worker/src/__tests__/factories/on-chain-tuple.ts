/**
 * Builds a mock on-chain duel tuple matching the CryptoDuelsVault.duels() return shape.
 * Used by duel-reaper and reconcile tests.
 *
 * Built at the full struct depth on purpose. It used to stop at CREATED_BLOCK + 1,
 * which meant every test ran against a seven-element tuple while the contract returns
 * twelve - so a guard that accepted too few fields could never fail a test.
 */

import { DUEL_FIELD } from '../../operator/abi.js';
import { PLAYER_A, PLAYER_B } from './constants.js';

export function makeOnChainTuple(status: number, createdBlock = 800n, gameType = 0) {
  const tuple = new Array(DUEL_FIELD.SKILL_AT_MATCH + 1);
  tuple[DUEL_FIELD.PLAYER1] = PLAYER_A;
  tuple[DUEL_FIELD.PLAYER2] = PLAYER_B;
  tuple[DUEL_FIELD.AMOUNT] = 1_000_000n;
  tuple[DUEL_FIELD.GAME_TYPE] = gameType;
  tuple[DUEL_FIELD.TIER] = 1;
  tuple[DUEL_FIELD.STATUS] = BigInt(status);
  tuple[DUEL_FIELD.CREATED_BLOCK] = createdBlock;
  tuple[DUEL_FIELD.VRF_REQUEST_HASH] =
    '0x0000000000000000000000000000000000000000000000000000000000000000';
  tuple[DUEL_FIELD.DRAW_SEED] = 0n;
  tuple[DUEL_FIELD.DRAW_SEED_STORED] = false;
  tuple[DUEL_FIELD.FEE_BPS_AT_MATCH] = 400;
  // 0 = not recorded, so the reaper falls back to the local list exactly as it did
  // before the freeze. A test that wants a frozen value passes one explicitly.
  tuple[DUEL_FIELD.SKILL_AT_MATCH] = 0;
  return tuple;
}
