import { describe, it, expect } from 'vitest';
import { bigIntReplacer, bigIntReviver } from './bigint-json.js';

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
