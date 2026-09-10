/**
 * Dry-run replay for event listener.
 *
 * When DRY_RUN_REPLAY=true, events are logged without writing to Redis
 * or calling the onLogs processor.
 */

import type { Log } from 'viem';
import { logger } from '../logger.js';

/** Dry-run replay controller — tracks counters and logs events. */
export class DryRunReplay {
  private _enabled = false;
  totalCount = 0;
  processedCount = 0;

  constructor(private readonly dedup: { check(key: string): boolean }) {}

  /** Enable or disable dry-run mode. */
  set enabled(val: boolean) {
    this._enabled = val;
  }
  get enabled(): boolean {
    return this._enabled;
  }

  /** Process a batch of logs in dry-run mode. Returns true if dry-run was active. */
  process(logs: Log[]): boolean {
    if (!this._enabled) return false;
    this.totalCount += logs.length;
    for (const log of logs) {
      if (!this.dedup.check(`${log.transactionHash}:${log.logIndex}`)) continue;
      this.processedCount++;
      logger.info('events:dry-run-replay', {
        action: 'dry-run-replay',
        eventName: log.address?.toString(),
        txHash: log.transactionHash ?? 'unknown',
        logIndex: log.logIndex?.toString() ?? 'unknown',
        blockNumber: log.blockNumber?.toString() ?? 'unknown',
        removed: log.removed,
        wouldProcess: true,
      });
    }
    return true;
  }

  /** Emit summary and reset counters. */
  summary(): void {
    logger.info('events:replay-summary', {
      action: 'replay-summary',
      totalEvents: this.totalCount,
      processedEvents: this.processedCount,
      dryRun: true,
    });
    this.totalCount = 0;
    this.processedCount = 0;
  }
}
