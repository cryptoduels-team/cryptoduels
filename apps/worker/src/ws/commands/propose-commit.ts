/**
 * The commit proposal: what the pairing sends to each player instead of signing
 * a duel for them.
 *
 * Before ADR-0026 the pairing ended with an operator transaction that created the
 * duel on-chain. Now it ends here: each player is told which side of the
 * commitment is theirs and signs it themselves. Nothing in this module moves
 * money or creates state on-chain; it only tells each player what to sign.
 *
 * Two messages, on purpose:
 *   - `match:commit_required` goes to both, immediately, so the creator can start
 *     and the joiner knows they are waiting for an id they do not have yet;
 *   - `match:join_ready` (see `notify-join-ready.ts`) reaches the joiner once the
 *     creator's `DuelIntentCreated` exists on-chain.
 *
 * Neither message means "you are in a duel". That is `match:found`, and it keeps
 * coming only from the processor after a confirmed `DuelCreated` (property #7).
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
