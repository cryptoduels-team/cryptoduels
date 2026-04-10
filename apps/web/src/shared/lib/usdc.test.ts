import { describe, expect, it } from 'vitest';
import { compareUSDC, formatUSDCDisplay, isPositiveUSDC } from './usdc';

describe('compareUSDC', () => {
  it('U.1: a > b → 1', () => {
    expect(compareUSDC('1.5', '1.0')).toBe(1);
  });

  it('U.2: a < b → -1', () => {
    expect(compareUSDC('1.0', '1.5')).toBe(-1);
  });

  it('U.3: equal with different decimal lengths → 0', () => {
    expect(compareUSDC('1.0', '1.000000')).toBe(0);
  });

  it('U.7: input with multiple dots falls back to "0" comparison', () => {
    // "1.2.3" is invalid → sanitized to "0", compared against "1.0"
    expect(compareUSDC('1.2.3', '1.0')).toBe(-1);
  });
});

describe('isPositiveUSDC', () => {
  it('U.4: "0" → false', () => {
    expect(isPositiveUSDC('0')).toBe(false);
  });

  it('U.5: "0.01" → true', () => {
    expect(isPositiveUSDC('0.01')).toBe(true);
  });
});

describe('formatUSDCDisplay', () => {
  it('U.6: formats to 2 decimal places', () => {
    expect(formatUSDCDisplay('1500000')).toBe('1500000.00');
  });

  it('pads short fractional part', () => {
    expect(formatUSDCDisplay('1.5')).toBe('1.50');
  });

  it('truncates long fractional part to 2 decimals', () => {
    expect(formatUSDCDisplay('1.999')).toBe('1.99');
  });
});
