/**
 * Property-based tests for ClientMessageSchema (5 of 7 INV-X — see DUELS-style
 * `docs/constitutions/SCHEMAS-CONSTITUTION.md` §1.1-1.5). Remaining 2 in normalize-address.
 */

import { TIERS } from '@cryptoduels/shared/constants/tiers';
import { SKILL_GAME_TYPES } from '@cryptoduels/shared/types/duel';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { ClientMessageSchema } from './schemas.js';

// ─── Drift guards — fail at import if SUT grows without test update ────────
const KNOWN_TYPES = [
  'auth:siwe',
  'queue:join',
  'queue:leave',
  'queue:bot_accepted',
  'duel:choose',
  'ack',
  'ping',
  'chess:move',
  'chess:resign',
  'chess:draw_offer',
  'chess:draw_accept',
  'pong:paddle_input',
  'pong:resign',
  'settle:report',
  'settle:reset',
  'commit:submit',
  'reveal:submit',
] as const;

type KnownType = (typeof KNOWN_TYPES)[number];

if (KNOWN_TYPES.length !== ClientMessageSchema.options.length) {
  throw new Error(
    `KNOWN_TYPES drift: ${KNOWN_TYPES.length} test types vs ${ClientMessageSchema.options.length} schema variants. Update KNOWN_TYPES.`,
  );
}

// Bounds derived from shared constants (no magic numbers in the test).
const TIER_MIN = Math.min(...TIERS.map((t) => t.id));
const TIER_MAX = Math.max(...TIERS.map((t) => t.id));
/** Skill-game preselection set — instant games are never chosen by the player. */
const SKILL_GAME_TYPE_VALUES = SKILL_GAME_TYPES as unknown as number[];

// ─── Arbitrary builders — one valid input per branch ───────────────────────

/** Generates a valid decimal digit string (1-78 chars) for uint256 BigInt fields. */
const duelIdArb = fc
  .integer({ min: 0, max: 10 })
  .chain((n) => fc.constant(String(n)))
  .map((s) => s);
// CorrelationId accepts a UUID (hyphens optional) or a ULID — generate valid
// hex UUIDs without hyphens (32 hex chars), always in-contract.
const correlationIdArb = fc
  .array(fc.constantFrom(...'0123456789abcdef'.split('')), { minLength: 32, maxLength: 32 })
  .map((arr) => arr.join(''));

function buildValidInput(type: KnownType): fc.Arbitrary<unknown> {
  switch (type) {
    case 'auth:siwe':
      return fc.record({
        type: fc.constant('auth:siwe'),
        payload: fc.record({
          message: fc.string({ minLength: 1, maxLength: 2048 }),
          signature: fc.string({ minLength: 1, maxLength: 256 }),
        }),
      });
    case 'queue:join':
      // Three branches: gameType present (skill only) / explicit undefined / key omitted.
      return fc.oneof(
        fc.record({
          type: fc.constant('queue:join'),
          payload: fc.record({ tier: fc.integer({ min: TIER_MIN, max: TIER_MAX }) }),
        }),
        fc.record({
          type: fc.constant('queue:join'),
          payload: fc.record({
            tier: fc.integer({ min: TIER_MIN, max: TIER_MAX }),
            gameType: fc.constant(undefined),
          }),
        }),
        fc.record({
          type: fc.constant('queue:join'),
          payload: fc.record({
            tier: fc.integer({ min: TIER_MIN, max: TIER_MAX }),
            gameType: fc.constantFrom(...SKILL_GAME_TYPE_VALUES),
          }),
        }),
      );
    case 'queue:leave':
      return fc.record({ type: fc.constant('queue:leave') });
    case 'queue:bot_accepted':
      // Optional correlationId only — payload-less consent decision.
      return fc.record({
        type: fc.constant('queue:bot_accepted'),
        correlationId: correlationIdArb,
      });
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
          move: fc.string({ minLength: 2, maxLength: 10 }),
          fen: fc.string({ minLength: 10, maxLength: 100 }),
        }),
      });
    case 'chess:resign':
    case 'chess:draw_offer':
    case 'chess:draw_accept':
    case 'pong:resign':
      return fc.record({
        type: fc.constant(type),
        payload: fc.record({ duelId: duelIdArb }),
      });
    case 'commit:submit':
    case 'reveal:submit':
      return fc.record({
        type: fc.constant(type),
        payload: fc.record({
          duelId: duelIdArb,
          txHash: fc
            .integer({ min: 0, max: Number.MAX_SAFE_INTEGER })
            .map((n) => `0x${n.toString(16).padStart(64, '0')}` as `0x${string}`),
        }),
      });
    case 'settle:report':
      // Three branches: replayHash present / absent / dispute outcome.
      return fc.oneof(
        fc.record({
          type: fc.constant('settle:report'),
          payload: fc.record({
            duelId: duelIdArb,
            outcome: fc.constant('won'),
            replayHash: fc
              .integer({ min: 0, max: Number.MAX_SAFE_INTEGER })
              .map((n) => `0x${n.toString(16).padStart(64, '0')}` as string),
          }),
        }),
        fc.record({
          type: fc.constant('settle:report'),
          payload: fc.record({ duelId: duelIdArb, outcome: fc.constant('dispute') }),
        }),
      );
    case 'settle:reset':
      return fc.record({
        type: fc.constant('settle:reset'),
        payload: fc.record({ duelId: duelIdArb }),
      });
    case 'pong:paddle_input':
      return fc.record({
        type: fc.constant('pong:paddle_input'),
        payload: fc.record({
          duelId: duelIdArb,
          // Monotonic uint32 — schema rejects negative, non-integer, and > 0xFFFFFFFF.
          sequenceNumber: fc.integer({ min: 0, max: 0xffffffff }),
          // Schema accepts any finite number; out-of-field clamping is anti-cheat
          // surface in the worker, NOT a validation concern.
          paddleY: fc.double({ min: -10_000, max: 10_000, noNaN: true }),
        }),
      });
  }
}

