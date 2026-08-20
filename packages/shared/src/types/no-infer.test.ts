import { describe, expect, expectTypeOf, it } from 'vitest';
import { type NoInfer, withDefault } from './no-infer.js';

describe('NoInfer', () => {
  describe('NoInfer<T> type', () => {
    it('is assignable to its base type', () => {
      type T = NoInfer<string>;
      expectTypeOf<T>().toEqualTypeOf<string>();
    });

    it('works with complex types', () => {
      type T = NoInfer<{ a: string; b: number }>;
      expectTypeOf<T>().toEqualTypeOf<{ a: string; b: number }>();
    });
  });

  describe('withDefault', () => {
    it('returns value when defined', () => {
      // @ts-expect-error — withDefault constrains T to value's type (literal "hello"), so fallback "world" is invalid
      const result = withDefault('hello', 'world');
      expect(result).toBe('hello');
      expectTypeOf(result).toEqualTypeOf<string>();
    });

    it('returns fallback when value is undefined', () => {
      const result = withDefault(undefined, 'fallback');
      expect(result).toBe('fallback');
      // @ts-expect-error — NoInfer constrains T to value's type; undefined forces fallback match
      expectTypeOf(result).toEqualTypeOf<string>();
    });

    it('T is inferred only from value, not from fallback', () => {
      // If NoInfer didn't work, T would be inferred as string | number
      // and the return type would be string | number. With NoInfer,
      // T is inferred only from `value`, so fallback must match T.
      // @ts-expect-error — T is narrowed to "hello", so "world" is invalid as fallback
      const result = withDefault('hello', 'world');
      expectTypeOf(result).toEqualTypeOf<string>();
    });

    it('works with bigint amounts', () => {
      // @ts-expect-error — withDefault constrains T to value's type (literal 100n), so fallback 50n is invalid
      const result = withDefault(100n, 50n);
      expect(result).toBe(100n);
      expectTypeOf(result).toEqualTypeOf<bigint>();
    });

    it('returns fallback type when value is undefined', () => {
      const result = withDefault<bigint>(undefined, 50n);
      expect(result).toBe(50n);
      expectTypeOf(result).toEqualTypeOf<bigint>();
    });
  });
});
