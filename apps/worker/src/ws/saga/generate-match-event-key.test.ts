import { describe, expect, test } from 'vitest';
import { generateMatchEventKey } from './create-duel-saga-idempotency.js';

describe('generateMatchEventKey', () => {
  const alice = '0x1111111111111111111111111111111111111111' as const;
  const bob = '0x2222222222222222222222222222222222222222' as const;

  test('same addresses reversed produce the same key', () => {
    const a = generateMatchEventKey(alice, bob, 0, 1);
    const b = generateMatchEventKey(bob, alice, 0, 1);
    expect(a).toBe(b);
  });

  test('different gameType produces different key', () => {
    const a = generateMatchEventKey(alice, bob, 0, 1);
    const b = generateMatchEventKey(alice, bob, 1, 1);
    expect(a).not.toBe(b);
  });

  test('different tierId produces different key', () => {
    const a = generateMatchEventKey(alice, bob, 0, 1);
    const b = generateMatchEventKey(alice, bob, 0, 2);
    expect(a).not.toBe(b);
  });

  test('normalizes to lowercase', () => {
    const mixedCase = '0xAAAAaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' as const;
    const lowerCase = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' as const;
    const a = generateMatchEventKey(alice, mixedCase, 0, 1);
    const b = generateMatchEventKey(alice, lowerCase, 0, 1);
    expect(a).toBe(b);
  });

  test('key format matches expected pattern', () => {
    const key = generateMatchEventKey(alice, bob, 0, 1);
    expect(key).toMatch(/^match:0x[0-9a-f]{40}:0x[0-9a-f]{40}:\d+:\d+$/);
  });
});
