import { describe, it, expect } from 'vitest';
import {
  formatPlayerName,
  formatPlayerNameList,
  isValidRnsName,
  truncateAddress,
} from './format-player-name';

describe('truncateAddress', () => {
  it('truncates a standard Ethereum address with default length', () => {
    expect(truncateAddress('0xbd4b5c2e8a1f3b4d5e6f7a8b9c0d1e2f3a4b5c0d')).toBe(
      '0xbd4b...5c0d',
    );
  });

  it('truncates with custom front/back length', () => {
    expect(
      truncateAddress('0xbd4b5c2e8a1f3b4d5e6f7a8b9c0d1e2f3a4b5c0d', 4, 2),
    ).toBe('0xbd...0d');
  });

  it('returns short addresses as-is', () => {
    expect(truncateAddress('0x1234')).toBe('0x1234');
  });

  it('returns empty string for null or undefined', () => {
    expect(truncateAddress('')).toBe('');
    expect(truncateAddress(null as unknown as string)).toBe('');
  });
});

describe('isValidRnsName', () => {
  it('accepts valid .ron names', () => {
    expect(isValidRnsName('alice.ron')).toBe(true);
    expect(isValidRnsName('bob.ron')).toBe(true);
    expect(isValidRnsName('a.ron')).toBe(true);
  });

  it('accepts .ron.id cross-chain bridge domains', () => {
    expect(isValidRnsName('alice.ron.id')).toBe(true);
    expect(isValidRnsName('bob.ron.id')).toBe(true);
  });

  it('rejects non-.ron TLDs', () => {
    expect(isValidRnsName('alice.eth')).toBe(false);
    expect(isValidRnsName('alice.com')).toBe(false);
  });

  it('rejects empty or null-ish strings', () => {
    expect(isValidRnsName('')).toBe(false);
    expect(isValidRnsName('alice')).toBe(false);
    expect(isValidRnsName('.ron')).toBe(false);
  });
});

describe('formatPlayerName', () => {
  it('returns RNS name when provided', () => {
    expect(
      formatPlayerName({
        rnsName: 'alice.ron',
        address: '0xbd4b5c2e8a1f3b4d5e6f7a8b9c0d1e2f3a4b5c0d',
      }),
    ).toBe('alice.ron');
  });

  it('returns truncated address when no RNS name', () => {
    expect(
      formatPlayerName({
        address: '0xbd4b5c2e8a1f3b4d5e6f7a8b9c0d1e2f3a4b5c0d',
      }),
    ).toBe('0xbd4b...5c0d');
  });

  it('returns empty string for null address', () => {
    expect(formatPlayerName({ address: '' })).toBe('');
  });

  it('returns empty string for null address even with RNS name', () => {
    expect(
      formatPlayerName({ rnsName: 'alice.ron', address: '' }),
    ).toBe('');
  });

  it('returns short address as-is when no RNS name', () => {
    expect(formatPlayerName({ address: '0x1234' })).toBe('0x1234');
  });

  it('falls back to address when rnsName is null', () => {
    expect(
      formatPlayerName({
        rnsName: null,
        address: '0xbd4b5c2e8a1f3b4d5e6f7a8b9c0d1e2f3a4b5c0d',
      }),
    ).toBe('0xbd4b...5c0d');
  });

  it('falls back to address when rnsName is empty string', () => {
    expect(
      formatPlayerName({
        rnsName: '',
        address: '0xbd4b5c2e8a1f3b4d5e6f7a8b9c0d1e2f3a4b5c0d',
      }),
    ).toBe('0xbd4b...5c0d');
  });

  it('validates RNS name format — must end with .ron', () => {
    expect(
      formatPlayerName({
        rnsName: 'alice.eth',
        address: '0xbd4b5c2e8a1f3b4d5e6f7a8b9c0d1e2f3a4b5c0d',
      }),
    ).toBe('0xbd4b...5c0d');
  });

  it('accepts .ron.id cross-chain bridge domains', () => {
    expect(
      formatPlayerName({
        rnsName: 'alice.ron.id',
        address: '0xbd4b5c2e8a1f3b4d5e6f7a8b9c0d1e2f3a4b5c0d',
      }),
    ).toBe('alice.ron.id');
  });

  it('respects custom truncationFront and truncationBack', () => {
    expect(
      formatPlayerName(
        { address: '0xbd4b5c2e8a1f3b4d5e6f7a8b9c0d1e2f3a4b5c0d' },
        { truncationFront: 4, truncationBack: 2 },
      ),
    ).toBe('0xbd...0d');
  });
});

describe('formatPlayerNameList', () => {
  it('formats an array of players', () => {
    const players: { rnsName?: string | null; address: string }[] = [
      {
        rnsName: 'alice.ron',
        address: '0xbd4b5c2e8a1f3b4d5e6f7a8b9c0d1e2f3a4b5c0d',
      },
      { address: '0x11115c2e8a1f3b4d5e6f7a8b9c0d1e2f3a4b5c22' },
    ];
    const result = formatPlayerNameList(players);
    expect(result).toEqual(['alice.ron', '0x1111...5c22']);
  });

  it('applies truncation options to all players', () => {
    const players: { address: string }[] = [
      { address: '0xbd4b5c2e8a1f3b4d5e6f7a8b9c0d1e2f3a4b5c0d' },
    ];
    const result = formatPlayerNameList(players, {
      truncationFront: 4,
      truncationBack: 2,
    });
    expect(result).toEqual(['0xbd...0d']);
  });
});
