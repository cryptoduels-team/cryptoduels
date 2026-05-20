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

describe('sanitizeUSDCString hardening (engram #1761)', () => {
  // USDC amounts are always non-negative decimals (uint256 on-chain). Malformed
  // inputs must be rejected to "0", NOT silently coerced. The previous regex
  // stripped disallowed chars, which flipped "-1.00" → "1.00" (positive) and
  // mangled "1e6" → "16".

  it('U.8: negative string is rejected, not sign-stripped to positive', () => {
    expect(isPositiveUSDC('-1.00')).toBe(false);
    expect(compareUSDC('-1.00', '0')).toBe(0);
    expect(formatUSDCDisplay('-1.50')).toBe('0.00');
  });

  it('U.9: scientific notation is rejected, not mangled into a large number', () => {
    expect(isPositiveUSDC('1e6')).toBe(false);
    expect(isPositiveUSDC('1E6')).toBe(false);
    expect(compareUSDC('1e6', '0')).toBe(0);
  });

  it('U.10: embedded non-numeric garbage is rejected, not stripped', () => {
    // "1abc2" must NOT become "12"; reject to "0".
    expect(formatUSDCDisplay('1abc2')).toBe('0.00');
    expect(isPositiveUSDC('1abc2')).toBe(false);
  });

  it('U.11: legitimate non-negative decimals still pass through', () => {
    expect(isPositiveUSDC('100.50')).toBe(true);
    expect(compareUSDC('100.50', '100.50')).toBe(0);
    expect(formatUSDCDisplay('100.5')).toBe('100.50');
  });

  it('U.12: leading-dot input renders with a "0" integer part, not ".50"', () => {
    expect(formatUSDCDisplay('.5')).toBe('0.50');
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
