/**
 * Builds a mock on-chain duel tuple matching the CryptoDuelsVault.getDuel() return shape.
 * Used by duel-reaper and reconcile tests.
 */

import { DUEL_FIELD } from '../../operator/abi.js';
import { PLAYER_A, PLAYER_B } from './constants.js';

export function makeOnChainTuple(status: number, createdBlock = 800n, gameType = 0) {
  const tuple = new Array(DUEL_FIELD.CREATED_BLOCK + 1);
  tuple[DUEL_FIELD.PLAYER1] = PLAYER_A;
  tuple[DUEL_FIELD.PLAYER2] = PLAYER_B;
  tuple[DUEL_FIELD.AMOUNT] = 1_000_000n;
  tuple[DUEL_FIELD.GAME_TYPE] = gameType;
  tuple[DUEL_FIELD.TIER] = 1;
  tuple[DUEL_FIELD.STATUS] = BigInt(status);
  tuple[DUEL_FIELD.CREATED_BLOCK] = createdBlock;
  tuple[DUEL_FIELD.VRF_REQUEST_HASH] =
    '0x0000000000000000000000000000000000000000000000000000000000000000';
  return tuple;
}
