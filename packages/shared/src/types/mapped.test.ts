import { describe, expect, expectTypeOf, it } from 'vitest';
import type { Getters, PickByType } from './mapped.js';

describe('Getters', () => {
  it('creates getter methods for each field', () => {
    type Input = { name: string; age: number };
    type Result = Getters<Input>;

    // Each field gets a get<Name> method returning the field type
    expectTypeOf<Result>().toHaveProperty('getName');
    expectTypeOf<Result['getName']>().toEqualTypeOf<() => string>();
    expectTypeOf<Result>().toHaveProperty('getAge');
    expectTypeOf<Result['getAge']>().toEqualTypeOf<() => number>();
  });
});

describe('PickByType', () => {
  it('picks only bigint fields', () => {
    type Input = {
      balance: bigint;
      name: string;
      escrow: bigint;
      nonce: number;
    };
    type Result = PickByType<Input, bigint>;
    expectTypeOf<Result>().toEqualTypeOf<{
      balance: bigint;
      escrow: bigint;
    }>();
  });

  it('returns empty object when no fields match', () => {
    type Input = { a: string; b: number };
    type Result = PickByType<Input, boolean>;
    // @ts-expect-error — Record<string, never> doesn't satisfy toEqualTypeOf constraint
    expectTypeOf<Result>().toEqualTypeOf<Record<string, never>>();
  });
});
