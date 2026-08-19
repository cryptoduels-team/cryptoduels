import { describe, expect, it } from 'vitest';
import { TierConfig } from './tier-config.js';

describe('TierConfig', () => {
  describe('create', () => {
    it('creates a valid tier config', () => {
      const tier = TierConfig.create(10_000_000n, 500, true);
      expect(tier.amount).toBe(10_000_000n);
      expect(tier.feeBps).toBe(500);
      expect(tier.active).toBe(true);
    });

    it('rejects negative feeBps', () => {
      expect(() => TierConfig.create(10_000_000n, -1, true)).toThrow('feeBps must be 0-10000');
    });

    it('rejects feeBps > 10000', () => {
      expect(() => TierConfig.create(10_000_000n, 10001, true)).toThrow('feeBps must be 0-10000');
    });

    it('rejects zero amount', () => {
      expect(() => TierConfig.create(0n, 500, true)).toThrow('amount must be positive');
    });

    it('rejects negative amount', () => {
      expect(() => TierConfig.create(-1n, 500, true)).toThrow('amount must be positive');
    });

    it('accepts feeBps = 0 (free tier)', () => {
      const tier = TierConfig.create(10_000_000n, 0, true);
      expect(tier.feeBps).toBe(0);
    });

    it('accepts feeBps = 10000 (100% fee)', () => {
      const tier = TierConfig.create(10_000_000n, 10000, true);
      expect(tier.feeBps).toBe(10000);
    });

    it('accepts active = false (disabled tier)', () => {
      const tier = TierConfig.create(10_000_000n, 500, false);
      expect(tier.active).toBe(false);
    });
  });

  describe('calculateFee', () => {
    it('calculates 5% fee on 10 USDC entry', () => {
      const tier = TierConfig.create(10_000_000n, 500, true);
      expect(tier.calculateFee()).toBe(1_000_000n);
    });

    it('calculates 0% fee', () => {
      const tier = TierConfig.create(10_000_000n, 0, true);
      expect(tier.calculateFee()).toBe(0n);
    });

    it('multiplies before dividing (no precision loss)', () => {
      const tier = TierConfig.create(3n, 333, true);
      const expected = (3n * 2n * 333n) / 10000n;
      expect(tier.calculateFee()).toBe(expected);
    });

    it('fee = entry * 2 * bps / 10000 (multiply-before-divide)', () => {
      const tier = TierConfig.create(7_777_777n, 777, true);
      const expected = (7_777_777n * 2n * 777n) / 10000n;
      expect(tier.calculateFee()).toBe(expected);
    });
  });

  describe('equals', () => {
    it('returns true for identical configs', () => {
      const a = TierConfig.create(10_000_000n, 500, true);
      const b = TierConfig.create(10_000_000n, 500, true);
      expect(a.equals(b)).toBe(true);
    });

    it('returns false for different amount', () => {
      const a = TierConfig.create(10_000_000n, 500, true);
      const b = TierConfig.create(20_000_000n, 500, true);
      expect(a.equals(b)).toBe(false);
    });

    it('returns false for different feeBps', () => {
      const a = TierConfig.create(10_000_000n, 500, true);
      const b = TierConfig.create(10_000_000n, 600, true);
      expect(a.equals(b)).toBe(false);
    });

    it('returns false for different active', () => {
      const a = TierConfig.create(10_000_000n, 500, true);
      const b = TierConfig.create(10_000_000n, 500, false);
      expect(a.equals(b)).toBe(false);
    });
  });
});
