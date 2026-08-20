import { describe, expect, it } from 'vitest';
import { formatUSDC, parseUSDC } from './format.js';

describe('formatUSDC', () => {
  it('formats 10 USDC (10_000_000n)', () => {
    expect(formatUSDC(10_000_000n)).toBe('10,00 USDC');
  });

  it('formats 0.5 USDC (500_000n)', () => {
    expect(formatUSDC(500_000n)).toBe('0,50 USDC');
  });

  it('formats 0 USDC', () => {
    expect(formatUSDC(0n)).toBe('0,00 USDC');
  });

  it('formats minimum unit (1n = 0.000001 USDC)', () => {
    expect(formatUSDC(1n)).toBe('0,00 USDC');
  });

  it('formats large amount (1_000_000 USDC)', () => {
    expect(formatUSDC(1_000_000_000_000n)).toBe('1.000.000,00 USDC');
  });

  it('formats fractional cents (1.5 USDC)', () => {
    expect(formatUSDC(1_500_000n)).toBe('1,50 USDC');
  });
});

describe('parseUSDC', () => {
  it('parses "10" to 10_000_000n', () => {
    expect(parseUSDC('10')).toBe(10_000_000n);
  });

  it('parses "0.5" to 500_000n', () => {
    expect(parseUSDC('0.5')).toBe(500_000n);
  });

  it('parses "0.000001" to 1n', () => {
    expect(parseUSDC('0.000001')).toBe(1n);
  });

  it('parses "10.50" to 10_500_000n', () => {
    expect(parseUSDC('10.50')).toBe(10_500_000n);
  });

  it('parses "0" to 0n', () => {
    expect(parseUSDC('0')).toBe(0n);
  });

  it('roundtrips cleanly for whole cent amounts', () => {
    // formatUSDC rounds to 2 decimals — only exact cent amounts survive roundtrip
    const raw = 1_234_560_000n; // 1234.56 USDC — exactly 2 decimal places
    expect(
      parseUSDC(formatUSDC(raw).replace(' USDC', '').replace(/\./g, '').replace(',', '.')),
    ).toBe(raw);
  });
});
