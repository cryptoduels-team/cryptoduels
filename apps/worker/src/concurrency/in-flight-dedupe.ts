/**
 * Tracks in-flight operation keys. A second enqueue with the same key
 * is silently dropped while the first is still running.
 *
 * Key design: `${operation}:${entityId}`, e.g. `resolve:${duelId}`.
 * Cleanup: key is removed in `finally` regardless of outcome.
 *
 * @see concurrency-patterns SKILL.md §17b
 */
export class InFlightDedupe {
  private readonly keys = new Set<string>();

  /**
   * Enqueue a handler if no operation with this key is in-flight.
   * @returns true if accepted, false if duplicate was dropped
   */
  enqueue(key: string, handler: () => Promise<void>): boolean {
    if (this.keys.has(key)) return false;
    this.keys.add(key);
    handler()
      .finally(() => {
        this.keys.delete(key);
      })
      .catch(() => {});
    return true;
  }

  get size(): number {
    return this.keys.size;
  }
}
