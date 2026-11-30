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
import { withAbortTimeout } from '../concurrency/abort-signal-timeout.js';
import { PREFIX } from './redis-queue-keys.js';

/**
 * How long a pair has to sign before the proposal is abandoned.
 *
 * ADR-0040 raised this from 45s: the player-side flow reads the queue entry
 * over the public RPC (read-after-write lag plus TanStack revalidation), and
 * 45s let the proposal expire before a slow client could even see the
 * "commit required" card — the lobby-one-button e2e lost that race 14 runs
 * running. 90s is still well inside the on-chain queue entry TTL
 * (`QUEUE_TTL` = 600 s in CryptoDuelsVaultQueue.sol): a stalled pairing
 * dissolves first, so the sweeper re-queues both players and re-matches them
 * while their escrowed queue entries are still live.
 */
export const PENDING_MATCH_TTL_MS = 90_000;

/**
 * Bound for the proposal read. A wedged Redis read must not stall the
 * matchmaking path: `withAbortTimeout` rejects the read so callers fail
 * closed. Same 3 s cap as the vault RPC reads (ws/commands/join-queue.ts).
 */
export const PENDING_MATCH_READ_TIMEOUT_MS = 3_000;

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
  const hash = await withAbortTimeout(
    redis.hgetall(pendingMatchKey(address)),
    PENDING_MATCH_READ_TIMEOUT_MS,
  );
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
 *
 * NOTE (senior gate R3, PR #1775): this is NOT the production clearing path —
 * the sweeper clears proposals inside the atomic `requeuePair` Lua step, so
 * the read-then-del here is a residual primitive with zero production
 * callers. Do not wire new code to it: the read→del window is not atomic
 * (a sweeper re-pair landing between the two calls would be erased). New
 * clearing belongs in requeue-pair.ts.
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

/**
 * Is this player inside the signing window of a live pairing?
 *
 * Answers the question the stale-state recovery has to ask before it treats a
 * Redis in-duel mark as leftover state: with a live proposal the mark is
 * correct (ADR-0026 — a proposal is not a duel yet), and clearing it would
 * break a pair that is still signing. Without Redis, matchmaking is already
 * fail-closed, so there is no pairing to preserve.
 */
export async function hasLivePairing(
  redis: Redis | undefined,
  address: `0x${string}`,
): Promise<boolean> {
  if (!redis) return false;
  return (await readPendingMatch(redis, address)) !== null;
}
