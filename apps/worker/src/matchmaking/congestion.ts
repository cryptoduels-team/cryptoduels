/**
 * SLO-based congestion alert system.
 *
 * Emits alerts when a queue's wait time crosses 80 % of the tier's
 * timeout SLO.  Deduplicates within a 30 s window per queue key so
 * alerts don't spam the WS layer.
 *
 * Uses QUEUE_TIMEOUT_S from queue-timeout.ts for tier lookup.
 */

import { getQueueTimeout, QUEUE_TIMEOUT_S } from './queue-timeout.js';
import { logger } from '../logger.js';

const ALERT_DEDUP_WINDOW_MS = 30_000;

// Queue key → last alert timestamp
const lastAlert = new Map<string, number>();

export function checkCongestion(
  queueKey: string,
  maxWaitMs: number,
  tierUsdc: number,
): boolean {
  const timeoutS = QUEUE_TIMEOUT_S[tierUsdc] ?? getQueueTimeout(tierUsdc);
  const thresholdMs = timeoutS * 1000 * 0.8;
  if (maxWaitMs > thresholdMs) {
    const now = Date.now();
    const last = lastAlert.get(queueKey);
    if (last === undefined || now - last >= ALERT_DEDUP_WINDOW_MS) {
      lastAlert.set(queueKey, now);
      logger.warn('mm:congestion_alert', {
        queueKey,
        maxWaitMs,
        thresholdMs,
        tierUsdc,
      });
      return true;
    }
  }
  return false;
}