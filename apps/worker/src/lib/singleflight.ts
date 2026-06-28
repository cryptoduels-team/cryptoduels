/**
 * Singleflight — deduplicates concurrent calls with the same key.
 *
 * Prevents cache stampede: when 100 clients request the same player balance
 * simultaneously, only 1 RPC call is made. All callers receive the same result.
 *
 * Pattern from Go's sync/singleflight, adapted for TypeScript async/await.
 */

type PendingEntry<T> = {
  promise: Promise<T>
  refCount: number
}

export class Singleflight {
  private readonly pending = new Map<string, PendingEntry<unknown>>()

  /**
   * Execute a function, deduplicating concurrent calls with the same key.
   * If a call with the same key is already in flight, the new caller joins
   * the existing call instead of executing fn again.
   */
  exec<T>(key: string, fn: () => Promise<T>): Promise<T> {
    const existing = this.pending.get(key)

    if (existing) {
      existing.refCount++
      return existing.promise as Promise<T>
    }

    // Store promise synchronously BEFORE awaiting — critical for dedup
    const entry: PendingEntry<T> = {
      promise: undefined as unknown as Promise<T>,
      refCount: 1,
    }

    const promise = fn()
      .finally(() => {
        entry.refCount--
        if (entry.refCount <= 0) {
          this.pending.delete(key)
        }
      })

    entry.promise = promise
    this.pending.set(key, entry)

    return promise
  }

  /** Number of in-flight deduplicated calls */
  get pendingCount(): number {
    return this.pending.size
  }
}
