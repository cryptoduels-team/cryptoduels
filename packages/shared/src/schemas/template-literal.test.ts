import { describe, expect, it } from 'vitest';
import { z } from 'zod';

describe('z.templateLiteral()', () => {
  it('creates a template literal from string + schema parts', () => {
    const schema = z.templateLiteral(['hello, ', z.string()]);
    const result = schema.safeParse('hello, world');
    expect(result.success).toBe(true);
  });

  it('rejects values that do not match the template', () => {
    const schema = z.templateLiteral(['hello, ', z.string()]);
    const result = schema.safeParse('goodbye, world');
    expect(result.success).toBe(false);
  });

  it('works with number + enum parts', () => {
    const cssUnits = z.enum(['px', 'em', 'rem', '%']);
    const schema = z.templateLiteral([z.number(), cssUnits]);

    expect(schema.safeParse('16px').success).toBe(true);
    expect(schema.safeParse('2em').success).toBe(true);
    expect(schema.safeParse('100%').success).toBe(true);
    expect(schema.safeParse('16pt').success).toBe(false);
  });

  it('validates hex addresses', () => {
    const hexAddress = z.templateLiteral([
      '0x',
      z.string().regex(/^[0-9a-fA-F]{40}$/),
    ]);

    expect(
      hexAddress.safeParse('0x0b7007c13325c48911f73a2dad5fa5dcbf808adc').success,
    ).toBe(true);
    expect(hexAddress.safeParse('0xshort').success).toBe(false);
  });
});
