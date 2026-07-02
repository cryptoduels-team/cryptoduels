import { describe, it, expect } from 'vitest';
import { calculateFees, distributeFee } from './fee-calculator.js';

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

describe('distributeFee (remainder to last receiver)', () => {
  it('splits 20/20/60 with remainder to ops', () => {
    const totalFee = 1_000_000n; // 1 USDC
    const { ron, treasury, ops } = distributeFee(totalFee);

    expect(ron).toBe(200_000n);    // 20%
    expect(treasury).toBe(200_000n); // 20%
    expect(ops).toBe(600_000n);     // 60% + remainder
  });

  it('remainder goes to ops when division is inexact', () => {
    // 7 USDC → 20% = 1.4M, but 7M * 20 / 100 = 1_400_000 exactly
    // Try 3 USDC: 3M * 20 / 100 = 600_000 exactly
    // Try 1 USDC: 1M * 20 / 100 = 200_000 exactly
    // Need an amount where 20% is inexact:
    // 1_000_003n * 20n / 100n = 200_000n (truncated from 200_000.6)
    const totalFee = 1_000_003n;
    const { ron, treasury, ops } = distributeFee(totalFee);

    expect(ron).toBe(200_000n);
    expect(treasury).toBe(200_000n);
    // ops gets the remainder: 1_000_003 - 200_000 - 200_000 = 600_003
    expect(ops).toBe(600_003n);
  });

  it('invariant: ron + treasury + ops === totalFee', () => {
    const amounts = [1n, 7n, 999_999n, 1_000_000n, 10_000_000n, 99_999_999n];
    for (const totalFee of amounts) {
      const { ron, treasury, ops } = distributeFee(totalFee);
      expect(ron + treasury + ops).toBe(totalFee);
    }
  });

  it('handles zero fee', () => {
    const { ron, treasury, ops } = distributeFee(0n);
    expect(ron).toBe(0n);
    expect(treasury).toBe(0n);
    expect(ops).toBe(0n);
  });
});
