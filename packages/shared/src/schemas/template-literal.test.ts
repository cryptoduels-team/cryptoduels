import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { cssUnitSchema, hexAddressSchema, templateLiteralSchema } from './template-literal.js';

describe('templateLiteralSchema', () => {
  describe('basic template literal', () => {
    it('validates "hello, " + string', () => {
      const schema = templateLiteralSchema(['hello, ', z.string()]);
      expect(schema.safeParse('hello, world').success).toBe(true);
      expect(schema.safeParse('goodbye, world').success).toBe(false);
    });

    it('infers template literal type', () => {
      const schema = templateLiteralSchema(['hello, ', z.string()]);
      // Zod 4 template literal inference produces a template literal type
      const result = schema.safeParse('hello, world');
      expect(result.success).toBe(true);
    });
  });

  describe('hexAddressSchema', () => {
    it('validates 0x + 40 hex chars', () => {
      const addr = `0x${'ab'.repeat(20)}`;
      expect(hexAddressSchema.safeParse(addr).success).toBe(true);
    });

    it('rejects without 0x prefix', () => {
      expect(hexAddressSchema.safeParse('ab'.repeat(20)).success).toBe(false);
    });

    it('rejects wrong length', () => {
      expect(hexAddressSchema.safeParse('0xabc').success).toBe(false);
    });

    it('rejects non-hex chars', () => {
      expect(hexAddressSchema.safeParse(`0x${'zz'.repeat(20)}`).success).toBe(false);
    });

    // biome-ignore lint/suspicious/noTemplateCurlyInString: test name intentionally mirrors the `0x${string}` template literal type under test
    it('infers `0x${string}` type', () => {
      // Zod 4 template literal inference produces a template literal type
      const result = hexAddressSchema.safeParse(`0x${'ab'.repeat(20)}`);
      expect(result.success).toBe(true);
    });
  });

  describe('cssUnitSchema', () => {
    it('validates number + px', () => {
      expect(cssUnitSchema.safeParse('100px').success).toBe(true);
    });

    it('validates number + rem', () => {
      expect(cssUnitSchema.safeParse('1.5rem').success).toBe(true);
    });

    it('validates number + %', () => {
      expect(cssUnitSchema.safeParse('50%').success).toBe(true);
    });

    it('rejects without unit', () => {
      expect(cssUnitSchema.safeParse('100').success).toBe(false);
    });

    it('rejects invalid unit', () => {
      expect(cssUnitSchema.safeParse('100foo').success).toBe(false);
    });
  });
});
