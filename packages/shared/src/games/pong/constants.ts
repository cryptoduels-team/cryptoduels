/**
 * Pong constants — networking, timing, and resource caps.
 *
 * Game-world constants (FIELD_*, PADDLE_*, BALL_*, POINTS_TO_WIN, etc.) live
 * in `physics.ts` because they are inputs to the simulation. The values here
 * are protocol and runtime knobs the simulator does not need to be aware of.
 *
 * All `export const` — no `export default`, no barrel re-export from index.
 */

/**
 * Fixed simulation step in nanoseconds (60 Hz tick).
 *
 * Bigint because the server loop uses `process.hrtime.bigint()` for drift
 * correction; comparing the accumulator against this constant must stay in
 * the bigint domain to avoid precision loss at long sessions.
 */
export const FIXED_DT_NS = 16_666_667n;

/**
 * Server broadcasts a snapshot every Nth simulation tick.
 *
 * 60 Hz simulation / 2 = 30 Hz snapshot rate — the floor of "fast enough
 * for ball-and-paddle" (Gambetta), sized to ~94 KB/s outbound at 20
 * concurrent duels.
 */
export const SNAPSHOT_EVERY_N_TICKS = 2;

/**
 * Pong-specific outbound buffer threshold (bytes) — overrides the chess
 * default of 64 KB.
 *
 * At 30 Hz × ~280 B/snapshot ≈ 8.4 KB/s outbound, 8 KB ≈ 1 s of buffer.
 * Backpressure surfaces in ~1 snapshot lifetime, inside the 5 s grace
 * window. With 64 KB the desync would be invisible for ~7.6 s.
 */
export const PONG_BACKPRESSURE_THRESHOLD = 8 * 1024;

/**
 * Hard cap on simultaneous Pong games on a single worker process.
 *
 * Locked at the proposal floor (§3.7) and confirmed in design Open Question 7.
 * Raising requires a load-test gate: tick drift < 50 ms, JSON serialisation
 * CPU < 4 ms/s/duel headroom, Railway egress projected < 50 % of plan cap.
 */
export const PONG_MAX_CONCURRENT_GAMES = 20;

/**
 * Sequence-number gap tolerance for `pong:paddle_input`.
 *
 * Server accepts forward gaps ≤ 5 silently; gap > 5 is accepted but logged
 * as `pong:antichear:large_gap`. Matches Source engine behavior; covers
 * realistic packet reorder on mobile networks.
 */
export const SEQUENCE_GAP_TOLERANCE = 5;

/** Token-bucket capacity for `pong:paddle_input` (burst headroom for reconnect catch-up). */
export const RATE_LIMITER_CAPACITY = 40;

/** Token-bucket refill rate (tokens per second) for `pong:paddle_input` — sustains 30 Hz steady state. */
export const RATE_LIMITER_REFILL = 30;

/**
 * Grace period (milliseconds) between `pong:opponent_disconnected` and
 * auto-forfeit. Surfaces in the disconnect banner as a visible countdown
 * so the present player can decide whether to wait or back out.
 */
export const GRACE_PERIOD_MS = 5_000;
