import { describe, expect, it, vi } from 'vitest';
import { cryptoRandomFloat, cryptoRandomInt, cryptoRandomSignedFloat } from './random';

describe('cryptoRandomInt', () => {
  it('RN.1: max=0 throws RangeError', () => {
    expect(() => cryptoRandomInt(0)).toThrow(RangeError);
  });

  it('RN.2: max=257 throws RangeError', () => {
    expect(() => cryptoRandomInt(257)).toThrow(RangeError);
  });

  it('RN.3: max=6 returns value in [0, 5] with mocked byte', () => {
    const mockGetRandomValues = vi.fn((arr: Uint8Array) => {
      arr[0] = 11; // 11 % 6 = 5, and 11 < 252 (rejection limit for max=6)
      return arr;
    });
    vi.stubGlobal('crypto', { getRandomValues: mockGetRandomValues });

    const result = cryptoRandomInt(6);
    expect(result).toBe(5);
    expect(result).toBeGreaterThanOrEqual(0);
    expect(result).toBeLessThan(6);

    vi.unstubAllGlobals();
  });
});

describe('cryptoRandomFloat', () => {
  it('RN.4: returns value in [0, 1)', () => {
    const mockGetRandomValues = vi.fn((arr: Uint32Array) => {
      arr[0] = 0x80000000; // half of 0x100000000
      return arr;
    });
    vi.stubGlobal('crypto', { getRandomValues: mockGetRandomValues });

    const result = cryptoRandomFloat();
    expect(result).toBeGreaterThanOrEqual(0);
    expect(result).toBeLessThan(1);
    expect(result).toBeCloseTo(0.5, 5);

    vi.unstubAllGlobals();
  });
});

describe('cryptoRandomSignedFloat', () => {
  it('RN.5: returns value in [-0.5, 0.5)', () => {
    const mockGetRandomValues = vi.fn((arr: Uint32Array) => {
      arr[0] = 0; // cryptoRandomFloat → 0, signed → 0 - 0.5 = -0.5
      return arr;
    });
    vi.stubGlobal('crypto', { getRandomValues: mockGetRandomValues });

    const result = cryptoRandomSignedFloat();
    expect(result).toBeGreaterThanOrEqual(-0.5);
    expect(result).toBeLessThan(0.5);
    expect(result).toBe(-0.5);

    vi.unstubAllGlobals();
  });
});
