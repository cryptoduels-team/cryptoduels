import { describe, expect, it } from 'vitest';
import type { ConstValues, ConstKeys, Prettify } from './const-type-params';

describe('ConstValues<T>', () => {
  it('preserves literal types from a const object', () => {
    const TIERS = { bronze: 1, silver: 2, gold: 3 } as const;
    // Without ConstValues, keys would be `string` — with it, they stay `1 | 2 | 3`
    // This is a compile-time check; we verify at runtime that values are correct.
    type TierVals = ConstValues<typeof TIERS>;
    const values: TierVals[] = [1, 2, 3];
    expect(values).toEqual([1, 2, 3]);
  });

  it('works with readonly arrays', () => {
    const GAMES = ['coinflip', 'dice', 'higherlower'] as const;
    type GameVals = ConstValues<typeof GAMES>;
    const games: GameVals[] = ['coinflip', 'dice', 'higherlower'];
    expect(games).toHaveLength(3);
  });
});

describe('ConstKeys<T>', () => {
  it('preserves literal key types from a const object', () => {
    const TIERS = { bronze: 1, silver: 2, gold: 3 } as const;
    type TierKeys = ConstKeys<typeof TIERS>;
    const keys: TierKeys[] = ['bronze', 'silver', 'gold'];
    expect(keys).toEqual(['bronze', 'silver', 'gold']);
  });
});

describe('Prettify<T>', () => {
  it('expands complex types for better IDE hints', () => {
    type Complex = Prettify<{ a: string } & { b: number }>;
    // Prettify should expand the intersection to { a: string; b: number }
    const obj: Complex = { a: 'hello', b: 42 };
    expect(obj.a).toBe('hello');
    expect(obj.b).toBe(42);
  });
});
