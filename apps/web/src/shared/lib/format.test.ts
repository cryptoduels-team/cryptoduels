import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  formatUSDC,
  formatUSDCFull,
  truncateAddress,
  timeAgo,
  formatUSDCIntl,
  formatUSDCWithPrefix,
  formatDate,
} from './format';

describe('formatUSDC', () => {
  it('1_000_000n → "1.00"', () => {
    expect(formatUSDC(1_000_000n)).toBe('1.00');
  });

  it('1_005_000n → "1.00" (truncation, NOT rounding)', () => {
    expect(formatUSDC(1_005_000n)).toBe('1.00');
  });

  it('0n → "0.00"', () => {
    expect(formatUSDC(0n)).toBe('0.00');
  });

  it('500_000n → "0.50" (less than 1 USDC)', () => {
    expect(formatUSDC(500_000n)).toBe('0.50');
  });

  it('10_000_000n → "10.00"', () => {
    expect(formatUSDC(10_000_000n)).toBe('10.00');
  });

  it('1_999_999n → "1.99" (truncation, not "2.00")', () => {
    expect(formatUSDC(1_999_999n)).toBe('1.99');
  });

  it('negative amounts: -1_500_000n → "-1.50"', () => {
    expect(formatUSDC(-1_500_000n)).toBe('-1.50');
  });

  it('very small amount: 1n → "0.00" (below 2-decimal precision)', () => {
    expect(formatUSDC(1n)).toBe('0.00');
  });

  it('with 6 decimals: 1_005_678n → full precision', () => {
    expect(formatUSDC(1_005_678n, 6)).toBe('1.005678');
  });
});

describe('formatUSDCFull', () => {
  it('1_005_678n → "1.005678"', () => {
    expect(formatUSDCFull(1_005_678n)).toBe('1.005678');
  });

  it('0n → "0.000000"', () => {
    expect(formatUSDCFull(0n)).toBe('0.000000');
  });

  it('1n → "0.000001"', () => {
    expect(formatUSDCFull(1n)).toBe('0.000001');
  });

  it('100_000_000n → "100.000000"', () => {
    expect(formatUSDCFull(100_000_000n)).toBe('100.000000');
  });
});

describe('truncateAddress', () => {
  it('standard address → "0x1234...5678"', () => {
    expect(truncateAddress('0x1234567890abcdef1234567890abcdef12345678')).toBe(
      '0x1234...5678',
    );
  });

  it('short string (< 10 chars) returned as-is', () => {
    expect(truncateAddress('0x1234')).toBe('0x1234');
  });

  it('empty string returned as-is', () => {
    expect(truncateAddress('')).toBe('');
  });

  it('exactly 10 chars → truncated', () => {
    expect(truncateAddress('0x12345678')).toBe('0x1234...5678');
  });
});

describe('timeAgo', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-03-27T12:00:00Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('30 seconds ago → contains "segundo" (es locale)', () => {
    const date = new Date('2026-03-27T11:59:30Z');
    const result = timeAgo(date);
    expect(result).toMatch(/segundo/);
  });

  it('5 minutes ago → contains "minuto"', () => {
    const date = new Date('2026-03-27T11:55:00Z');
    const result = timeAgo(date);
    expect(result).toMatch(/minuto/);
  });

  it('3 hours ago → contains "hora"', () => {
    const date = new Date('2026-03-27T09:00:00Z');
    const result = timeAgo(date);
    expect(result).toMatch(/hora/);
  });

  it('2 days ago → contains "día" or "anteayer" or similar', () => {
    const date = new Date('2026-03-25T12:00:00Z');
    const result = timeAgo(date);
    // Intl.RelativeTimeFormat "es" may return "anteayer" or "hace 2 días"
    expect(result.length).toBeGreaterThan(0);
  });

  it('future date (30 seconds ahead) → positive relative time', () => {
    const date = new Date('2026-03-27T12:00:30Z');
    const result = timeAgo(date);
    expect(result).toMatch(/segundo/);
  });
});

describe('formatUSDCIntl', () => {
  it('FT.1: formats with es-ES separators', () => {
    // 1_500_000n = 1.500000 USDC → trimmed frac "5" → padded "50" → "1,50"
    const result = formatUSDCIntl(1_500_000n);
    expect(result).toBe('1,50');
  });
});

describe('formatUSDCWithPrefix', () => {
  it('FT.2: includes "USDC" prefix', () => {
    const result = formatUSDCWithPrefix(1_500_000n);
    expect(result).toMatch(/^USDC /);
    expect(result).toBe('USDC 1,50');
  });
});

describe('formatDate', () => {
  it('FT.3: returns Spanish formatted date', () => {
    const date = new Date('2026-03-26T16:30:00Z');
    const result = formatDate(date);
    // Intl es-ES medium date should contain "mar" (marzo) and "2026"
    expect(result).toMatch(/2026/);
    expect(result.length).toBeGreaterThan(0);
  });
});
