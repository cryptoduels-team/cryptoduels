import { describe, expect, it } from 'vitest';
import { normalizeAddress } from './normalize-address.js';

describe('normalizeAddress', () => {
  it('lowercases an all-uppercase hex address', () => {
    const input: `0x${string}` = '0xAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
    expect(normalizeAddress(input)).toBe('0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa');
  });

  it('returns the same value for an already-lowercase address', () => {
    const input: `0x${string}` = '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
    expect(normalizeAddress(input)).toBe('0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb');
  });

  it('validates and lowercases a valid EIP-55 checksummed address', () => {
    // Official EIP-55 test vector.
    const input: `0x${string}` = '0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed';
    expect(normalizeAddress(input)).toBe('0x5aaeb6053f3e94c9b9a09f33669435e7ef1beaed');
  });

  it('rejects a mixed-case address with an invalid EIP-55 checksum', () => {
    // Same bytes as the valid vector, last character re-cased → checksum mismatch.
    const input: `0x${string}` = '0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAeD';
    expect(() => normalizeAddress(input)).toThrow(/EIP-55/);
  });

  it('rejects a non-20-byte or malformed address', () => {
    expect(() => normalizeAddress('0x1234' as `0x${string}`)).toThrow(/20-byte/);
    expect(() => normalizeAddress('not-an-address' as `0x${string}`)).toThrow(/20-byte/);
  });

  it('preserves the 0x prefix exactly (lowercase x stays lowercase x)', () => {
    const input: `0x${string}` = '0xABCDEF0123456789ABCDEF0123456789ABCDEF01';
    const result = normalizeAddress(input);
    expect(result.startsWith('0x')).toBe(true);
    expect(result).not.toContain('0X');
  });
});
