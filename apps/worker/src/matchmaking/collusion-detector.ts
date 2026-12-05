/**
 * P-BW collusion detector — pure, in-memory, bounded.
 *
 * What this IS: a rolling window of repeated address-pair pairings, the
 * laundering of the two `Sin mitigación` rows of SECURITY.md §Colusión that
 * gate leaderboard-with-prize and campaigns (PHASES Fase 3). The PokerStars
 * statute behind it (P-BW, R21.1 snapshot) runs "hasta el 95% de los casos
 * que incumplen los Términos se detectan primero por software interno" —
 * detection is software; deciding what to DO about it is human (reviewer
 * cross-check, P-BX). This module is the software half.
 *
 * What this is NOT (equally deliberate):
 * - NO I/O: no Redis, no chain, no network. The pairing hot path calls the
 *   best-effort wrapper; if this module throws, pairing continues
 *   (`recordPairingBestEffort` catches and logs — same miss-available
 *   posture as `expireStaleBestEffort` in match-telemetry.ts).
 * - NO punishment output: `detect()` returns evidence rows; a human reads
 *   them (the report step, P-BX). Auto-ban on a heuristic would be exactly
 *   the false-positive machine the SECURITY.md consequence rule refuses.
 * - NO ORDERING EFFECT: nothing here feeds back into `atomic-pair.lua`
 *   selection. It is calibration-free telemetry.
 *
 * Memory bounds: `MEMORY_PAIR_CAP` observations total (LRU evict oldest),
 * `PAIR_TTL_MS` rolling window. On the director's scale target (miles of
 * concurrents, tens of thousands of players daily), the worst case is a
 * bounded Map of pair→deque — single-digit MB — and the eviction is
 * deterministic (FIFO by insertion), so p99 degradation is bounded and
 * testable, which is what CAPACITY.md demands for every in-worker store.
 */

/** Rolling window before an observation ages out. 7 days — the report cadence. */
export const PAIR_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Max observations kept in memory. Eviction is FIFO by insertion (oldest
 * observation leaves first): under the leader-fabricating abuse this gate
 * watches, the SAME pair repeats, so eviction of unique old pairs never
 * touches the signal. Bounded at 10k — measured against CAPACITY: 10k ×
 * ~120 B ≈ 1.2 MB steady-state.
 */
export const MEMORY_PAIR_CAP = 10_000;

/** A detected repeated pair, with the fields a human reviewer needs. */
export interface RepeatObservation {
  readonly p1: `0x${string}`;
  readonly p2: `0x${string}`;
  readonly count: number;
  /** Most recent pairing timestamp of this pair (reviewer recency marker). */
  readonly lastSeenAt: number;
}

export interface CollusionReport {
  /** Pairs with ≥ 2 observations inside the window, count desc. */
  readonly topPairs: readonly RepeatObservation[];
  /** Total observations currently in the window (bounded ≤ MEMORY_PAIR_CAP). */
  readonly totalObservations: number;
}

export interface PairObservation {
  readonly p1: `0x${string}`;
  readonly p2: `0x${string}`;
  readonly recordedAt: number;
}

/** What the detector needs to satisfy: record + detect. Minimal on purpose. */
export interface CollusionDetector {
  record(p1: `0x${string}`, p2: `0x${string}`, at: number): void;
  detect(now?: number): CollusionReport;
}

const PAIR_MIN_REPEATS = 2;

/**
 * Canonical pair identity: lowercase addresses sorted so {A,B} === {B,A}.
 * The reversed case is the same human-team fingerprint — two wallets of one
 * owner alternating queue order is exactly the pattern.
 */
function keyOf(p1: string, p2: string): readonly [string, string] {
  const a = p1.toLowerCase();
  const b = p2.toLowerCase();
  return a <= b ? [a, b] : [b, a];
}

class BoundedPairStore implements CollusionDetector {
  /** pair key → timestamps in insertion order (deque semantics via array). */
  private readonly pairs = new Map<string, number[]>();
  /** FIFO eviction order of pair keys, one entry per stored observation. */
  private readonly order: string[] = [];
  private total = 0;

  record(p1: `0x${string}`, p2: `0x${string}`, at: number): void {
    const key = keyOf(p1, p2);
    const joined = key.join('|');
    let stamps = this.pairs.get(joined);
    if (stamps === undefined) {
      stamps = [];
      this.pairs.set(joined, stamps);
    }
    stamps.push(at);
    this.order.push(joined);
    this.total++;

    while (this.total > MEMORY_PAIR_CAP) {
      const evictKey = this.order.shift();
      if (evictKey === undefined) break;
      const stamps = this.pairs.get(evictKey);
      if (stamps !== undefined) {
        stamps.shift();
        if (stamps.length === 0) this.pairs.delete(evictKey);
      }
      this.total--;
    }
  }

  detect(now: number = Date.now()): CollusionReport {
    const top: RepeatObservation[] = [];
    for (const [joined, stamps] of this.pairs) {
      const fresh = stamps.filter((t) => now - t <= PAIR_TTL_MS && now - t >= 0);
      if (fresh.length < PAIR_MIN_REPEATS) continue;
      const [p1, p2] = joined.split('|');
      top.push({
        p1: p1.toLowerCase() as `0x${string}`,
        p2: p2.toLowerCase() as `0x${string}`,
        count: fresh.length,
        lastSeenAt: Math.max(...fresh),
      });
    }
    top.sort((a, b) => b.count - a.count || b.lastSeenAt - a.lastSeenAt);
    // Recount window-fresh observations so the bounded total reflects reality
    // (stale ones still occupy memory until their key evicts, but do not
    // report as active signal).
    let fresh = 0;
    for (const stamps of this.pairs.values()) {
      for (const t of stamps) if (now - t <= PAIR_TTL_MS && now - t >= 0) fresh++;
    }
    return { topPairs: top, totalObservations: fresh };
  }
}

export function createDetector(
  clock: () => number = Date.now,
): CollusionDetector & { store: BoundedPairStore } {
  const store = new BoundedPairStore();
  return {
    record: (p1, p2, at) => store.record(p1, p2, at),
    detect: (now) => store.detect(now ?? clock()),
    store,
  };
}

/**
 * Fail-open wrapper for the pairing hot path: a detector error must degrade
 * to a warn line, never block pairing. Mirrors `expireStaleBestEffort`
 * (match-telemetry.ts) — the match attempt is the promise, detection is the
 * side channel.
 */
export function recordPairingBestEffort(
  detector: CollusionDetector,
  p1: `0x${string}`,
  p2: `0x${string}`,
  at: number,
  logger: { warn(msg: string, fields: Record<string, unknown>): void },
): void {
  try {
    detector.record(p1, p2, at);
  } catch (err) {
    // Stryker disable next-line CallExpression: logging-only — the wrapper's
    // contract IS to swallow; a mutant that rethrows is the exact regression
    // the C.8 test pins.
    logger.warn('collusion:record_failed', {
      error: err instanceof Error ? err.message : String(err),
    });
  }
}
