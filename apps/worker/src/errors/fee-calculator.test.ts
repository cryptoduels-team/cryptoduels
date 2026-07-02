import { describe, it, expect } from 'vitest';
import { calculateFees } from './fee-calculator.js';

describe('calculateFees (multiply-before-divide)', () => {
  it('produces exact fees for standard tier (5 USDC, 5% fee)', () => {
    const entry = 5_000_000n; // 5 USDC (6 decimals)
    const result = calculateFees(entry, 500, 250); // 5% total, 2.5% RON

    expect(result.totalPool).toBe(10_000_000n); // 10 USDC
    expect(result.totalFee).toBe(500_000n);     // 0.5 USDC
    expect(result.operatorFee).toBe(250_000n);  // 0.25 USDC
    expect(result.treasuryFee).toBe(250_000n);  // 0.25 USDC
    expect(result.prizePool).toBe(9_500_000n);  // 9.5 USDC
  });

  it('handles odd amounts without precision loss', () => {
    const entry = 3_333_333n; // 3.333333 USDC
    const result = calculateFees(entry, 500, 250);

    // Total pool: 6,666,666
    // Fee: (6,666,666 * 500) / 10,000 = 333,333 (truncated, correct)
    expect(result.totalPool).toBe(6_666_666n);
    expect(result.totalFee).toBe(333_333n);
    expect(result.prizePool + result.totalFee).toBe(result.totalPool);
  });

  it('handles zero fee', () => {
    const result = calculateFees(1_000_000n, 0, 0);
    expect(result.totalFee).toBe(0n);
    expect(result.prizePool).toBe(2_000_000n);
  });

  it('fee + prize always equals totalPool (invariant)', () => {
    const amounts = [1_000_000n, 5_555_555n, 10_000_000n, 99_999_999n];
    for (const entry of amounts) {
      const result = calculateFees(entry, 500, 250);
      expect(result.prizePool + result.totalFee).toBe(result.totalPool);
    }
  });

  it('operator + treasury always equals totalFee (invariant)', () => {
    const result = calculateFees(5_000_000n, 500, 250);
    expect(result.operatorFee + result.treasuryFee).toBe(result.totalFee);
  });
});
