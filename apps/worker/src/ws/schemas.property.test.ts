/**
 * Property-based invariant tests for `ClientMessageSchema` — executable §1.1-1.5
 * of `docs/SCHEMAS-CONSTITUTION.md`. Uses `fast-check` 4.7 with shrinking.
 *
 * Properties covered (5 of 7 — remaining 2 live in normalize-address.property.test.ts):
 *   INV-DiscriminatedRouting — every valid type discriminates to its schema with no ambiguity.
 *   INV-NoThrowSafeParse     — safeParse never throws for arbitrary unknown input.
 *   INV-StripsExtraKeys      — extra keys disappear from result.data on success.
 *   INV-RejectUnknownType    — unknown type fields produce success:false.
 *   INV-BoundaryConstraints  — tier, gameType, length and enum boundaries are inclusive.
 */

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { ClientMessageSchema } from './schemas.js';

// ─── Known type literals (must mirror schemas.ts ClientMessageSchema branches) ─

const KNOWN_TYPES = [
  'auth:siwe',
  'queue:join',
  'queue:leave',
  'duel:choose',
  'ack',
  'ping',
  'chess:move',
  'chess:resign',
  'chess:draw_offer',
  'chess:draw_accept',
] as const;

type KnownType = (typeof KNOWN_TYPES)[number];

// ─── Arbitrary builders — one valid input per branch ───────────────────────

const duelIdArb = fc
  .string({ minLength: 1, maxLength: 78 })
  .filter((s) => s.length >= 1 && s.length <= 78);

const correlationIdArb = fc
  .string({ minLength: 1, maxLength: 64 })
  .filter((s) => s.length >= 1 && s.length <= 64);

function buildValidInput(type: KnownType): fc.Arbitrary<unknown> {
  switch (type) {
    case 'auth:siwe':
      return fc.record({
        type: fc.constant('auth:siwe'),
        payload: fc.record({
          message: fc.string({ minLength: 1, maxLength: 2048 }).filter((s) => s.length >= 1),
          signature: fc.string({ minLength: 1, maxLength: 256 }).filter((s) => s.length >= 1),
        }),
      });
    case 'queue:join':
      return fc.record({
        type: fc.constant('queue:join'),
        payload: fc.record({
          tier: fc.integer({ min: 1, max: 6 }),
          gameType: fc.option(fc.integer({ min: 0, max: 4 }), { nil: undefined }),
        }),
      });
    case 'queue:leave':
      return fc.record({ type: fc.constant('queue:leave') });
    case 'duel:choose':
      return fc.record({
        type: fc.constant('duel:choose'),
        requestId: correlationIdArb,
        payload: fc.record({
          duelId: duelIdArb,
          choice: fc.constantFrom('CARA', 'CRUZ'),
          timestamp: fc.integer({ min: 1, max: Number.MAX_SAFE_INTEGER }),
        }),
      });
    case 'ack':
      return fc.record({ type: fc.constant('ack'), correlationId: correlationIdArb });
    case 'ping':
      return fc.record({ type: fc.constant('ping') });
    case 'chess:move':
      return fc.record({
        type: fc.constant('chess:move'),
        payload: fc.record({
          duelId: duelIdArb,
          move: fc.string({ minLength: 2, maxLength: 10 }).filter((s) => s.length >= 2),
          fen: fc.string({ minLength: 10, maxLength: 100 }).filter((s) => s.length >= 10),
        }),
      });
    case 'chess:resign':
    case 'chess:draw_offer':
    case 'chess:draw_accept':
      return fc.record({
        type: fc.constant(type),
        payload: fc.record({ duelId: duelIdArb }),
      });
  }
}

// ─── INV-DiscriminatedRouting ──────────────────────────────────────────────
// Constitution §1.1 — every valid input for a known type discriminates to that
// schema's variant. result.data.type matches the input.type without ambiguity.

describe('INV-DiscriminatedRouting — every known type discriminates correctly', () => {
  it('all 10 known types parse and preserve the discriminator field', async () => {
    await fc.assert(
      fc.asyncProperty(fc.constantFrom(...KNOWN_TYPES), async (type) => {
        await fc.assert(
          fc.asyncProperty(buildValidInput(type), async (input) => {
            const result = ClientMessageSchema.safeParse(input);
            // Ground truth: a well-formed input for a known branch parses, and
            // the discriminator survives the parse. A regression that swapped
            // branches or dropped a literal would break this exact equality.
            expect(result.success).toBe(true);
            if (result.success) expect(result.data.type).toBe(type);
          }),
          { numRuns: 5 },
        );
      }),
      { numRuns: 25 },
    );
  });
});

// ─── INV-NoThrowSafeParse ──────────────────────────────────────────────────
// Constitution §1.2 — safeParse must NEVER throw for arbitrary unknown input.
// A throw here would crash the WS handler under adversarial flood.

describe('INV-NoThrowSafeParse — safeParse handles arbitrary unknown without throwing', () => {
  it('arbitrary primitives, arrays, objects, null, undefined → never throws', () => {
    fc.assert(
      fc.property(fc.anything(), (input) => {
        // anything() covers strings, numbers, booleans, null, undefined,
        // arrays, plain objects, mixed nesting. The contract is binary:
        // safeParse returns a discriminated union, never a thrown error.
        const result = ClientMessageSchema.safeParse(input);
        expect(typeof result.success).toBe('boolean');
        if (result.success) {
          expect(result.data).toBeDefined();
        } else {
          expect(result.error).toBeDefined();
        }
      }),
      { numRuns: 100 },
    );
  });
});

