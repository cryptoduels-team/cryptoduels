import { describe, expect, expectTypeOf, it } from 'vitest';
import { z } from 'zod';
import {
  type Address,
  AddressSchema,
  type Amount,
  AmountSchema,
  type DuelId,
  DuelIdSchema,
  isAddress,
  isDuelId,
  parseAddress,
  parseAmount,
  parseDuelId,
} from './brands.js';

describe('Brand schemas', () => {
  describe('DuelIdSchema', () => {
    it('parses valid bytes32', () => {
      const raw = '0x' + 'ab'.repeat(32);
      const result = DuelIdSchema.safeParse(raw);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data).toBe(raw);
      }
    });

    it('rejects short string', () => {
      const result = DuelIdSchema.safeParse('0xabc');
      expect(result.success).toBe(false);
    });

    it('rejects non-hex', () => {
      const result = DuelIdSchema.safeParse('0x' + 'zz'.repeat(32));
      expect(result.success).toBe(false);
    });

    it('rejects empty string', () => {
      const result = DuelIdSchema.safeParse('');
      expect(result.success).toBe(false);
    });
  });

  describe('AddressSchema', () => {
    it('parses valid 40-hex address', () => {
      const raw = '0x' + 'ab'.repeat(20);
      const result = AddressSchema.safeParse(raw);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data).toBe(raw);
      }
    });

    it('rejects bytes32 (too long)', () => {
      const result = AddressSchema.safeParse('0x' + 'ab'.repeat(32));
      expect(result.success).toBe(false);
    });

    it('rejects short address', () => {
      const result = AddressSchema.safeParse('0xabc');
      expect(result.success).toBe(false);
    });
  });

  describe('AmountSchema', () => {
    it('parses positive bigint', () => {
      const result = AmountSchema.safeParse(1000n);
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data).toBe(1000n);
      }
    });

    it('rejects zero (not positive)', () => {
      const result = AmountSchema.safeParse(0n);
      expect(result.success).toBe(false);
    });

    it('rejects negative bigint', () => {
      const result = AmountSchema.safeParse(-1n);
      expect(result.success).toBe(false);
    });
  });

  describe('Smart constructors', () => {
    it('parseDuelId returns branded DuelId', () => {
      const raw = '0x' + 'ab'.repeat(32);
      const id = parseDuelId(raw);
      expect(id).toBe(raw);
      expectTypeOf(id).toEqualTypeOf<DuelId>();
    });

    it('parseDuelId throws on invalid', () => {
      expect(() => parseDuelId('bad')).toThrow();
    });

    it('parseAddress returns branded Address', () => {
      const raw = '0x' + 'ab'.repeat(20);
      const addr = parseAddress(raw);
      expect(addr).toBe(raw);
      expectTypeOf(addr).toEqualTypeOf<Address>();
    });

    it('parseAmount returns branded Amount', () => {
      const amt = parseAmount(500n);
      expect(amt).toBe(500n);
      expectTypeOf(amt).toEqualTypeOf<Amount>();
    });
  });

  describe('Type guards', () => {
    it('isDuelId validates bytes32', () => {
      const raw = '0x' + 'ab'.repeat(32);
      expect(isDuelId(raw)).toBe(true);
      expect(isDuelId('short')).toBe(false);
      expect(isDuelId(123)).toBe(false);
    });

    it('isAddress validates 40-hex', () => {
      const raw = '0x' + 'ab'.repeat(20);
      expect(isAddress(raw)).toBe(true);
      expect(isAddress('short')).toBe(false);
    });
  });

  describe('Type-level checks', () => {
    it('DuelId and Address are not assignable to each other', () => {
      // Compile-time: assigning one branded type where another is expected
      // is a TS error — if it compiles here, the brands work.
      expectTypeOf<DuelId>().not.toEqualTypeOf<Address>();
      expectTypeOf<Address>().not.toEqualTypeOf<DuelId>();
    });

    it('Amount is bigint-based brand', () => {
      // Zod 4 .brand() infers `bigint & { __brand: "Amount" }` type-level only.
      const amt = parseAmount(42n);
      expectTypeOf(amt).toEqualTypeOf<Amount>();
    });
  });
});
