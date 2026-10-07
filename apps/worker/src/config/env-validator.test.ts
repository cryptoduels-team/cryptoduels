/**
 * Tests for field-validators.ts — field-level environment variable validators.
 *
 * Covers:
 * - required() — missing var triggers process.exit
 * - required() — strips whitespace and quotes
 * - optional() — returns fallback when undefined
 * - optional() — strips whitespace and quotes
 * - validatePrivateKey() — valid key passes
 * - validatePrivateKey() — invalid key triggers process.exit
 * - validateAddress() — valid address passes
 * - validateAddress() — invalid address triggers process.exit
 * - optionalInt() — returns default when missing
 * - optionalInt() — parses valid integer
 * - optionalPositiveInt() — returns default when missing
 * - optionalPositiveInt() — rejects zero and negative
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

// We need to mock logger and process.exit before the field-validators module
// is loaded (they call process.exit on invalid input).
vi.mock('../logger.js', () => ({
  logger: {
    error: vi.fn(),
    warn: vi.fn(),
    info: vi.fn(),
    debug: vi.fn(),
  },
}));

describe('field-validators', () => {
  // We import fresh module instances on each test so that env vars are re-read.
  let mod: typeof import('./field-validators.js');

  beforeEach(async () => {
    vi.clearAllMocks();
    vi.spyOn(process, 'exit').mockImplementation((() => {
      throw new Error('process.exit called');
    }) as never);
    mod = await import('./field-validators.js');
  });

  describe('required()', () => {
    it('returns value when present', () => {
      process.env.TEST_REQUIRED_VAR = 'hello';
      expect(mod.required('TEST_REQUIRED_VAR')).toBe('hello');
    });

    it('strips surrounding quotes', () => {
      process.env.TEST_REQUIRED_VAR = "'hello'";
      expect(mod.required('TEST_REQUIRED_VAR')).toBe('hello');
    });

    it('strips whitespace', () => {
      process.env.TEST_REQUIRED_VAR = '  hello  ';
      expect(mod.required('TEST_REQUIRED_VAR')).toBe('hello');
    });

    it('calls process.exit when missing', () => {
      delete process.env.TEST_MISSING_VAR;
      expect(() => mod.required('TEST_MISSING_VAR')).toThrow('process.exit called');
    });
  });

  describe('optional()', () => {
    it('returns value when present', () => {
      process.env.TEST_OPT_VAR = 'world';
      expect(mod.optional('TEST_OPT_VAR', 'fallback')).toBe('world');
    });

    it('returns fallback when undefined', () => {
      delete process.env.TEST_OPT_UNDEFINED;
      expect(mod.optional('TEST_OPT_UNDEFINED', 'fallback')).toBe('fallback');
    });

    it('strips quotes from present value', () => {
      process.env.TEST_OPT_VAR = '"world"';
      expect(mod.optional('TEST_OPT_VAR', 'fallback')).toBe('world');
    });
  });

  describe('validatePrivateKey()', () => {
    it('returns value for valid 0x + 64 hex', () => {
      const key = `0x${'a'.repeat(64)}`;
      const result = mod.validatePrivateKey('OPERATOR_PRIVATE_KEY', key);
      expect(result).toBe(key);
    });

    it('calls process.exit for invalid length', () => {
      expect(() => mod.validatePrivateKey('OPERATOR_PRIVATE_KEY', '0xdeadbeef')).toThrow(
        'process.exit called',
      );
    });

    it('calls process.exit without 0x prefix', () => {
      expect(() => mod.validatePrivateKey('OPERATOR_PRIVATE_KEY', 'a'.repeat(64))).toThrow(
        'process.exit called',
      );
    });
  });

  describe('validateAddress()', () => {
    it('returns value for valid 0x + 40 hex', () => {
      const addr = `0x${'b'.repeat(40)}`;
      const result = mod.validateAddress(addr, 'VAULT_ADDRESS');
      expect(result).toBe(addr);
    });

    it('calls process.exit for invalid length', () => {
      expect(() => mod.validateAddress('0xdeadbeef', 'VAULT_ADDRESS')).toThrow(
        'process.exit called',
      );
    });

    it('calls process.exit without 0x prefix', () => {
      expect(() => mod.validateAddress('b'.repeat(40), 'VAULT_ADDRESS')).toThrow(
        'process.exit called',
      );
    });
  });

  describe('optionalInt()', () => {
    it('returns default when var is missing', () => {
      delete process.env.TEST_OPT_INT_MISSING;
      expect(mod.optionalInt('TEST_OPT_INT_MISSING', 42)).toBe(42);
    });

    it('returns default when var is empty string', () => {
      process.env.TEST_OPT_INT_EMPTY = '';
      expect(mod.optionalInt('TEST_OPT_INT_EMPTY', 42)).toBe(42);
    });

    it('parses valid integer', () => {
      process.env.TEST_OPT_INT_VAL = '123';
      expect(mod.optionalInt('TEST_OPT_INT_VAL', 42)).toBe(123);
    });

    it('strips quotes before parsing', () => {
      process.env.TEST_OPT_INT_QUOTED = "'999'";
      expect(mod.optionalInt('TEST_OPT_INT_QUOTED', 42)).toBe(999);
    });
  });

  describe('optionalPositiveInt()', () => {
    it('returns default when var is missing', () => {
      delete process.env.TEST_OPT_POS_MISSING;
      expect(mod.optionalPositiveInt('TEST_OPT_POS_MISSING', 42)).toBe(42);
    });

    it('returns default when var is empty string', () => {
      process.env.TEST_OPT_POS_EMPTY = '';
      expect(mod.optionalPositiveInt('TEST_OPT_POS_EMPTY', 42)).toBe(42);
    });

    it('returns value when valid positive', () => {
      process.env.TEST_OPT_POS_VAL = '7';
      expect(mod.optionalPositiveInt('TEST_OPT_POS_VAL', 42)).toBe(7);
    });

    it('calls process.exit for zero', () => {
      process.env.TEST_OPT_POS_ZERO = '0';
      expect(() => mod.optionalPositiveInt('TEST_OPT_POS_ZERO', 42)).toThrow('process.exit called');
    });

    it('calls process.exit for negative', () => {
      process.env.TEST_OPT_POS_NEG = '-5';
      expect(() => mod.optionalPositiveInt('TEST_OPT_POS_NEG', 42)).toThrow('process.exit called');
    });
  });
});
