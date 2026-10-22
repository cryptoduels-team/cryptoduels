/**
 * Pending match proposals: the window between "the queue paired you" and "both
 * players have signed".
 *
 * ADR-0026 keeps the pairing off-chain and moves the money commitment on-chain,
 * so there is a real interval where two players are matched but no duel exists
 * yet. This module is the only representation of that interval.
 *
 * The proposal is written by the pairing Lua script, in the same atomic step
 * that pops both players from the queue: a player can never be popped without a
 * proposal, and can never hold two, because the pop already guarantees they left
 * exactly one queue.
 *
 * It is deliberately *not* the duel state (`mm:duel:{address}`): that hash means
 * "you are in a duel", and the constitution's property #7 says only a confirmed
 * `DuelCreated` may claim that. A proposal is a proposal.
 */
import type { Redis } from 'ioredis';
import { PREFIX } from './redis-queue-keys.js';

/**
 * How long a pair has to sign before the proposal is abandoned.
 *
 * Below the contract's 60s intent TTL on purpose: the creator spends that TTL
 * waiting for the joiner, so the proposal must expire first and leave room for
 * the joiner's own transaction to land.
 */
export const PENDING_MATCH_TTL_MS = 45_000;

export const PENDING_KEY_PREFIX = `${PREFIX}:pending:`;

export function pendingMatchKey(address: string): string {
  return `${PENDING_KEY_PREFIX}${address.toLowerCase()}`;
}

export type PendingRole = 'creator' | 'joiner';

export interface PendingMatch {
  readonly address: `0x${string}`;
  readonly partner: `0x${string}`;
  readonly gameType: number;
  readonly tierId: number;
  readonly role: PendingRole;
  /** Queue score the player had when paired — their FIFO position, for re-queueing. */
  readonly roleSince: bigint;
}

export async function readPendingMatch(
  redis: Redis,
  address: `0x${string}`,
): Promise<PendingMatch | null> {
  const hash = await redis.hgetall(pendingMatchKey(address));
  if (hash.partner === undefined) return null;
  return {
    address,
    partner: hash.partner as `0x${string}`,
    gameType: Number(hash.gameType),
    tierId: Number(hash.tierId),
    role: hash.role === 'creator' ? 'creator' : 'joiner',
    roleSince: BigInt(hash.roleSince ?? '0'),
  };
}

/**
 * Clears the proposal for both players.
 *
 * It takes the expected partner because a proposal may already have been
 * replaced: if the pair timed out and the same player was re-paired, deleting
 * blindly would erase the new proposal and leave that pair unable to commit.
 */
export async function clearPendingMatch(
  redis: Redis,
  address: `0x${string}`,
  expectedPartner?: `0x${string}`,
): Promise<void> {
  const current = await readPendingMatch(redis, address);
  if (current === null) return;
  if (
    expectedPartner !== undefined &&
    current.partner.toLowerCase() !== expectedPartner.toLowerCase()
  ) {
    return;
  }
  await redis.del(pendingMatchKey(address), pendingMatchKey(current.partner));
}
