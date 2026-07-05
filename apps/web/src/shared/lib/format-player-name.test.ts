import { describe, it, expect } from 'vitest';
import { formatPlayerName, truncateAddress } from './format-player-name';

describe('truncateAddress', () => {
  it('truncates a standard Ethereum address', () => {
    expect(truncateAddress('0xbd4b5c2e8a1f3b4d5e6f7a8b9c0d1e2f3a4b5c0d')).toBe(
      '0xbd4b...5c0d',
    );
  });

  it('returns short addresses as-is', () => {
    expect(truncateAddress('0x1234')).toBe('0x1234');
  });

  it('returns empty string for null or undefined', () => {
    expect(truncateAddress('')).toBe('');
    expect(truncateAddress(null as unknown as string)).toBe('');
  });
});

describe('formatPlayerName', () => {
  it('returns RNS name when provided', () => {
    expect(
      formatPlayerName({ rnsName: 'alice.ron', address: '0xbd4b5c2e8a1f3b4d5e6f7a8b9c0d1e2f3a4b5c0d' }),
    ).toBe('alice.ron');
  });

  it('returns truncated address when no RNS name', () => {
    expect(
      formatPlayerName({ address: '0xbd4b5c2e8a1f3b4d5e6f7a8b9c0d1e2f3a4b5c0d' }),
    ).toBe('0xbd4b...5c0d');
  });

  it('returns empty string for null address', () => {
    expect(formatPlayerName({ address: '' })).toBe('');
  });

  it('returns empty string for null address even with RNS name', () => {
    expect(formatPlayerName({ rnsName: 'alice.ron', address: '' })).toBe('');
  });

  it('returns short address as-is when no RNS name', () => {
    expect(formatPlayerName({ address: '0x1234' })).toBe('0x1234');
  });

  it('falls back to address when rnsName is null', () => {
    expect(
      formatPlayerName({ rnsName: null, address: '0xbd4b5c2e8a1f3b4d5e6f7a8b9c0d1e2f3a4b5c0d' }),
    ).toBe('0xbd4b...5c0d');
  });

  it('falls back to address when rnsName is empty string', () => {
    expect(
      formatPlayerName({ rnsName: '', address: '0xbd4b5c2e8a1f3b4d5e6f7a8b9c0d1e2f3a4b5c0d' }),
    ).toBe('0xbd4b...5c0d');
  });

  it('validates RNS name format — must end with .ron', () => {
    expect(
      formatPlayerName({ rnsName: 'alice.eth', address: '0xbd4b5c2e8a1f3b4d5e6f7a8b9c0d1e2f3a4b5c0d' }),
    ).toBe('0xbd4b...5c0d');
  });
});
