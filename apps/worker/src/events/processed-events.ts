/**
 * Event de-duplication, extracted so the rule has one home and one test.
 *
 * The key includes the `removed` flag on purpose. A reorg re-delivers the *same*
 * `txHash:logIndex` with `removed: true`, and that delivery exists precisely to
 * undo what the first one did. Keying on the hash alone — which is what the
 * processor used to do — meant the removal was dropped as a duplicate and the
 * handlers never ran backwards.
 *
 * The set stays bounded: it is a rolling window, not a ledger. A worker that
 * misses a log long after the fact is a replay problem, and the chain is the
 * authority on what actually happened.
 */
export const MAX_PROCESSED_EVENTS = 10_000;

export class ProcessedEvents {
  private readonly seen = new Set<string>();

  constructor(private readonly max = MAX_PROCESSED_EVENTS) {}

  /**
   * Marks the event as claimed. Returns false when it was already seen, which is
   * the signal to skip.
   */
  claim(transactionHash: string, logIndex: number, removed: boolean): boolean {
    const key = this.key(transactionHash, logIndex, removed);
    if (this.seen.has(key)) return false;
    this.seen.add(key);

    if (this.seen.size > this.max) {
      // Drop the oldest half rather than one at a time: evicting per event turns
      // every event after the cap into a full scan.
      const entries = Array.from(this.seen);
      for (const stale of entries.slice(0, entries.length - this.max / 2)) {
        this.seen.delete(stale);
      }
    }
    return true;
  }

  /**
   * Gives the event back so a retry can run. Used when handling threw: each
   * downstream mutation is idempotent by duelId, so replaying is safe and is the
   * only way a transient RPC failure gets a second chance.
   */
  release(transactionHash: string, logIndex: number, removed: boolean): void {
    this.seen.delete(this.key(transactionHash, logIndex, removed));
  }

  /** Whether this exact delivery was already claimed. */
  has(transactionHash: string, logIndex: number, removed: boolean): boolean {
    return this.seen.has(this.key(transactionHash, logIndex, removed));
  }

  get size(): number {
    return this.seen.size;
  }

  private key(transactionHash: string, logIndex: number, removed: boolean): string {
    // `:r` and `:a` never collide with a hex log index.
    return `${transactionHash}:${logIndex}:${removed ? 'r' : 'a'}`;
  }
}
