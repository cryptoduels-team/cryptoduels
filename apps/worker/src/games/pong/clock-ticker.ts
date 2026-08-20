/**
 * PongClockTicker — manual-tick wrapper over PongGameManager for BDD scenarios.
 *
 * Replicates the accumulator pattern from PongLoop but exposes a deterministic
 * tick() call instead of being driven by setInterval + process.hrtime.bigint().
 *
 * Use in BDD step definitions when you need to advance the simulation by
 * discrete ticks and assert on intermediate state (accumulator, tick count,
 * snapshot cadence).
 */

import { FIXED_DT_NS } from '@cryptoduels/shared/src/games/pong/constants.js';
import type { PongGameManager } from './game-manager.js';

/** Default tick interval: 16 ms ≈ 60 Hz */
const DEFAULT_TICK_INTERVAL_MS = 16;

export class PongClockTicker {
  private tickCount = 0;
  private snapshotCount = 0;
  private accumulatorNs = 0n;
  /** Snapshots captured by broadcastSnapshots since last reset. */
  private readonly capturedSnapshots: unknown[] = [];

  constructor(
    private readonly manager: PongGameManager,
    private readonly tickIntervalMs: number = DEFAULT_TICK_INTERVAL_MS,
  ) {}

  /** Advance one tick: add interval to accumulator, drain physics steps, broadcast. */
  tick(): void {
    const dtNs = BigInt(this.tickIntervalMs) * 1_000_000n;
    this.accumulatorNs += dtNs;

    // Clamp to 250 ms (matching MAX_FRAME_NS in PongLoop)
    const MAX_FRAME_NS = 250_000_000n;
    if (this.accumulatorNs > MAX_FRAME_NS) {
      this.accumulatorNs = MAX_FRAME_NS;
    }

    while (this.accumulatorNs >= FIXED_DT_NS) {
      this.manager.stepAllGames(FIXED_DT_NS);
      this.accumulatorNs -= FIXED_DT_NS;
      this.tickCount++;
    }

    this.manager.broadcastSnapshots();
    this.snapshotCount++;
  }

  /** Advance N ticks in sequence. */
  advanceTicks(n: number): void {
    for (let i = 0; i < n; i++) {
      this.tick();
    }
  }

  // ── Accessors ────────────────────────────────────────────────────────

  get totalTicks(): number {
    return this.tickCount;
  }

  get totalSnapshots(): number {
    return this.snapshotCount;
  }

  get accumulatorResidue(): bigint {
    return this.accumulatorNs;
  }

  /** Reset all counters and accumulator state. */
  reset(): void {
    this.tickCount = 0;
    this.snapshotCount = 0;
    this.accumulatorNs = 0n;
    this.capturedSnapshots.length = 0;
  }
}
