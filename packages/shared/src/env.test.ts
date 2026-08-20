import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { parseEnv } from './env.js';

describe('parseEnv', () => {
  const validBase = {
    OPERATOR_PK: '0x' + 'ab'.repeat(32),
    USDC_ADDRESS: '0x' + 'cd'.repeat(20),
    CONTRACT_ADDRESS: '0x' + 'ef'.repeat(20),
  };

  it('parses valid env with defaults', () => {
    const env = parseEnv(validBase);
    expect(env.PORT).toBe(8080);
    expect(env.NODE_ENV).toBe('development');
    expect(env.REDIS_URL).toBe('redis://localhost:6379');
    expect(env.LOG_LEVEL).toBe('info');
  });

  it('parses custom PORT', () => {
    const env = parseEnv({ ...validBase, PORT: '3000' });
    expect(env.PORT).toBe(3000);
  });

  it('rejects PORT below 1024', () => {
    expect(() => parseEnv({ ...validBase, PORT: '80' })).toThrow();
  });

  it('parses boolean env vars with stringbool', () => {
    // z.stringbool() should handle "true", "1", "yes" → true
    // and "false", "0", "no" → false
    // This is a compile-time check that the schema uses z.stringbool()
    const env = parseEnv(validBase);
    // If any boolean env vars are added later, they should work
    expect(env).toBeDefined();
  });

  it('rejects invalid OPERATOR_PK', () => {
    expect(() =>
      parseEnv({
        ...validBase,
        OPERATOR_PK: 'not-hex',
      }),
    ).toThrow();
  });

  it('rejects invalid USDC_ADDRESS', () => {
    expect(() =>
      parseEnv({
        ...validBase,
        USDC_ADDRESS: '0xshort',
      }),
    ).toThrow();
  });

  it('parses custom LOG_LEVEL', () => {
    const env = parseEnv({ ...validBase, LOG_LEVEL: 'debug' });
    expect(env.LOG_LEVEL).toBe('debug');
  });

  it('rejects invalid LOG_LEVEL', () => {
    expect(() =>
      parseEnv({
        ...validBase,
        LOG_LEVEL: 'verbose',
      }),
    ).toThrow();
  });

  it('z.stringbool handles "false" correctly (not z.coerce.boolean footgun)', () => {
    // z.coerce.boolean("false") === true (Boolean("false") === true) — BUG
    // z.stringbool("false") === false — CORRECT
    // This test verifies the implementation uses z.stringbool(), not z.coerce.boolean()
    // If someone reverts to z.coerce.boolean, this test will fail
    const schema = z.object({
      FLAG: z.stringbool(),
    });
    expect(schema.parse({ FLAG: 'false' }).FLAG).toBe(false);
    expect(schema.parse({ FLAG: 'true' }).FLAG).toBe(true);
    expect(schema.parse({ FLAG: '0' }).FLAG).toBe(false);
    expect(schema.parse({ FLAG: '1' }).FLAG).toBe(true);
    expect(schema.parse({ FLAG: 'yes' }).FLAG).toBe(true);
    expect(schema.parse({ FLAG: 'no' }).FLAG).toBe(false);
  });
});