// ─── INV-DiscriminatedRouting — §1.1 (deterministic for-loop covers all 10 types) ──

describe('INV-DiscriminatedRouting — every known type discriminates correctly', () => {
  for (const type of KNOWN_TYPES) {
    it(`type='${type}' parses and preserves the discriminator`, async () => {
      await fc.assert(
        fc.asyncProperty(buildValidInput(type), async (input) => {
          const result = ClientMessageSchema.safeParse(input);
          expect(result.success).toBe(true);
          if (result.success) expect(result.data.type).toBe(type);
        }),
        { numRuns: 25 },
      );
    });
  }
});

// ─── INV-NoThrowSafeParse — §1.2 (widen anything() to match "for all unknown") ─

describe('INV-NoThrowSafeParse — safeParse handles arbitrary unknown without throwing', () => {
  it('arbitrary primitives, arrays, objects, null, undefined → never throws', () => {
    const widened = fc.anything({
      withBigInt: true,
      withMap: true,
      withSet: true,
      withDate: true,
      withTypedArray: true,
    });
    fc.assert(
      fc.property(widened, (input) => {
        const result = ClientMessageSchema.safeParse(input);
        expect(typeof result.success).toBe('boolean');
        if (result.success) expect(result.data).toBeDefined();
        else expect(result.error).toBeDefined();
      }),
      { numRuns: 100 },
    );
  });
});

// ─── INV-StripsExtraKeys — §1.3 (Object.hasOwn avoids prototype-chain false positives) ──

