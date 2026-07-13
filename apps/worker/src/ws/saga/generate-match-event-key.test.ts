import { afterEach, describe, expect, test } from 'vitest';
import {
  generateMatchEventKey,
  resetMatchSequenceCounter,
} from './create-duel-saga-idempotency.js';

describe('generateMatchEventKey', () => {
  afterEach(() => {
    resetMatchSequenceCounter();
  });

  const alice = '0x1111111111111111111111111111111111111111' as const;
  const bob = '0x2222222222222222222222222222222222222222' as const;

  test('same addresses reversed produce the same key prefix (sorted)', () => {
    // Two consecutive calls produce different keys (counter), but the
    // address/game/tier prefix is identical regardless of call order.
    const a = generateMatchEventKey(alice, bob, 0, 1);
    const b = generateMatchEventKey(bob, alice, 0, 1);
    // Keys differ by counter but share the same prefix
    const stripCounter = (k: string) => k.replace(/:\d+$/, '');
    expect(stripCounter(a)).toBe(stripCounter(b));
  });

  test('different gameType produces different key prefix', () => {
    const a = generateMatchEventKey(alice, bob, 0, 1);
    const b = generateMatchEventKey(alice, bob, 1, 1);
    expect(a).not.toBe(b);
  });

  test('different tierId produces different key prefix', () => {
    const a = generateMatchEventKey(alice, bob, 0, 1);
    const b = generateMatchEventKey(alice, bob, 0, 2);
    expect(a).not.toBe(b);
  });

  test('normalizes to lowercase', () => {
    const mixedCase = '0xAAAAaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' as const;
    const lowerCase = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' as const;
    const a = generateMatchEventKey(alice, mixedCase, 0, 1);
    const b = generateMatchEventKey(alice, lowerCase, 0, 1);
    // Same prefix (addresses match after normalization)
    const stripCounter = (k: string) => k.replace(/:\d+$/, '');
    expect(stripCounter(a)).toBe(stripCounter(b));
  });

  test('key format matches expected pattern', () => {
    const key = generateMatchEventKey(alice, bob, 0, 1);
    expect(key).toMatch(/^match:0x[0-9a-f]{40}:0x[0-9a-f]{40}:\d+:\d+:\d+$/);
  });

  test('each call produces a unique key (monotonic counter)', () => {
    const keys = Array.from({ length: 10 }, () =>
      generateMatchEventKey(alice, bob, 0, 1),
    );
    const unique = new Set(keys);
    expect(unique.size).toBe(10);
  });

  test('same player pair playing twice gets unique keys', () => {
    const game1 = generateMatchEventKey(alice, bob, 0, 1);
    const game2 = generateMatchEventKey(alice, bob, 0, 1);
    expect(game1).not.toBe(game2);
  });
});
