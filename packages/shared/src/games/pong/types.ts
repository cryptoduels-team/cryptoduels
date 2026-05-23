/**
 * Shared Pong types — `PongStateSnapshot` is the server → client broadcast
 * payload; `PongInput` and `PongReplayEntry` describe client → server intent
 * and the deterministic replay log used to compute `replayHash` on resolve.
 *
 * `duelId` is `string` (not template-literal `0x${string}`) because the wire
 * format must survive `JSON.stringify` round-trips and the on-chain BigInt
 * conversion happens at the resolver boundary, not here.
 *
 * Field shape matches design §6 exactly. Any change here requires
 * a corresponding Zod schema update in the worker and a protocol version
 * bump in `message.ts` envelopes.
 */

/** Authoritative per-tick state broadcast by the server at 30 Hz. */
export interface PongStateSnapshot {
  readonly duelId: string;
  readonly tick: number;
  /**
   * Server-side ack of the last paddle input it consumed for each player.
   * Client reconciler uses this to drop acked inputs from its buffer and
   * replay only the unacked tail on top of the snapshot.
   */
  readonly lastProcessedSequenceNumber: {
    readonly p1: number;
    readonly p2: number;
  };
  readonly ball: {
    readonly x: number;
    readonly y: number;
    readonly vx: number;
    readonly vy: number;
  };
  readonly p1Y: number;
  readonly p2Y: number;
  readonly score: {
    readonly p1: number;
    readonly p2: number;
  };
  readonly timeRemainingMs: number;
  /** True between point scored and ball re-served (renderer pauses ball animation). */
  readonly serving: boolean;
}

/**
 * Client → server paddle intent.
 *
 * `paddleY` is the **target** absolute Y in game units, NOT a delta. Server
 * interpolates current Y toward target at ≤ `MAX_PADDLE_SPEED * dt` per tick
 * (design §5.3). Target-Y is idempotent under packet loss and tolerates
 * reorder; delta-Y would accumulate desync.
 */
export interface PongInput {
  readonly playerSlot: 1 | 2;
  /** Monotonic uint32. Duplicates → drop; backward → drop; forward gap ≤ 5 → accept. */
  readonly sequenceNumber: number;
  readonly paddleY: number;
  /** `process.hrtime.bigint()` capture time on the worker; used for ordering ties. */
  readonly receivedAtNs: bigint;
}

/**
 * Single entry in the input-log replay used to compute `replayHash`.
 *
 * Input-log model (not state-sample): determinism comes from seed + ordered
 * inputs, so we record only what the server accepted. `paddleY` here is the
 * **clamped** value applied by the server, not the raw client target — this
 * makes the replay verifiable against the server's anti-cheat behavior.
 */
export interface PongReplayEntry {
  readonly tick: number;
  readonly playerSlot: 1 | 2;
  readonly sequenceNumber: number;
  /** Post-clamp Y (within `[PADDLE_HEIGHT/2, FIELD_HEIGHT - PADDLE_HEIGHT/2]`). */
  readonly paddleY: number;
}