// ─── INV-StripsExtraKeys ───────────────────────────────────────────────────
// Constitution §1.3 — z.object default strip behavior removes extra keys.
// Defense vs payload smuggling: a client cannot inject keys that flow to the
// handler. A regression to passthrough or looseObject would break this.

describe('INV-StripsExtraKeys — extra keys are stripped from result.data', () => {
  it('valid input with extra top-level keys → success and extras absent', () => {
    fc.assert(
      fc.property(
        fc.record({
          extraKey: fc.string({ minLength: 1, maxLength: 20 }).filter(
            (s) => !['type', 'payload', 'requestId', 'correlationId'].includes(s),
          ),
          extraValue: fc.anything(),
        }),
        ({ extraKey, extraValue }) => {
          const input = { type: 'ping', [extraKey]: extraValue };
          const result = ClientMessageSchema.safeParse(input);
          expect(result.success).toBe(true);
          if (result.success) {
            // Strict assertion: the extra key MUST NOT appear in the output.
            // A regression that switched to looseObject/passthrough would leak it.
            expect(extraKey in result.data).toBe(false);
          }
        },
      ),
      { numRuns: 50 },
    );
  });
});

// ─── INV-RejectUnknownType ─────────────────────────────────────────────────
// Constitution §1.4 — type fields not in KNOWN_TYPES must fail. A laxer match
// (regex, prefix) would let a malicious client smuggle through admin-like types.

describe('INV-RejectUnknownType — unknown type strings always fail', () => {
  it('arbitrary string not in KNOWN_TYPES → success:false', () => {
    fc.assert(
      fc.property(
        fc
          .string({ minLength: 1, maxLength: 50 })
          .filter((s) => !(KNOWN_TYPES as readonly string[]).includes(s)),
        (unknownType) => {
          const result = ClientMessageSchema.safeParse({ type: unknownType });
          // Strict reject — the discriminator is a literal-only match. Any
          // string that is not one of the 10 registered types must fail.
          expect(result.success).toBe(false);
        },
      ),
      { numRuns: 50 },
    );
  });

  it('non-object inputs (string, number, null, array) → success:false', () => {
    fc.assert(
      fc.property(
        fc.oneof(
          fc.string(),
          fc.integer(),
          fc.constant(null),
          fc.array(fc.anything()),
          fc.boolean(),
        ),
        (input) => {
          const result = ClientMessageSchema.safeParse(input);
          expect(result.success).toBe(false);
        },
      ),
      { numRuns: 50 },
    );
  });
});

// ─── INV-BoundaryConstraints ───────────────────────────────────────────────
// Constitution §1.5 — declared min/max are inclusive on the valid side and
// exclusive on the invalid side. A mutation `>=` ↔ `>` here would silently
// admit out-of-range values and crash matchmaking downstream.

describe('INV-BoundaryConstraints — tier, gameType, lengths, enums are inclusive', () => {
  it('tier ∈ [1, 6] inclusive, < 1 or > 6 rejected', () => {
    fc.assert(
      fc.property(fc.integer({ min: -100, max: 100 }), (tier) => {
        const result = ClientMessageSchema.safeParse({ type: 'queue:join', payload: { tier } });
        // Truth table: only 1..6 inclusive parses.
        const expectSuccess = tier >= 1 && tier <= 6 && Number.isInteger(tier);
        expect(result.success).toBe(expectSuccess);
      }),
      { numRuns: 50 },
    );
  });

  it('gameType ∈ [0, 4] inclusive when present, < 0 or > 4 rejected', () => {
    fc.assert(
      fc.property(fc.integer({ min: -50, max: 50 }), (gameType) => {
        const result = ClientMessageSchema.safeParse({
          type: 'queue:join',
          payload: { tier: 1, gameType },
        });
        const expectSuccess = gameType >= 0 && gameType <= 4 && Number.isInteger(gameType);
        expect(result.success).toBe(expectSuccess);
      }),
      { numRuns: 50 },
    );
  });

  it('duelId.length ∈ [1, 78] inclusive (uint256 decimal max)', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 100 }), (len) => {
        const duelId = 'x'.repeat(len);
        const result = ClientMessageSchema.safeParse({
          type: 'chess:resign',
          payload: { duelId },
        });
        const expectSuccess = len >= 1 && len <= 78;
        expect(result.success).toBe(expectSuccess);
      }),
      { numRuns: 30 },
    );
  });

  it('signature.length ∈ [1, 256] inclusive', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 300 }), (len) => {
        const signature = 'x'.repeat(len);
        const result = ClientMessageSchema.safeParse({
          type: 'auth:siwe',
          payload: { message: 'm', signature },
        });
        const expectSuccess = len >= 1 && len <= 256;
        expect(result.success).toBe(expectSuccess);
      }),
      { numRuns: 30 },
    );
  });

  it('duel:choose.choice ∈ {CARA, CRUZ} only', () => {
    fc.assert(
      fc.property(
        fc.oneof(
          fc.constant('CARA'),
          fc.constant('CRUZ'),
          fc.constant('HEADS'),
          fc.constant('TAILS'),
          fc.string({ minLength: 1, maxLength: 10 }),
        ),
        (choice) => {
          const result = ClientMessageSchema.safeParse({
            type: 'duel:choose',
            requestId: 'r',
            payload: { duelId: 'd', choice, timestamp: 1 },
          });
          const expectSuccess = choice === 'CARA' || choice === 'CRUZ';
          expect(result.success).toBe(expectSuccess);
        },
      ),
      { numRuns: 30 },
    );
  });
});
