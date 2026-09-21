/**
 * Type-level tests for branded domain types.
 *
 * Verifies that branded types reject raw strings at the type level,
 * ensuring nominal typing is enforced by the compiler.
 *
 * Uses vitest's expectTypeOf for compile-time type assertions.
 */

import { describe, expectTypeOf, it } from 'vitest';
import type { Address, Amount, DuelId } from './brands.js';
import type { ClientMessage } from './message.js';
import type { GameResult } from './result.js';

describe('Branded types — type-level tests', () => {
  describe('DuelId', () => {
    it('accepts valid bytes32 as branded DuelId', () => {
      const valid: DuelId = `0x${'ab'.repeat(32)}` as DuelId;
      expectTypeOf(valid).toMatchTypeOf<DuelId>();
    });

    it('rejects raw string as DuelId', () => {
      // @ts-expect-error — raw string is not a branded DuelId
      const invalid: DuelId = '0xabc';
      expectTypeOf(invalid).not.toMatchTypeOf<DuelId>();
    });

    it('rejects plain string literal as DuelId', () => {
      // @ts-expect-error — string is structurally compatible but not branded
      const _s: DuelId = 'not-a-duel-id';
    });
  });

  describe('Address', () => {
    it('accepts valid 40-hex char as branded Address', () => {
      const valid: Address = `0x${'ab'.repeat(20)}` as Address;
      expectTypeOf(valid).toMatchTypeOf<Address>();
    });

    it('rejects raw string as Address', () => {
      // @ts-expect-error — raw string is not a branded Address
      const _invalid: Address = '0xshort';
    });

    it('rejects non-hex string as Address', () => {
      // @ts-expect-error — even if it looks like an address, it is not branded
      const _invalid: Address = '0xZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZ';
    });
  });

  describe('Amount', () => {
    it('accepts bigint as branded Amount', () => {
      const valid: Amount = 100n as Amount;
      expectTypeOf(valid).toMatchTypeOf<Amount>();
    });

    it('rejects number as Amount', () => {
      // @ts-expect-error — number is not bigint
      const _invalid: Amount = 100;
    });

    it('rejects string as Amount', () => {
      // @ts-expect-error — string is not bigint
      const _invalid: Amount = '100';
    });
  });

  describe('Brand discrimination', () => {
    it('DuelId and Address are not interchangeable', () => {
      const duelId: DuelId = `0x${'ab'.repeat(32)}` as DuelId;
      const _address: Address = `0x${'ab'.repeat(20)}` as Address;

      // @ts-expect-error — DuelId is not Address despite both being 0x${string}
      expectTypeOf(duelId).not.toMatchTypeOf<Address>();
    });

    it('Address and DuelId both extend 0x_{string} structurally', () => {
      // Both branded types are assignable to their base template literal
      expectTypeOf<Address>().toMatchTypeOf<`0x${string}`>();
      expectTypeOf<DuelId>().toMatchTypeOf<`0x${string}`>();
    });
  });

  describe('GameResult — discriminated union', () => {
    it('GameResult discriminated union preserves variant types', () => {
      // The union should preserve each variant's type
      expectTypeOf<GameResult>().not.toBeNever();

      // Each variant should have a distinct 'kind'
      type Variants = GameResult['kind'];
      expectTypeOf<Variants>().not.toBeNever();
    });
  });

  describe('ClientMessage — discriminated union', () => {
    it('ClientMessage discriminated union preserves literal types', () => {
      // The union should have literal type fields for type safety
      type MessageType = ClientMessage extends { type: infer T } ? T : never;

      // Must be a discriminated union with known literal types
      expectTypeOf<MessageType>().not.toBeNever();

      // Ping is one of the variants
      type HasPing = 'ping' extends MessageType ? true : false;
      expectTypeOf<HasPing>().toBeLiteral<true>();
    });
  });
});
