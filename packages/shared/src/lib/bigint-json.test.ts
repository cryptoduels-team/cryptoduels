import { describe, expect, it } from 'vitest';
import {
  bigIntReplacer,
  bigIntReviver,
  jsonWithBigIntReplacer,
  jsonWithBigIntReviver,
  parseBigInt,
  stringifyBigInt,
} from './bigint-json.js';

describe('bigIntReplacer', () => {
  it('BJ.1: converts bigint to decimal string', () => {
    expect(JSON.stringify(42n, bigIntReplacer)).toBe('"42"');
    expect(JSON.stringify(1_000_000n, bigIntReplacer)).toBe('"1000000"');
  });

  it('BJ.2: leaves non-bigint values unchanged', () => {
    expect(JSON.stringify('hello', bigIntReplacer)).toBe('"hello"');
    expect(JSON.stringify(42, bigIntReplacer)).toBe('42');
    expect(JSON.stringify(null, bigIntReplacer)).toBe('null');
    expect(JSON.stringify(true, bigIntReplacer)).toBe('true');
  });

  it('BJ.3: handles nested objects with bigint fields', () => {
    const obj = { duelId: 42n, amount: 1_000_000n, name: 'alice' };
    const serialized = JSON.stringify(obj, bigIntReplacer);
    expect(serialized).toBe('{"duelId":"42","amount":"1000000","name":"alice"}');
  });
});

describe('bigIntReviver', () => {
  it('BJ.4: converts decimal string to bigint', () => {
    const parsed = JSON.parse('"42"', bigIntReviver);
    expect(parsed).toBe(42n);
    expect(typeof parsed).toBe('bigint');
  });

  it('BJ.5: leaves non-decimal strings unchanged', () => {
    expect(JSON.parse('"hello"', bigIntReviver)).toBe('hello');
    expect(JSON.parse('"0xabc"', bigIntReviver)).toBe('0xabc');
  });

  it('BJ.6: leaves numbers unchanged', () => {
    expect(JSON.parse('42', bigIntReviver)).toBe(42);
    expect(JSON.parse('3.14', bigIntReviver)).toBe(3.14);
  });
});

describe('bigIntReplacer + bigIntReviver round-trip', () => {
  it('BJ.7: round-trip preserves bigint values in nested objects', () => {
    const original = {
      duelId: 42n,
      amount: 1_000_000n,
      name: 'alice',
      nested: { balance: 500_000n, active: true },
    };
    const serialized = JSON.stringify(original, bigIntReplacer);
    const restored = JSON.parse(serialized, bigIntReviver);
    expect(restored).toEqual(original);
    expect(typeof restored.duelId).toBe('bigint');
    expect(typeof restored.nested.balance).toBe('bigint');
  });

  it('BJ.8: round-trip handles arrays with bigint', () => {
    const original = { ids: [1n, 2n, 3n], label: 'batch' };
    const serialized = JSON.stringify(original, bigIntReplacer);
    const restored = JSON.parse(serialized, bigIntReviver);
    expect(restored).toEqual(original);
    expect(restored.ids[0]).toBe(1n);
  });

  it('BJ.9: round-trip handles empty and null', () => {
    const original = { empty: {}, nullVal: null, arr: [] };
    const serialized = JSON.stringify(original, bigIntReplacer);
    const restored = JSON.parse(serialized, bigIntReviver);
    expect(restored).toEqual(original);
  });
});

// ── jsonWithBigInt (type-marked format) ───────────────────────────────

describe('jsonWithBigIntReplacer', () => {
  it('BJ.10: converts bigint to { __bigint: "42" }', () => {
    const serialized = JSON.stringify(42n, jsonWithBigIntReplacer);
    expect(serialized).toBe('{"__bigint":"42"}');
  });

  it('BJ.11: leaves non-bigint values unchanged', () => {
    expect(JSON.stringify('hello', jsonWithBigIntReplacer)).toBe('"hello"');
    expect(JSON.stringify(42, jsonWithBigIntReplacer)).toBe('42');
  });

  it('BJ.12: handles nested objects with bigint markers', () => {
    const obj = { duelId: 42n, name: 'alice', amount: 1_000_000n };
    const serialized = JSON.stringify(obj, jsonWithBigIntReplacer);
    expect(serialized).toBe(
      '{"duelId":{"__bigint":"42"},"name":"alice","amount":{"__bigint":"1000000"}}',
    );
  });
});

describe('jsonWithBigIntReviver', () => {
  it('BJ.13: reconstructs bigint from marker', () => {
    const input = '{"__bigint":"42"}';
    const parsed = JSON.parse(input, jsonWithBigIntReviver);
    expect(parsed).toBe(42n);
    expect(typeof parsed).toBe('bigint');
  });

  it('BJ.14: leaves plain strings unchanged', () => {
    expect(JSON.parse('"hello"', jsonWithBigIntReviver)).toBe('hello');
  });

  it('BJ.15: leaves objects without marker unchanged', () => {
    const obj = JSON.parse('{"name":"alice"}', jsonWithBigIntReviver);
    expect(obj).toEqual({ name: 'alice' });
  });
});

describe('stringifyBigInt / parseBigInt round-trip', () => {
  it('BJ.16: round-trip preserves bigint values with markers', () => {
    const original = {
      duelId: 42n,
      amount: 1_000_000n,
      name: 'alice',
      nested: { balance: 500_000n },
    };
    const text = stringifyBigInt(original);
    const restored = parseBigInt(text);
    expect(restored).toEqual(original);
    expect(typeof (restored as Record<string, unknown>).duelId).toBe('bigint');
    expect(
      typeof ((restored as Record<string, unknown>).nested as Record<string, unknown>).balance,
    ).toBe('bigint');
  });

  it('BJ.17: markers are self-documenting — can tell bigint string from plain string', () => {
    const withBigint = stringifyBigInt({ value: 42n });
    const plain = stringifyBigInt({ value: '42' });
    expect(withBigint).toContain('__bigint');
    expect(plain).not.toContain('__bigint');
    // After parseBigInt, the bigint is restored, plain string stays string
    expect(parseBigInt(withBigint)).toEqual({ value: 42n });
    expect(parseBigInt(plain)).toEqual({ value: '42' });
  });
});
