/**
 * Snapshot broadcast helpers — extracted from `game-manager.ts` so the
 * manager stays under the enforced 400-line cap.
 *
 * The broadcast layer is a pure transform: take a `PongGame`, produce a
 * wire-safe `PongStateSnapshot`, and ship it to each participant if their
 * socket is OPEN and inside the backpressure budget. Nothing here owns
 * runtime state — the manager keeps the `games` map and decides when to
 * call `broadcastPongSnapshots`.
 *
 * The 30 Hz broadcast cadence (every `SNAPSHOT_EVERY_N_TICKS` physics ticks)
 * lives in the manager loop; this module trusts the caller has already
 * filtered active games or applied the cadence gate.
 */

import crypto from 'node:crypto';
import {
  PONG_BACKPRESSURE_THRESHOLD,
  SNAPSHOT_EVERY_N_TICKS,
} from '@cryptoduels/shared/games/pong/constants';
import type { PongStateSnapshot } from '@cryptoduels/shared/games/pong/types';
import { WebSocket } from 'ws';
import { logger } from '../../logger.js';
import type { AuthenticatedWebSocket } from '../../ws/types.js';
import type { PongGame } from './types.js';

/**
 * Build the wire-safe snapshot payload for a single game. Pure transform —
 * `bigint` → `string`, score / paddle coordinates copied verbatim. The shape
 * is the public contract the frontend reconciles against.
 */
export function buildSnapshot(game: PongGame): PongStateSnapshot {
  const s = game.state;
  return {
    duelId: s.duelId.toString(),
    tick: s.tick,
    lastProcessedSequenceNumber: { p1: s.lastProcessedSeq.p1, p2: s.lastProcessedSeq.p2 },
    ball: { x: s.ball.x, y: s.ball.y, vx: s.ball.vx, vy: s.ball.vy },
    p1Y: s.p1Y,
    p2Y: s.p2Y,
    score: { p1: s.score.p1, p2: s.score.p2 },
    timeRemainingMs: s.timeRemainingMs,
    serving: s.serving,
  };
}

/**
 * Send `payload` on `ws` iff the socket is OPEN and the outbound buffer is
 * below `PONG_BACKPRESSURE_THRESHOLD`. Skips silently with a structured warn
 * line otherwise — the operator sees dropped snapshots in the log stream.
 *
 * Returns `void` rather than a status enum because the manager has no
 * recovery path for a per-snapshot drop; the next snapshot rebuilds the
 * full state and the client reconciles.
 */
export function sendSnapshotIfOpen(
  ws: AuthenticatedWebSocket | null,
  payload: string,
  duelId: bigint,
  address: `0x${string}`,
): void {
  if (!ws) return;
  if (ws.readyState !== WebSocket.OPEN) {
    logger.warn('pong:snapshot_skipped', { duelId, address, reason: 'not_open' });
    return;
  }
  if (ws.bufferedAmount > PONG_BACKPRESSURE_THRESHOLD) {
    logger.warn('pong:snapshot_skipped', {
      duelId,
      address,
      reason: 'backpressure',
      buffered: ws.bufferedAmount,
    });
    return;
  }
  ws.send(payload);
}

/**
 * Walk every game in `games`, gate on `status === 'active'` and the broadcast
 * cadence (every `SNAPSHOT_EVERY_N_TICKS` physics ticks), and ship the
 * snapshot to both participants. Caller passes `this.games.values()` from
 * the manager so we don't need to share the `Map` directly.
 */
export function broadcastPongSnapshots(games: Iterable<PongGame>): void {
  for (const game of games) {
    if (game.state.status !== 'active') continue;
    if (game.state.tick % SNAPSHOT_EVERY_N_TICKS !== 0) continue;
    const snapshot = buildSnapshot(game);
    const payload = JSON.stringify({ type: 'pong:state_snapshot', payload: snapshot });
    sendSnapshotIfOpen(game.p1Ws, payload, game.state.duelId, game.state.p1Address);
    sendSnapshotIfOpen(game.p2Ws, payload, game.state.duelId, game.state.p2Address);
  }
}

/**
 * Emit the discrete `pong:score_update` point event to both participants —
 * exactly once per goal, OUTSIDE the 30 Hz snapshot cadence (the schema
 * marks it ack'd so the UI animation/sound fires exactly once even if the
 * scored→serving snapshot is dropped; the keyframe anchors the client
 * mid-transition). Advisory: this message was a dead protocol path — the
 * schema and web handler existed but the worker never sent it.
 * `nextServeTowards` mirrors tick.ts's re-serve convention (toward the
 * scored-ON player).
 */
export function broadcastScoreUpdate(game: PongGame, scorer: 'p1' | 'p2'): void {
  const towards: 'left' | 'right' = scorer === 'p1' ? 'right' : 'left';
  const payload = JSON.stringify({
    type: 'pong:score_update',
    correlationId: crypto.randomUUID(),
    payload: {
      duelId: game.state.duelId.toString(),
      scorer,
      newScore: { p1: game.state.score.p1, p2: game.state.score.p2 },
      nextServeTowards: towards,
      keyframe: buildSnapshot(game),
    },
  });
  sendSnapshotIfOpen(game.p1Ws, payload, game.state.duelId, game.state.p1Address);
  sendSnapshotIfOpen(game.p2Ws, payload, game.state.duelId, game.state.p2Address);
}
