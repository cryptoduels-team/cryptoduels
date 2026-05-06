import { describe, expect, it } from 'vitest';
import { calculateDuelPrize } from './prize-calculator';

describe('calculateDuelPrize', () => {
  it('Tier 2 (5 USDC, 400 bps): fee = 400000, prize = 9_600000', () => {
    const result = calculateDuelPrize(5_000000n, 400n);
    expect(result.pot).toBe(10_000000n);
    expect(result.fee).toBe(400_000n);
    expect(result.prize).toBe(9_600000n);
  });

  it('Tier 4 (25 USDC, 300 bps): fee = 1500000, prize = 48_500000', () => {
    const result = calculateDuelPrize(25_000000n, 300n);
    expect(result.pot).toBe(50_000000n);
    expect(result.fee).toBe(1_500_000n);
    expect(result.prize).toBe(48_500000n);
  });

  it('zero fee bps: prize equals full pot', () => {
    const result = calculateDuelPrize(10_000000n, 0n);
    expect(result.pot).toBe(20_000000n);
    expect(result.fee).toBe(0n);
    expect(result.prize).toBe(20_000000n);
  });

  it('negative entryAmount throws RangeError', () => {
    expect(() => calculateDuelPrize(-1n, 400n)).toThrow(RangeError);
  });

  it('feeBps > MAX_FEE_BPS (1000) throws RangeError', () => {
    expect(() => calculateDuelPrize(5_000000n, 1_001n)).toThrow(RangeError);
    // Boundary: exactly MAX_FEE_BPS is accepted
    expect(() => calculateDuelPrize(5_000000n, 1_000n)).not.toThrow();
  });
});
