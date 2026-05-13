/**
 * Nonce manager tests — generation, consumption, expiry, lifecycle.
 *
 * Covers F3-G1 GATE-A growth: focal on start()/stop() lifecycle and
 * cleanExpired() interval semantics (previously uncovered).
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NonceManager } from './nonce.js';

vi.mock('../logger.js', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    fatal: vi.fn(),
  },
}));

const NONCE_TTL_MS = 5 * 60 * 1000; // keep in sync with nonce.ts
const CLEANUP_INTERVAL_MS = 60 * 1000; // keep in sync with nonce.ts

describe('NonceManager', () => {
  let manager: NonceManager;

  beforeEach(() => {
    manager = new NonceManager();
  });

  afterEach(() => {
    manager.stop();
  });

  describe('generate', () => {
    it('generates a 32-character hex nonce', () => {
      const nonce = manager.generate();
      expect(nonce).toMatch(/^[0-9a-f]{32}$/);
    });

    it('generates unique nonces', () => {
      const nonces = new Set<string>();
      for (let i = 0; i < 100; i++) {
        nonces.add(manager.generate());
      }
      expect(nonces.size).toBe(100);
    });

    it('increments store size', () => {
      manager.generate();
      manager.generate();
      expect(manager.size).toBe(2);
    });
  });

  describe('consume', () => {
    it('returns true and deletes a valid nonce', () => {
      const nonce = manager.generate();
      expect(manager.consume(nonce)).toBe(true);
      expect(manager.has(nonce)).toBe(false);
    });

    it('returns false for unknown nonce', () => {
      expect(manager.consume('nonexistent')).toBe(false);
    });

    it('returns false for already-consumed nonce (single-use)', () => {
      const nonce = manager.generate();
      manager.consume(nonce);
      expect(manager.consume(nonce)).toBe(false);
    });

    it('returns false for expired nonce', () => {
      vi.useFakeTimers();
      const nonce = manager.generate();

      // Advance past TTL (5 minutes + 1ms)
      vi.advanceTimersByTime(5 * 60 * 1000 + 1);

      expect(manager.consume(nonce)).toBe(false);
      vi.useRealTimers();
    });
  });

  describe('has', () => {
    it('returns true for valid nonce', () => {
      const nonce = manager.generate();
      expect(manager.has(nonce)).toBe(true);
    });

    it('returns false after consumption', () => {
      const nonce = manager.generate();
      manager.consume(nonce);
      expect(manager.has(nonce)).toBe(false);
    });
  });

  describe('stop', () => {
    it('clears all nonces', () => {
      manager.generate();
      manager.generate();
      manager.stop();
      expect(manager.size).toBe(0);
    });
  });

  // ── Lifecycle: start/stop with active cleanup timer ───────────────────

  describe('lifecycle', () => {
    it('start() installs the cleanup interval timer', () => {
      const setIntervalSpy = vi.spyOn(globalThis, 'setInterval');
      manager.start();
      expect(setIntervalSpy).toHaveBeenCalledWith(expect.any(Function), CLEANUP_INTERVAL_MS);
    });

    it('stop() after start() clears both the timer and the in-memory store', () => {
      vi.useFakeTimers();
      manager.start();
      const nonce = manager.generate();
      expect(manager.has(nonce)).toBe(true);

      const clearIntervalSpy = vi.spyOn(globalThis, 'clearInterval');
      manager.stop();

      expect(clearIntervalSpy).toHaveBeenCalled();
      expect(manager.size).toBe(0);
      expect(manager.has(nonce)).toBe(false);
      vi.useRealTimers();
    });
  });

  // ── cleanExpired: periodic GC removes expired nonces ──────────────────

  describe('cleanExpired (periodic GC)', () => {
    it('removes nonces past TTL when the cleanup interval fires', () => {
      vi.useFakeTimers();
      manager.start();
      const expiredNonce = manager.generate();

      // Advance system clock past TTL — expiredNonce is now stale
      vi.setSystemTime(Date.now() + NONCE_TTL_MS + 1000);

      // A nonce created AFTER the clock jump should survive cleanup
      const freshNonce = manager.generate();

      // Fire one cleanup interval tick — cleanExpired runs
      vi.advanceTimersByTime(CLEANUP_INTERVAL_MS);

      expect(manager.has(expiredNonce)).toBe(false);
      expect(manager.has(freshNonce)).toBe(true);
      vi.useRealTimers();
    });

    it('emits logger.debug only when at least one nonce was cleaned', async () => {
      vi.useFakeTimers();
      const { logger } = await import('../logger.js');
      const debugSpy = vi.mocked(logger.debug);
      debugSpy.mockClear();

      manager.start();
      manager.generate();

      // First tick: nothing expired → no debug log
      vi.advanceTimersByTime(CLEANUP_INTERVAL_MS);
      expect(debugSpy).not.toHaveBeenCalledWith('nonce:cleanup', expect.anything());

      // Advance past TTL then tick again
      vi.setSystemTime(Date.now() + NONCE_TTL_MS + 1000);
      vi.advanceTimersByTime(CLEANUP_INTERVAL_MS);

      expect(debugSpy).toHaveBeenCalledWith(
        'nonce:cleanup',
        expect.objectContaining({ cleaned: 1, remaining: 0 }),
      );
      vi.useRealTimers();
    });
  });
});
