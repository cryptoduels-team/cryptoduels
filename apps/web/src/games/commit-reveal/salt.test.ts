import { describe, expect, it } from 'vitest';
import { clearAllSalts, clearSalt, generateSalt, loadSalt, saveSalt } from './salt.js';

describe('generateSalt', () => {
  it('returns a 0x-prefixed hex string of 66 chars (0x + 64 hex digits)', () => {
    const salt = generateSalt();
    expect(salt.startsWith('0x')).toBe(true);
    expect(salt.length).toBe(66);
    // Verify all chars are valid hex
    expect(/^[a-f0-9]+$/i.test(salt.slice(2))).toBe(true);
  });

  it('returns 32 bytes worth of entropy', () => {
    const salt = generateSalt();
    // 64 hex chars = 32 bytes
    expect(salt.slice(2).length).toBe(64);
  });

  it('produces unique salts on each call', () => {
    const salts = new Set<string>();
    for (let i = 0; i < 100; i++) {
      salts.add(generateSalt());
    }
    // All 100 should be unique
    expect(salts.size).toBe(100);
  });

  it('never produces empty salt', () => {
    for (let i = 0; i < 100; i++) {
      expect(generateSalt()).not.toBe('0x');
      expect(generateSalt()).not.toBe(
        '0x0000000000000000000000000000000000000000000000000000000000000000',
      );
    }
  });
});

describe('saveSalt / loadSalt / clearSalt', () => {
  it('saves and loads a salt by duelId', () => {
    const duelId = '123';
    const salt = generateSalt();

    saveSalt(duelId, salt);
    expect(loadSalt(duelId)).toBe(salt);
  });

  it('returns null for non-existent duelId', () => {
    expect(loadSalt('nonexistent')).toBeNull();
  });

  it('clears a salt', () => {
    const duelId = '456';
    const salt = generateSalt();

    saveSalt(duelId, salt);
    expect(loadSalt(duelId)).toBe(salt);

    clearSalt(duelId);
    expect(loadSalt(duelId)).toBeNull();
  });

  it('clearAllSalts removes all cr-salt entries', () => {
    saveSalt('a', '0xaaa');
    saveSalt('b', '0xbbb');
    saveSalt('c', '0xccc');

    clearAllSalts();

    expect(loadSalt('a')).toBeNull();
    expect(loadSalt('b')).toBeNull();
    expect(loadSalt('c')).toBeNull();
  });

  it('does not affect non-cr-salt entries', () => {
    if (typeof localStorage === 'undefined') return;

    // Save a non-crypto-duel key
    localStorage.setItem('other-key', 'value');

    saveSalt('test', '0x123');
    clearAllSalts();

    expect(localStorage.getItem('other-key')).toBe('value');
  });

  it('handles special characters in duelId', () => {
    const duelId = 'abc-def-123';
    const salt = generateSalt();

    saveSalt(duelId, salt);
    expect(loadSalt(duelId)).toBe(salt);

    clearSalt(duelId);
    expect(loadSalt(duelId)).toBeNull();
  });
});
