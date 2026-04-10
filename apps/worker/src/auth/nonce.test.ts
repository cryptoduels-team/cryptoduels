/**
 * Nonce manager tests — generation, consumption, expiry.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NonceManager } from './nonce.js';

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
});
