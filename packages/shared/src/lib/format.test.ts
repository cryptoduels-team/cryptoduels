import { describe, expect, it } from 'vitest';
import { formatUsdc, formatUsdcLocale, splitEvenly } from './format.js';

describe('splitEvenly — remainder-last', () => {
  it('EXACT-DIV: divides evenly when total % parts === 0', () => {
    const result = splitEvenly(100n, 5);
    expect(result).toEqual([20n, 20n, 20n, 20n, 20n]);
  });

  it('REMAINDER-LAST: remainder goes to the LAST part', () => {
    const result = splitEvenly(100n, 3);
    // 100 / 3 = 33 with remainder 1
    // Result: [33, 33, 34] — remainder on last
    expect(result).toEqual([33n, 33n, 34n]);
  });

  it('REMAINDER-LAST: multiple remainders distributed to last', () => {
    // 17 / 5 = 3 with remainder 2
    // Result: [3, 3, 3, 3, 5] (last gets 3 + 2)
    const result = splitEvenly(17n, 5);
    expect(result).toEqual([3n, 3n, 3n, 3n, 5n]);
  });

  it('SINGLE-PART: single part returns the total', () => {
    const result = splitEvenly(42n, 1);
    expect(result).toEqual([42n]);
  });

  it('ZERO: splitting 0 returns all zeros', () => {
    const result = splitEvenly(0n, 4);
    expect(result).toEqual([0n, 0n, 0n, 0n]);
  });

  it('INVARIANT: sum of parts always equals total', () => {
    const testCases: [bigint, number][] = [
      [100n, 3],
      [100n, 7],
      [1_000_000n, 10],
      [1_000_000_000n, 7],
      [7n, 2],
      [13n, 3],
      [1000n, 100],
    ];

    for (const [total, parts] of testCases) {
      const result = splitEvenly(total, parts);
      let sum = 0n;
      for (const v of result) {
        sum += v;
      }
      expect(sum).toBe(total);
    }
  });

  it('ERROR: parts <= 0 throws', () => {
    expect(() => splitEvenly(100n, 0)).toThrow('parts must be > 0');
    expect(() => splitEvenly(100n, -1)).toThrow('parts must be > 0');
  });

  it('ERROR: total < 0 throws', () => {
    expect(() => splitEvenly(-5n, 2)).toThrow('total must be >= 0');
  });
});

describe('formatUsdc', () => {
  it('formats 1 USDC correctly', () => {
    expect(formatUsdc(1_000_000n)).toBe('1.000000');
  });

  it('formats 0 correctly', () => {
    expect(formatUsdc(0n)).toBe('0.000000');
  });

  it('formats large amounts correctly', () => {
    expect(formatUsdc(12_345_678n)).toBe('12.345678');
  });

  it('formats sub-1-USDC amounts', () => {
    expect(formatUsdc(123n)).toBe('0.000123');
  });

  it('preserves trailing zeros', () => {
    expect(formatUsdc(1_000_000n)).toBe('1.000000');
    expect(formatUsdc(1_050_000n)).toBe('1.050000');
  });
});

describe('formatUsdcLocale', () => {
  it('includes USDC suffix', () => {
    expect(formatUsdcLocale(1_000_000n)).toContain('USDC');
  });

  it('uses Spanish decimal format', () => {
    const formatted = formatUsdcLocale(123_456_789n);
    // Spanish locale uses comma as thousands separator and period as decimal
    expect(formatted).toContain(','); // thousands separator
    expect(formatted).toContain('USDC');
  });

  it('is exact beyond Number.MAX_SAFE_INTEGER (no parseFloat)', () => {
    expect(formatUsdcLocale(123_456_789_012_345_678n)).toBe('123.456.789.012,345678 USDC');
  });

  it('formats zero and negatives', () => {
    expect(formatUsdcLocale(0n)).toBe('0,000000 USDC');
    expect(formatUsdcLocale(-1_500_000n)).toBe('-1,500000 USDC');
  });
});

describe('formatUsdc — negative amounts', () => {
  // formatUsdcLocale already covers negatives, but the plain formatter is the
  // one the rest of the codebase uses, and it had no negative case. A sign that
  // goes missing is a wrong number shown as a right one.
  it('keeps the sign and the six-decimal shape', () => {
    expect(formatUsdc(-1_000_000n)).toBe('-1.000000');
    expect(formatUsdc(-123n)).toBe('-0.000123');
    expect(formatUsdc(-12_345_678n)).toBe('-12.345678');
  });

  it('does not produce a signed zero', () => {
    expect(formatUsdc(0n)).toBe('0.000000');
    expect(formatUsdc(-0n)).toBe('0.000000');
  });
});
