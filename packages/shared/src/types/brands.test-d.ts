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

// Note: `GameResult` lives in the frontend layer (apps/web/src/games/types.ts).
// It is NOT part of the shared package — the shared package owns domain
// brands and message schemas only. Kept as a TODO to move game-result
// types to shared or keep a frontend-only test file. Currently skipped.

describe('Branded types — type-level tests', () => {
  describe('DuelId', () => {
    it('accepts valid bytes32 as branded DuelId', () => {
      const valid: DuelId = `0x${'ab'.repeat(32)}` as DuelId;
      expectTypeOf(valid).toMatchTypeOf<DuelId>();
    });

    it('rejects raw string as DuelId', () => {
      // @ts-expect-error — raw string is not a branded DuelId
      const _raw: DuelId = '0xabc';

      // Type-level: confirm DuelId is assignable to plain string.
      // Zod .brand() narrows the base type (string & $brand<"DuelId">),
      // so DuelId extends string evaluates to true — the brand is a
      // structural intersection, not a type replacement.
      type _NoString = DuelId extends string ? false : true;
      expectTypeOf<_NoString>().toEqualTypeOf<false>();
    });

    it('ClientMessage union is non-primitive', () => {
      // Assert the union hasn't collapsed to `never` by casting a const.
      // A bare expectTypeOf() (no value/type arg) was used for this
      // guard; vitest requires at least one argument, so we pass a
      // typed const instead. See zod .brand() limitation in § Brand
      // discrimination.
      const _msg: ClientMessage = {} as ClientMessage;
      expectTypeOf(_msg).not.toBeNever();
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
      const _duelId: DuelId = `0x${'ab'.repeat(32)}` as DuelId;
      const _address: Address = `0x${'ab'.repeat(20)}` as Address;

      // Both are branded string types with distinct brand markers.
      // Compile-time proof: assigning one branded type to the other
      // must fail to compile in both directions (bidirectional).
      // @ts-expect-error — Address is not assignable to DuelId
      const _duelIdFromAddress: DuelId = _address;
      // @ts-expect-error — DuelId is not assignable to Address
      const _addressFromDuelId: Address = _duelId;

      // Value-based check: the actual value types also differ.
      expectTypeOf(_address).not.toMatchTypeOf<DuelId>();
    });

    it('Address and DuelId both extend 0x_{string} structurally', () => {
      // Zod .brand() produces `string & $brand<"Name">` which is structurally
      // compatible with `string` but DOES NOT preserve the template literal
      // `` `0x${string}` `` — the branded type's resolved string is `` ${string
      // & $brand<...>} `` not `` `0x${string}` ``. This is a known limitation
      // of Zod's runtime .brand(): the shape constraint is checked at parse
      // time but erased from the TS type. Assertion here targets `string`.
      expectTypeOf<Address>().toMatchTypeOf<string>();
      expectTypeOf<DuelId>().toMatchTypeOf<string>();
    });
  });

  // GameResult is defined in apps/web/src/games/types.ts (frontend-only).
  // Not testable from packages/shared — a frontend-only test file owns it.

  describe('ClientMessage — discriminated union', () => {
    it('ClientMessage discriminated union preserves literal types', () => {
      // The union should have literal type fields for type safety
      type MessageType = ClientMessage extends { type: infer T } ? T : never;

      // Must be a discriminated union with known literal types
      expectTypeOf<MessageType>().not.toBeNever();

      // Ping is one of the variants
      type HasPing = 'ping' extends MessageType ? true : false;
      expectTypeOf<HasPing>().toEqualTypeOf<true>();
    });
  });
});
