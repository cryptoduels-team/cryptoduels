/**
 * Event deduplication using txHash:logIndex as unique key.
 * Prevents double-processing when WS and HTTP overlap or on replay.
 *
 * @see on-chain-event-listener SKILL.md §Event Deduplication
 */
export class EventDedup {
  private readonly keys: string[] = [];
  private readonly maxSize: number;

  constructor(maxSize: number) {
    this.maxSize = maxSize;
  }

  /**
   * Check if event was already processed.
   * @returns true if new (should process), false if duplicate
   */
  check(key: string): boolean {
    if (this.keys.includes(key)) return false;
    if (this.keys.length >= this.maxSize) this.keys.shift();
    this.keys.push(key);
    return true;
  }

  get size(): number {
    return this.keys.length;
  }
}
