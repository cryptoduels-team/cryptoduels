/**
 * Worker-side Pong types — full game state, queues, replay log, and the
 * `PongGame` envelope that pairs state with WS socket refs.
 *
 * Lives in `apps/worker/src/games/pong/` because these shapes carry server
 * runtime concerns (`bigint` timestamps from `process.hrtime.bigint()`,
 * `AuthenticatedWebSocket` references, mutable input queues) that NEVER
 * leave the worker. The wire-safe variants (`PongStateSnapshot`,
 * `PongInput`, `PongReplayEntry`) live in `@cryptoduels/shared/games/pong/types`
 * — the manager imports them and serialises them outward.
 *
 * `PongGameState` is mutable by design: the 60 Hz loop walks `games.values()`
 * and mutates each entry in place to keep allocator pressure low (Node 22 LTS
 * GC + 30 Hz × 20 games × deep clones would dominate CPU at this scale).
 */

import type { BallState } from '@cryptoduels/shared/games/pong/physics';
import type { PongInput, PongReplayEntry } from '@cryptoduels/shared/games/pong/types';
import type { AuthenticatedWebSocket } from '../../ws/types.js';

/**
 * Reasons a Pong game can transition to `status='ended'`.
 *
 *   - `points`        — first-to-N (`POINTS_TO_WIN`) win.
 *   - `time`          — clock expired with a non-tied score.
 *   - `forfeit`       — grace timer fired without a reconnect.
 *   - `sudden_death`  — clock expired tied AND `SUDDEN_DEATH_MAX_MS` elapsed
 *                       past zero with the tie unresolved (resolver picks the
 *                       deterministic winner from `crypto.getRandomValues`).
 *   - `golden_goal`   — sudden-death goal broke the tie (next-goal-wins;
 *                       see ADR-0013).
 *   - `draw`          — bookkeeping for explicit draw resolutions.
 *
 * Consumer registry — every switch/union over this type MUST be updated
 * when a variant is added (the compiler only catches exhaustive switches):
 *   - worker: `resolver.ts` (winner routing), `pong-reason.ts humanReason`
 *     (exhaustive switch → Spanish finalReason), `infra/event-bus.ts`
 *     (PongGameEnded payload), `games/pong/step.ts` (onEnd pass-through).
 *   - shared: `games/pong/tick.ts` (PongTickEndReason),
 *     `types/message-server.ts` (pong:game_over wire payload).
 *   - client: `usePongGameLoop.ts` (sudden_death freeze vs endGame).
 *   - subgraph: no Pong tracking yet — audit before adding it.
 *
 * Extracted from `game-manager.ts` so that `step.ts` and `game-manager.ts`
 * share the same literal source without importing each other.
 */
export type PongEndReason = 'points' | 'time' | 'forfeit' | 'sudden_death' | 'golden_goal' | 'draw';

/**
 * Full server-side state for a single Pong duel.
 *
 * The fields are grouped by mutation profile:
 *   1. Identity (`readonly`)              — set at `createGame`, never change.
 *   2. Physics state (hot path)           — mutated every tick by `stepPhysics`.
 *   3. Networking bookkeeping             — mutated per input / per snapshot.
 *   4. Lifecycle                          — disconnect / reconnect / end.
 *
 * The PRNG instance is bound to `seed` once at game creation; both server and
 * client advance the same `mulberry32(seed)` stream, so serve direction stays
 * byte-identical without exchanging the result on the wire.
 */
export interface PongGameState {
  // --- Identity ---
  readonly duelId: bigint;
  readonly seed: number;
  readonly p1Address: `0x${string}`;
  readonly p2Address: `0x${string}`;
  readonly startedAtNs: bigint;
  readonly isBot: boolean;

  // --- Status ---
  status: 'active' | 'ended';

  // --- Bot slot ---
  /**
   * Which player slot the bot occupies in bot duels (isBot=true). Null for
   * human-vs-human games. Set once at createGame, never changed.
   */
  botSlot: 1 | 2 | null;

  // --- Physics (hot path; mutated each tick) ---
  ball: BallState;
  p1Y: number;
  p2Y: number;
  /** Persistent target Y for paddle interpolation — always the destination, even when input queue is empty. */
  p1TargetY: number;
  p2TargetY: number;
  score: { p1: number; p2: number };
  serving: boolean;
  timeRemainingMs: number;
  /** Milliseconds elapsed in sudden death (overtime) since the clock hit zero with a tied score. */
  suddenDeathMs: number;

  // --- Networking bookkeeping ---
  /** Pending paddle inputs from each player, ordered by arrival. Drained on each step. */
  inputQueues: { p1: PongInput[]; p2: PongInput[] };
  /** Last accepted `sequenceNumber` per player — anti-cheat reference + snapshot ack field. */
  lastProcessedSeq: { p1: number; p2: number };
  /** Append-only input log used to compute `replayHash` on resolution. */
  replayLog: PongReplayEntry[];
  /** Monotonic physics tick counter — `tick % 2 === 0` gates snapshot broadcast. */
  tick: number;

  // --- Lifecycle ---
  /** `process.hrtime.bigint()` capture at the moment a player's socket dropped; `null` while both online. */
  disconnectedSince: bigint | null;
  /** Which player slot is currently disconnected (paddle frozen). Null when both online. */
  disconnectedSlot: 1 | 2 | null;
  /** The reason passed to `endGame()`. Set once when the game ends; null until then. */
  lastEndReason: PongEndReason | null;
}

/**
 * Runtime envelope pairing the pure game state with the live WS sockets
 * for each participant. The manager holds these; the loop only reads
 * `state` and `state.inputQueues`, never the sockets directly.
 *
 * Sockets are nullable for bot games (`isBot=true`) — the bot occupies the
 * p2 slot and `p2Ws` stays `null` for the lifetime of the game.
 */
export interface PongGame {
  state: PongGameState;
  p1Ws: AuthenticatedWebSocket | null;
  p2Ws: AuthenticatedWebSocket | null;
}