describe('INV-StripsExtraKeys — extra keys are stripped from result.data (top + payload)', () => {
  const RESERVED_KEYS = ['type', 'payload', 'requestId', 'correlationId', 'v'];

  it('top-level extras are stripped (host: type=ping)', () => {
    fc.assert(
      fc.property(
        fc.record({
          extraKey: fc
            .string({ minLength: 1, maxLength: 20 })
            .filter((s) => !RESERVED_KEYS.includes(s)),
          extraValue: fc.anything(),
        }),
        ({ extraKey, extraValue }) => {
          const input = { type: 'ping', [extraKey]: extraValue };
          const result = ClientMessageSchema.safeParse(input);
          expect(result.success).toBe(true);
          if (result.success) expect(Object.hasOwn(result.data, extraKey)).toBe(false);
        },
      ),
      { numRuns: 50 },
    );
  });

  // Constitution §1 INV-#3 names: {type:'queue:join', payload:{tier:1,malicious:'x'}}.
  // Rotate 4 hosts with progressively richer payloads (queue/auth/chess/duel) to
  // pin z.object strip across shapes (Zod strip is uniform; sampling broadens).
  type HostBuild = (k: string, v: unknown) => Record<string, unknown>;
  const PAYLOAD_HOSTS: ReadonlyArray<{ build: HostBuild; reserved: readonly string[] }> = [
    {
      build: (k, v) => ({ type: 'queue:join', payload: { tier: 1, [k]: v } }),
      reserved: ['tier', 'gameType'],
    },
    {
      build: (k, v) => ({ type: 'auth:siwe', payload: { message: 'm', signature: 's', [k]: v } }),
      reserved: ['message', 'signature'],
    },
    {
      build: (k, v) => ({
        type: 'chess:move',
        payload: { duelId: '1', move: 'e2e4', fen: 'rnbqkbnr/pppppppp', [k]: v },
      }),
      reserved: ['duelId', 'move', 'fen'],
    },
    {
      build: (k, v) => ({
        type: 'duel:choose',
        requestId: 'r',
        payload: { duelId: '1', choice: 'CARA', timestamp: 1, [k]: v },
      }),
      reserved: ['duelId', 'choice', 'timestamp'],
    },
  ];

  it('payload-level extras are stripped across 4 host shapes (queue/auth/chess/duel)', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...PAYLOAD_HOSTS),
        fc.string({ minLength: 1, maxLength: 20 }),
        fc.anything(),
        (host, extraKey, extraValue) => {
          if (host.reserved.includes(extraKey)) return; // skip collisions with real fields
          const result = ClientMessageSchema.safeParse(host.build(extraKey, extraValue));
          expect(result.success).toBe(true);
          if (result.success && 'payload' in result.data) {
            expect(Object.hasOwn(result.data.payload, extraKey)).toBe(false);
          }
        },
      ),
      { numRuns: 80 },
    );
  });
});

// ─── INV-RejectUnknownType — §1.4 (exact literal match, no regex/prefix/case) ──

describe('INV-RejectUnknownType — unknown type strings always fail', () => {
  it('arbitrary string not in KNOWN_TYPES → success:false', () => {
    fc.assert(
      fc.property(
        fc
          .string({ minLength: 1, maxLength: 50 })
          .filter((s) => !(KNOWN_TYPES as readonly string[]).includes(s)),
        (unknownType) => {
          const result = ClientMessageSchema.safeParse({ type: unknownType });
          expect(result.success).toBe(false);
        },
      ),
      { numRuns: 50 },
    );
  });

  it('adversarial near-miss variants (case, padding, suffix) → success:false', () => {
    fc.assert(
      fc.property(
        fc.oneof(
          fc.constantFrom(...KNOWN_TYPES).map((s) => `${s} `),
          fc.constantFrom(...KNOWN_TYPES).map((s) => ` ${s}`),
          fc.constantFrom(...KNOWN_TYPES).map((s) => s.toUpperCase()),
          fc.constantFrom(...KNOWN_TYPES).map((s) => `${s}:admin`),
        ),
        (variant) => {
          const result = ClientMessageSchema.safeParse({ type: variant });
          expect(result.success).toBe(false);
        },
      ),
      { numRuns: 50 },
    );
  });

  it('non-object inputs (string, number, null, array, boolean) → success:false', () => {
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
          expect(ClientMessageSchema.safeParse(input).success).toBe(false);
        },
      ),
      { numRuns: 50 },
    );
  });
});

// ─── INV-BoundaryConstraints — §1.5 (inclusive on valid side, exclusive on invalid) ─

