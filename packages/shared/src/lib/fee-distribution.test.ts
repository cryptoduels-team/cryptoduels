import { describe, expect, it } from 'vitest';
import { distributeFees } from './fee-distribution.js';

describe('distributeFees (remainder to operator)', () => {
  it('operator gets remainder when amounts do not divide evenly', () => {
    // totalFee=333_333, treasury calculated at 166_666 → operator = 166_667
    const result = distributeFees(333_333n, 166_666n);
    expect(result.treasuryFee).toBe(166_666n);
    expect(result.operatorFee).toBe(166_667n);
    expect(result.treasuryFee + result.operatorFee).toBe(333_333n);
  });

  it('sum of distributed fees equals total fee', () => {
    // totalFee=500_000, treasury=250_000 → operator=250_000
    const result = distributeFees(500_000n, 250_000n);
    expect(result.treasuryFee).toBe(250_000n);
    expect(result.operatorFee).toBe(250_000n);
    expect(result.treasuryFee + result.operatorFee).toBe(500_000n);
  });

  it('zero treasury fee means operator gets everything', () => {
    // totalFee=100_000, treasury=0 → operator=100_000
    const result = distributeFees(100_000n, 0n);
    expect(result.treasuryFee).toBe(0n);
    expect(result.operatorFee).toBe(100_000n);
  });
});
