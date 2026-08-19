import { describe, expect, expectTypeOf, it } from 'vitest';
import type { ElementType, Params, UnwrapPromise } from './conditional.js';

describe('ElementType', () => {
  it('extracts element type from array', () => {
    type Result = ElementType<string[]>;
    expectTypeOf<Result>().toEqualTypeOf<string>();
  });

  it('returns never for non-array', () => {
    type Result = ElementType<number>;
    expectTypeOf<Result>().toEqualTypeOf<never>();
  });
});

describe('UnwrapPromise', () => {
  it('unwraps a Promise', () => {
    type Result = UnwrapPromise<Promise<number>>;
    expectTypeOf<Result>().toEqualTypeOf<number>();
  });

  it('returns the same type for non-Promise', () => {
    type Result = UnwrapPromise<string>;
    expectTypeOf<Result>().toEqualTypeOf<string>();
  });
});

describe('Params', () => {
  it('extracts parameter types from a function', () => {
    type Fn = (a: string, b: number) => boolean;
    type Result = Params<Fn>;
    expectTypeOf<Result>().toEqualTypeOf<[string, number]>();
  });

  it('returns never for non-function', () => {
    // @ts-expect-error — Params<T> constrains T to functions; string is invalid
    type Result = Params<string>;
    expectTypeOf<Result>().toEqualTypeOf<never>();
  });
});