describe('INV-BoundaryConstraints — tier, gameType, lengths, timestamp, enum, version are inclusive', () => {
  it(`tier ∈ [${TIER_MIN}, ${TIER_MAX}] inclusive (derived from TIERS)`, () => {
    fc.assert(
      fc.property(fc.integer({ min: -100, max: 100 }), (tier) => {
        const result = ClientMessageSchema.safeParse({ type: 'queue:join', payload: { tier } });
        const ok = tier >= TIER_MIN && tier <= TIER_MAX && Number.isInteger(tier);
        expect(result.success).toBe(ok);
      }),
      { numRuns: 50 },
    );
  });

  it(`gameType ∈ skill preselection when present (z.enum(SKILL_GAME_TYPES))`, () => {
    fc.assert(
      fc.property(fc.integer({ min: -50, max: 50 }), (gameType) => {
        const result = ClientMessageSchema.safeParse({
          type: 'queue:join',
          payload: { tier: 1, gameType },
        });
        const ok = SKILL_GAME_TYPE_VALUES.includes(gameType);
        expect(result.success).toBe(ok);
      }),
      { numRuns: 50 },
    );
  });

  // Pins the decision: instant games are never chosen by the player —
  // explicit instant gameType values (0, 1, 2, 5) are rejected.
  it('explicit instant gameType (0, 1, 2, 5) is rejected', () => {
    const instantTypes = [0, 1, 2, 5];
    for (const instant of instantTypes) {
      const result = ClientMessageSchema.safeParse({
        type: 'queue:join',
        payload: { tier: 1, gameType: instant },
      });
      expect(result.success).toBe(false);
    }
  });

  it('duelId.length ∈ [1, 78] inclusive (uint256 decimal max)', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 100 }), (len) => {
        const result = ClientMessageSchema.safeParse({
          type: 'chess:resign',
          payload: { duelId: '1'.repeat(len) },
        });
        expect(result.success).toBe(len >= 1 && len <= 78);
      }),
      { numRuns: 50 },
    );
  });

  it('signature.length ∈ [1, 256] inclusive', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 300 }), (len) => {
        const result = ClientMessageSchema.safeParse({
          type: 'auth:siwe',
          payload: { message: 'm', signature: 'x'.repeat(len) },
        });
        expect(result.success).toBe(len >= 1 && len <= 256);
      }),
      { numRuns: 50 },
    );
  });

  it('correlationId.length ∈ [1, 64] inclusive (host: type=ack)', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 80 }), (len) => {
        const result = ClientMessageSchema.safeParse({
          type: 'ack',
          correlationId: 'x'.repeat(len),
        });
        expect(result.success).toBe(len >= 1 && len <= 64);
      }),
      { numRuns: 50 },
    );
  });

  it('duel:choose.timestamp must be a positive integer (incl. NaN / Infinity rejection)', () => {
    fc.assert(
      fc.property(
        fc.oneof(
          fc.integer({ min: -10, max: 10 }),
          fc.constantFrom(0, -1, 1.5, 1, Number.MAX_SAFE_INTEGER, NaN, Infinity, -Infinity),
        ),
        (timestamp) => {
          const result = ClientMessageSchema.safeParse({
            type: 'duel:choose',
            requestId: 'r',
            payload: { duelId: '1', choice: 'CARA', timestamp },
          });
          // Number.isInteger rejects NaN, Infinity, -Infinity, fractionals.
          const ok = Number.isInteger(timestamp) && (timestamp as number) > 0;
          expect(result.success).toBe(ok);
        },
      ),
      { numRuns: 50 },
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
            payload: { duelId: '1', choice, timestamp: 1 },
          });
          expect(result.success).toBe(choice === 'CARA' || choice === 'CRUZ');
        },
      ),
      { numRuns: 30 },
    );
  });

  // versionField: z.number().int().min(1).default(1).optional(), only on AuthMessageSchema.
  it('versionField (auth:siwe.v) — int >= 1, default 1, omitting parses', () => {
    fc.assert(
      fc.property(
        fc.oneof<Array<fc.Arbitrary<number | string>>>(
          fc.constantFrom(0, -1, 1.5, 1, 2, 100),
          fc.constant('one'),
        ),
        (v) => {
          const result = ClientMessageSchema.safeParse({
            type: 'auth:siwe',
            v,
            payload: { message: 'm', signature: 's' },
          });
          const ok = typeof v === 'number' && Number.isInteger(v) && v >= 1;
          expect(result.success).toBe(ok);
        },
      ),
      { numRuns: 30 },
    );

    const omitted = ClientMessageSchema.safeParse({
      type: 'auth:siwe',
      payload: { message: 'm', signature: 's' },
    });
    expect(omitted.success).toBe(true);
    if (omitted.success && omitted.data.type === 'auth:siwe') {
      expect(omitted.data.v).toBe(1);
    }
  });
});
