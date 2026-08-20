import { describe, expect, it } from 'vitest';
import { normalizeAddress } from './normalize-address.js';

describe('normalizeAddress', () => {
  it('lowercases an all-uppercase EIP-55 checksum address', () => {
    const input: `0x${string}` = '0xAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
    expect(normalizeAddress(input)).toBe('0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa');
  });

  it('returns the same value for an already-lowercase address', () => {
    const input: `0x${string}` = '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
    expect(normalizeAddress(input)).toBe('0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb');
  });

  it('lowercases a mixed-case checksum address (EIP-55 style)', () => {
    const input: `0x${string}` = '0xAbCdEf0123456789abcdef0123456789AbCdEf01';
    expect(normalizeAddress(input)).toBe('0xabcdef0123456789abcdef0123456789abcdef01');
  });

  it('preserves the 0x prefix exactly (lowercase x stays lowercase x)', () => {
    const input: `0x${string}` = '0xABCDEF0123456789ABCDEF0123456789ABCDEF01';
    const result = normalizeAddress(input);
    expect(result.startsWith('0x')).toBe(true);
    expect(result).not.toContain('0X');
  });
});
