/**
 * The commit proposal: what the pairing sends to each player instead of signing
 * a duel for them.
 *
 * Before ADR-0026 the pairing ended with an operator transaction that created
 * the duel on-chain. Now it ends here: after ADR-0036 the queue has already
 * paired both players, so a single message tells each of them to create the
 * duel on-chain themselves:
 *   - `match:commit_required` goes to both, immediately. Either player may
 *     call `createDuelFromQueue`; the vault enforces first-creator-wins and
 *     reverts the second call with NotReady, so `role` is a client-side
 *     tiebreaker, not an on-chain constraint.
 *
 * Nothing in this module moves money or creates state on-chain; it only tells
 * each player what to sign. The countdown deadline is the pending-proposal TTL
 * — the tightest window the worker enforces (the sweeper re-queues the pair
 * at expiry). On-chain the queue entry's TTL is the real authority, so a late
 * commit can still succeed.
 *
 * This message does not mean "you are in a duel". That is `match:found`, and
 * it keeps coming only from the processor after a confirmed `DuelCreated`
 * (property #7).
 */

import type { ServerMessage } from '@cryptoduels/shared/types/message-server';
import type { MatchResult } from '../../infra/interfaces.js';
import { logger } from '../../logger.js';
import { PENDING_MATCH_TTL_MS } from '../../matchmaking/pending-match.js';

export interface CommitNotifierDeps {
  readonly notifyPlayer: (address: `0x${string}`, message: ServerMessage) => boolean;
}

export function proposeCommit(matched: MatchResult, deps: CommitNotifierDeps): void {
  // tryMatch returns the pair in queue order, so player1 waited longer: that is
  // the FIFO tiebreak and it needs no extra field on MatchResult.
  notifyOne(matched, matched.player1, 'creator', matched.player2, deps);
  notifyOne(matched, matched.player2, 'joiner', matched.player1, deps);
}

function notifyOne(
  matched: MatchResult,
  address: `0x${string}`,
  role: 'creator' | 'joiner',
  opponent: `0x${string}`,
  deps: CommitNotifierDeps,
): void {
  try {
    const message: ServerMessage = {
      type: 'match:commit_required',
      payload: {
        role,
        opponent,
        gameType: matched.gameType,
        tier: matched.tierId,
        // Server-clock absolute deadline (unix seconds): the client counts down
        // to it verbatim and never adds its own clock (L20/S20 — clock skew).
        expiresAt: Math.floor(Date.now() / 1000) + Math.floor(PENDING_MATCH_TTL_MS / 1000),
        // Deprecated alias for the pre-L20 clients, sent during the alias window.
        expiresInMs: PENDING_MATCH_TTL_MS,
      },
    };
    deps.notifyPlayer(address, message);
  } catch (err) {
    // A player who cannot be told still has a proposal in Redis that will expire.
    // Failing here would abort the pairing for the other player too.
    // Countable on purpose: this player will never learn about the pairing, and
    // the proposal will expire in their name. Without a distinct log line that
    // looks like a normal abandoned pair and nobody chases it.
    logger.error('pairing:commit_notify_failed', { address, role, opponent, err });
  }
}
