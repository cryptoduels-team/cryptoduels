export type RefreshFn = (address: string) => Promise<void>;

/**
 * Debounces balance refresh calls per player address.
 * If a second call arrives before delayMs elapses, the first timer is cancelled
 * and a new one starts — only the last call in the burst triggers the RPC.
 *
 * @see concurrency-patterns SKILL.md §17c
 */
export class BalanceDebouncer {
  private readonly timers = new Map<string, NodeJS.Timeout>();
  private readonly refresh: RefreshFn;
  private readonly delayMs: number;

  constructor(refresh: RefreshFn, delayMs = 300) {
    this.refresh = refresh;
    this.delayMs = delayMs;
  }

  schedule(address: string): void {
    const existing = this.timers.get(address);
    if (existing) clearTimeout(existing);
    this.timers.set(
      address,
      setTimeout(async () => {
        this.timers.delete(address);
        try {
          await this.refresh(address);
        } catch {
          // Refresh failure is non-fatal — next schedule() will retry
        }
      }, this.delayMs),
    );
  }

  cancel(address: string): void {
    const timer = this.timers.get(address);
    if (timer) {
      clearTimeout(timer);
      this.timers.delete(address);
    }
  }

  cancelAll(): void {
    for (const timer of this.timers.values()) clearTimeout(timer);
    this.timers.clear();
  }
}
