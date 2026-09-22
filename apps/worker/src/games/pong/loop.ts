/**
 * 60 Hz fixed-timestep accumulator loop for Pong.
 *
 * `setInterval` in Node.js drifts ±5 ms at 16 ms target; left unguarded that
 * accumulates to ~±18 s over a 60 s game and breaks server-side
 * determinism. The accumulator pattern below sources real elapsed time from
 * `process.hrtime.bigint()` (monotonic, nanosecond resolution), drains
 * fixed-size physics steps, and tolerates jittery wakes without aliasing.
 *
 * The wake rate is 125 Hz (`setInterval(8)`); each wake the loop may execute
 * 0..N physics steps depending on how much time actually elapsed. The
 * outer cadence is over-provisioned on purpose — at low load the inner loop
 * idles, at high load it catches up without re-arming the timer.
 *
 * Snapshot broadcast happens once per wake (after all due steps). Inside
 * `broadcastSnapshots()` each game decides whether it's on the broadcast
 * cadence (`tick % SNAPSHOT_EVERY_N_TICKS === 0`), so we never broadcast
 * the same tick twice.
 *
 * Spiral-of-death guard: a long pause (debugger, GC stall, system suspend)
 * could otherwise push `accumulator` above many seconds, then run a torrent
 * of steps and stall the event loop. The frame delta is clamped to 250 ms
 * — past that we accept some simulation lag rather than risk the worker
 * locking up.
 */

import { FIXED_DT_NS } from '@cryptoduels/shared/src/games/pong/constants.js';
import { logger } from '../../logger.js';
import type { PongGameManager } from './game-manager.js';

/** Wake the loop at 125 Hz (8 ms). Higher than the 60 Hz step rate to absorb timer jitter. */
const WAKE_INTERVAL_MS = 8;

/** Frame delta is capped here to prevent the spiral-of-death on long pauses. */
const MAX_FRAME_NS = 250_000_000n; // 250 ms

/**
 * Constructor-injectable clock so the drift test can run with `vi.useFakeTimers`
 * paired with a deterministic `hrtime` stub. In production this defaults to
 * `process.hrtime.bigint`.
 */
export type HrTimeFn = () => bigint;

export class PongLoop {
  private accumulatorNs = 0n;
  private lastWakeNs = 0n;
  private timer: ReturnType<typeof setInterval> | null = null;
  /** Cumulative physics-step counter. Test exposes for drift assertion. */
  private stepCount = 0;

  constructor(
    private readonly manager: PongGameManager,
    private readonly hrtime: HrTimeFn = process.hrtime.bigint,
  ) {}

  /** Bind the timer and seed `lastWakeNs`. Idempotent — repeated `start()` is a no-op. */
  start(): void {
    if (this.timer) return;
    this.lastWakeNs = this.hrtime();
    this.accumulatorNs = 0n;
    this.stepCount = 0;
    this.timer = setInterval(() => this.tick(), WAKE_INTERVAL_MS);
    this.timer.unref(); // Don't keep the process alive during graceful shutdown.
    logger.info('pong:loop_started', { wakeIntervalMs: WAKE_INTERVAL_MS });
  }

  stop(): void {
    if (!this.timer) return;
    clearInterval(this.timer);
    this.timer = null;
    logger.info('pong:loop_stopped', { totalSteps: this.stepCount });
  }

  /** Total physics steps executed since `start()`. Used by the drift assertion. */
  get totalSteps(): number {
    return this.stepCount;
  }

  /** Current accumulator residue (remaining elapsed time not yet stepped). */
  get accumulatorResidueNs(): bigint {
    return this.accumulatorNs;
  }

  private tick(): void {
    const now = this.hrtime();
    let frameNs = now - this.lastWakeNs;
    this.lastWakeNs = now;
    if (frameNs < 0n) frameNs = 0n;
    if (frameNs > MAX_FRAME_NS) {
      logger.warn('pong:loop_frame_clamped', {
        frameNs: frameNs.toString(),
        clampedToNs: MAX_FRAME_NS.toString(),
      });
      frameNs = MAX_FRAME_NS;
    }
    this.accumulatorNs += frameNs;

    while (this.accumulatorNs >= FIXED_DT_NS) {
      // Pass nowNs so the manager can compute bot inputs for bot games.
      this.manager.stepAllGames(FIXED_DT_NS, now);
      this.accumulatorNs -= FIXED_DT_NS;
      this.stepCount += 1;
    }

    // Broadcast once per wake — snapshot cadence is decided per game inside.
    this.manager.broadcastSnapshots();
  }
}
