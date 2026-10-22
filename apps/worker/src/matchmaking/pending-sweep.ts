/**
 * Undo a pairing that nobody signed.
 *
 * The pairing script marks both players `inDuel` and writes the proposal. If
 * neither player signs, the proposal's TTL expires — but the `inDuel` mark does
 * not, and a player marked in-duel with no duel can never join a queue again.
 * That is the failure this module exists to prevent.
 *
 * The sweep index is written in the same atomic step as the pairing, so a pairing
 * can never exist without a way back: it holds `addr1:addr2:tier:game:score1:score2`
 * scored by the moment the proposal expires.
 *
 * On expiry the players return to the queue **at their original FIFO score**, not
 * at the back. A player who never got to sign did not choose to wait again, and
 * property #1 says the queue order is the position they had.
 */
import type { Redis } from 'ioredis';
import { logger } from '../logger.js';
import { PENDING_KEY_PREFIX } from './pending-match.js';
import { DUEL_KEY_PREFIX, INDUEL_KEY, PREFIX } from './redis-queue-keys.js';

export const PENDING_SWEEP_KEY = `${PREFIX}:pending:sweep`;

/** Bound per pass so one sweep can never stall the tick under a burst. */
const SWEEP_BATCH = 50;

export interface ExpiredProposal {
  readonly player1: `0x${string}`;
  readonly player2: `0x${string}`;
  readonly tierId: number;
  readonly gameType: number;
  readonly score1: number;
  readonly score2: number;
}

export function encodeProposalKey(p: ExpiredProposal): string {
  return [p.player1, p.player2, p.tierId, p.gameType, p.score1, p.score2].join(':');
}

export function decodeProposalKey(member: string): ExpiredProposal | null {
  const parts = member.split(':');
  if (parts.length !== 6) return null;
  const [player1, player2, tierId, gameType, score1, score2] = parts as [
    string,
    string,
    string,
    string,
    string,
    string,
  ];
  // Mixed case is accepted: addresses reach this module exactly as the pairing
  // script wrote them, and rewriting the case here would make the decoded value
  // differ from the key the player is known by.
  if (![player1, player2].every((a) => /^0x[0-9a-fA-F]{40}$/.test(a))) return null;
  return {
    player1: player1 as `0x${string}`,
    player2: player2 as `0x${string}`,
    tierId: Number(tierId),
    gameType: Number(gameType),
    score1: Number(score1),
    score2: Number(score2),
  };
}

export interface SweepDeps {
  readonly redis: Redis;
  /** Removes the proposal hash and the in-duel marks, then re-queues both sides. */
  readonly requeueAtOriginalPosition: (proposal: ExpiredProposal) => Promise<void>;
  readonly now?: () => number;
}

/**
 * Returns how many proposals were undone. Everything is best-effort and idempotent:
 * a proposal whose players already signed is simply absent, and undoing it twice
 * re-queues nobody because the sweep entry is removed before the work is done.
 */
export async function sweepExpiredProposals(deps: SweepDeps): Promise<number> {
  const now = deps.now?.() ?? Date.now();
  const expired = await deps.redis.zrange(
    PENDING_SWEEP_KEY,
    '-inf',
    String(now),
    'BYSCORE',
    'LIMIT',
    0,
    SWEEP_BATCH,
  );
  if (expired.length === 0) return 0;

  let undone = 0;
  for (const member of expired) {
    // Remove first: a crash mid-way must not undo the same pairing twice, and the
    // rest of the work is idempotent by itself.
    const removed = await deps.redis.zrem(PENDING_SWEEP_KEY, member);
    if (removed === 0) continue;

    const proposal = decodeProposalKey(member);
    if (proposal === null) {
      logger.warn('pairing:sweep_unparsable', { member });
      continue;
    }
    try {
      await deps.requeueAtOriginalPosition(proposal);
      undone += 1;
    } catch (err) {
      logger.error('pairing:sweep_failed', { proposal: member, err });
    }
  }
  return undone;
}

/** Clears every trace of the proposal for both players of an abandoned pair. */
export async function clearProposalState(redis: Redis, proposal: ExpiredProposal): Promise<void> {
  const pipeline = redis.pipeline();
  pipeline.del(
    `${PENDING_KEY_PREFIX}${proposal.player1}`,
    `${PENDING_KEY_PREFIX}${proposal.player2}`,
  );
  pipeline.srem(INDUEL_KEY, proposal.player1, proposal.player2);
  pipeline.del(`${DUEL_KEY_PREFIX}${proposal.player1}`, `${DUEL_KEY_PREFIX}${proposal.player2}`);
  await pipeline.exec();
}
