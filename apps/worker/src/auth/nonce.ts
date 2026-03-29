/**
 * SIWE nonce generation and management.
 *
 * Nonces are single-use, time-limited (5 minutes), and stored in-memory.
 * Periodic cleanup removes expired nonces to prevent memory leaks.
 */

import crypto from 'node:crypto';
import { logger } from '../logger.js';

const NONCE_TTL_MS = 5 * 60 * 1000; // 5 minutes
const CLEANUP_INTERVAL_MS = 60 * 1000; // 1 minute

interface NonceEntry {
  readonly createdAt: number;
}

export class NonceManager {
  private readonly store = new Map<string, NonceEntry>();
  private cleanupTimer: ReturnType<typeof setInterval> | null = null;

  /** Start periodic cleanup of expired nonces */
  start(): void {
    this.cleanupTimer = setInterval(() => this.cleanExpired(), CLEANUP_INTERVAL_MS);
    // Prevent timer from keeping process alive during shutdown
    if (this.cleanupTimer.unref) {
      this.cleanupTimer.unref();
    }
  }

  /** Stop cleanup timer */
  stop(): void {
    if (this.cleanupTimer) {
      clearInterval(this.cleanupTimer);
      this.cleanupTimer = null;
    }
    this.store.clear();
  }

  /** Generate a new random nonce (32 hex characters) */
  generate(): string {
    const nonce = crypto.randomBytes(16).toString('hex');
    this.store.set(nonce, { createdAt: Date.now() });
    return nonce;
  }

  /**
   * Consume a nonce — returns true if valid, false if not found or expired.
   * Nonce is deleted after consumption (single-use).
   */
  consume(nonce: string): boolean {
    const entry = this.store.get(nonce);
    if (!entry) return false;

    // Always delete — consumed or expired
    this.store.delete(nonce);

    const age = Date.now() - entry.createdAt;
    if (age > NONCE_TTL_MS) return false;

    return true;
  }

  /** Check if a nonce exists and is not expired (without consuming it) */
  has(nonce: string): boolean {
    const entry = this.store.get(nonce);
    if (!entry) return false;
    return Date.now() - entry.createdAt <= NONCE_TTL_MS;
  }

  /** Remove expired nonces */
  private cleanExpired(): void {
    const now = Date.now();
    let cleaned = 0;
    for (const [nonce, entry] of this.store) {
      if (now - entry.createdAt > NONCE_TTL_MS) {
        this.store.delete(nonce);
        cleaned++;
      }
    }
    if (cleaned > 0) {
      logger.debug('nonce:cleanup', { cleaned, remaining: this.store.size });
    }
  }

  get size(): number {
    return this.store.size;
  }
}
