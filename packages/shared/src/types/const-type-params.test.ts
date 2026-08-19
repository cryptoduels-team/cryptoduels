import { describe, expect, expectTypeOf, it } from 'vitest';
import {
  type ConstKeys,
  type ConstValues,
  constTuple,
  makeConst,
  type Prettify,
} from './const-type-params.js';

describe('const type parameters', () => {
  describe('makeConst', () => {
    it('preserves string literals with <const T>', () => {
      const result = makeConst(['pending', 'settled', 'cancelled']);
      expect(result).toEqual(['pending', 'settled', 'cancelled']);
      expectTypeOf(result).toEqualTypeOf<readonly ['pending', 'settled', 'cancelled']>();
    });

    it('preserves numeric literals with <const T>', () => {
      const result = makeConst([1, 2, 3]);
      expect(result).toEqual([1, 2, 3]);
      expectTypeOf(result).toEqualTypeOf<readonly [1, 2, 3]>();
    });

    it('preserves mixed literal types', () => {
      const result = makeConst(['vrf', 42, true] as const);
      expect(result).toEqual(['vrf', 42, true]);
      expectTypeOf(result).toEqualTypeOf<readonly ['vrf', 42, true]>();
    });
  });

  describe('constTuple', () => {
    it('creates a readonly tuple preserving literal order', () => {
      const result = constTuple('coin_flip', 'dice', 'higher_lower');
      expect(result).toEqual(['coin_flip', 'dice', 'higher_lower']);
      expectTypeOf(result).toEqualTypeOf<readonly ['coin_flip', 'dice', 'higher_lower']>();
    });
  });

  describe('ConstValues<T>', () => {
    it('extracts literal union from a const array', () => {
      const gameTypes = ['coin_flip', 'dice', 'higher_lower'] as const;
      type Values = ConstValues<typeof gameTypes>;
      expectTypeOf<Values>().toEqualTypeOf<'coin_flip' | 'dice' | 'higher_lower'>();
    });
  });

  describe('ConstKeys<T>', () => {
    it('extracts literal keys from a const object', () => {
      const config = { vrf: 1, skill: 2, hybrid: 3 } as const;
      type Keys = ConstKeys<typeof config>;
      expectTypeOf<Keys>().toEqualTypeOf<'vrf' | 'skill' | 'hybrid'>();
    });
  });

  describe('Prettify<T>', () => {
    it('flattens intersection types for readability', () => {
      type A = { a: string };
      type B = { b: number };
      type Flat = Prettify<A & B>;
      expectTypeOf<Flat>().toEqualTypeOf<{ a: string; b: number }>();
    });
  });
});
