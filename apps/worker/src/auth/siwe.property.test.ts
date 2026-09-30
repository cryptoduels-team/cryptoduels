/**
 * Property-based invariant tests for `SiweVerifier` — executable §1.1-§1.4
 * of `docs/constitutions/SIWE-CONSTITUTION.md`. Uses `fast-check` 4.7 with shrinking.
 * Companion to `nonce.property.test.ts` (manager-level §1.5-§1.7).
 *
 * Mocks: parseSiweMessage + verifySiweMessage (viem/siwe), createPublicClient (viem).
 * The `siwe` package was replaced by viem utilities — see siwe.ts file header.
 */

import fc from 'fast-check';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Config } from '../config.js';
import type { NonceManager } from './nonce.js';
import { SiweVerifier } from './siwe.js';

// ── Mock setup via vi.hoisted ──────────────────────────────────────
//
// vi.mock() factories are hoisted to the top of the file by Vitest. Any
// top-level variable referenced inside a factory must therefore be created
// with vi.hoisted() — otherwise the variable is not yet initialized when the
// factory runs and we get "Cannot access before initialization".

const { mockParseSiweMessage, mockVerifySiweMessage } = vi.hoisted(() => ({
  mockParseSiweMessage: vi.fn(),
  mockVerifySiweMessage: vi.fn(),
}));

vi.mock('viem/siwe', () => ({
  parseSiweMessage: mockParseSiweMessage,
  verifySiweMessage: mockVerifySiweMessage,
}));

vi.mock('viem', async (importOriginal) => {
  const actual = await importOriginal<typeof import('viem')>();
  return {
    ...actual,
    createPublicClient: vi.fn(() => ({})),
    http: vi.fn(() => ({})),
  };
});

vi.mock('../logger.js', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

// ─── Constants ─────────────────────────────────────────────────────────

const VALID_MESSAGE = 'cryptoduels.gg wants you to sign in...';
const VALID_SIGNATURE = '0xvalidsignature';
const VALID_NONCE = 'valid-nonce-abc';
const VALID_ADDRESS = '0x1234567890abcdef1234567890abcdef12345678' as `0x${string}`;
const CONFIG_CHAIN_ID = 2020;

// ─── Helpers ───────────────────────────────────────────────────────────

interface FlagOpts {
  readonly nonceMatches: boolean;
  readonly nonceConsumed: boolean;
  readonly sigValid: boolean;
  readonly domainValid: boolean;
  readonly chainValid: boolean;
  readonly uriValid: boolean;
  readonly hasExpiration: boolean;
  /** Override the address in the parsed fields. Defaults to VALID_ADDRESS. */
  readonly recoveredAddress?: string;
}

interface MockBundle {
  readonly verifier: SiweVerifier;
  readonly nonceManagerSpy: ReturnType<typeof vi.fn>;
  readonly domainSpy: ReturnType<typeof vi.fn>;
  readonly originSpy: ReturnType<typeof vi.fn>;
}

// Build the collaborator surface (nonceManager, cfg, spies) common to both
// buildBundle (full SUT bundle with queued mock impls) and the parse-failure
// variant (which leaves the default parseSiweMessage factory intact).
interface CollaboratorOpts {
  readonly nonceConsumed?: boolean;
  readonly domainValid?: boolean;
  readonly uriValid?: boolean;
}

function buildCollaborators(opts: CollaboratorOpts = {}): MockBundle {
  const nonceConsume = vi
    .fn()
    .mockImplementation(async () => ((opts.nonceConsumed ?? true) ? '1' : null));
  const nonceManager = {
    generate: vi.fn().mockResolvedValue('any'),
    consume: nonceConsume,
    has: vi.fn().mockResolvedValue(true),
    size: 0,
  } as unknown as NonceManager;

  const domainCheck = vi.fn().mockReturnValue(opts.domainValid ?? true);
  const originCheck = vi.fn().mockReturnValue(opts.uriValid ?? true);
  const cfg = {
    siweDomains: { isAllowedDomain: domainCheck },
    allowedOrigins: { isAllowedOrigin: originCheck },
    chainId: CONFIG_CHAIN_ID,
  } as unknown as Config;

  return {
    verifier: new SiweVerifier(nonceManager, cfg),
    nonceManagerSpy: nonceConsume,
    domainSpy: domainCheck,
    originSpy: originCheck,
  };
}

function buildBundle(flags: FlagOpts): MockBundle {
  // Reset BOTH mock queues between iterations of fc.asyncProperty.
  // mockReset (not mockClear): mockResolvedValueOnce/mockReturnValueOnce queue
  // slots that mockClear leaves intact — a failed iteration mid-shrink could
  // leak a queued return value into the next iteration. Anti-pattern #9.
  mockParseSiweMessage.mockReset();
  mockVerifySiweMessage.mockReset();

  const bundle = buildCollaborators({
    nonceConsumed: flags.nonceConsumed,
    domainValid: flags.domainValid,
    uriValid: flags.uriValid,
  });

  // mockReturnValueOnce overrides the default factory for the NEXT call only.
  // The address field carries the "recovered address" — the impl trusts
  // fields.address ONLY after verifyMessage confirms the sig recovers to it.
  // Note: chainId and nonce are always present (truthy/defined) regardless
  // of the flags — their flags control VALUES (chain mismatch, nonce mismatch),
  // not presence. This keeps wellFormed=true for all flag combinations so the
  // property invariants (consume, allChecksRun, etc.) stay exercisable.
  mockParseSiweMessage.mockReturnValueOnce({
    address: flags.recoveredAddress ?? VALID_ADDRESS,
    domain: 'cryptoduels.gg',
    uri: 'https://cryptoduels.gg',
    version: '1',
    chainId: flags.chainValid ? CONFIG_CHAIN_ID : CONFIG_CHAIN_ID + 1,
    nonce: flags.nonceMatches ? VALID_NONCE : 'mismatched-nonce',
    issuedAt: new Date(),
    expirationTime: flags.hasExpiration ? new Date(Date.now() + 10 * 60 * 1000) : undefined,
  });

  // verifyMessage returns boolean (not { success, data })
  mockVerifySiweMessage.mockResolvedValueOnce(flags.sigValid);

  return bundle;
}

// Parse-failure variant: queues a MALFORMED parse result (missing required
// field issuedAt → wellFormed=false → no downstream checks run).
// This replaces the old `__siweCtorThrows` global flag — parseSiweMessage
// never throws in viem; a malformed message results in a partial object.
function buildMalformedParseBundle(): MockBundle {
  mockParseSiweMessage.mockReset();
  mockVerifySiweMessage.mockReset();

  const bundle = buildCollaborators();

  // Missing issuedAt → wellFormed = false → consume/domain/origin/verify skipped
  mockParseSiweMessage.mockReturnValueOnce({
    address: VALID_ADDRESS,
    domain: 'cryptoduels.gg',
    uri: 'https://cryptoduels.gg',
    version: '1',
    chainId: CONFIG_CHAIN_ID,
    nonce: VALID_NONCE,
    issuedAt: undefined, // <-- missing required field
    expirationTime: new Date(Date.now() + 10 * 60 * 1000),
  });

  return bundle;
}

// Each FlagOpts arbitrary draws an independent boolean per slot.
const flagsArb: fc.Arbitrary<FlagOpts> = fc.record({
  nonceMatches: fc.boolean(),
  nonceConsumed: fc.boolean(),
  sigValid: fc.boolean(),
  domainValid: fc.boolean(),
  chainValid: fc.boolean(),
  uriValid: fc.boolean(),
  hasExpiration: fc.boolean(),
});

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  // nothing — vi.clearAllMocks() in beforeEach handles cleanup
});

// ─── INV-NonceConsumption (§1.1 — replay protection) ──────────────────

describe('INV-NonceConsumption — consume(expectedNonce) called once on every parse', () => {
  it('any flag combination → consume(expectedNonce) invoked exactly once', async () => {
    await fc.assert(
      fc.asyncProperty(flagsArb, async (flags) => {
        const { verifier, nonceManagerSpy } = buildBundle(flags);

        await verifier.verify(VALID_MESSAGE, VALID_SIGNATURE, VALID_NONCE);

        // Strict count (anti-pattern #8): a double-consume (retry) or
        // skip-consume (early return) would break this exact equality.
        // Includes the all-true success path: consume is unconditional.
        expect(nonceManagerSpy).toHaveBeenCalledTimes(1);
        expect(nonceManagerSpy).toHaveBeenCalledWith(VALID_NONCE);
      }),
      { numRuns: 50 },
    );
  });

  it('malformed message (missing required field) → consume NOT called (parse precedes consume)', async () => {
    // Boundary — a malformed message fails the wellFormed gate, so the entire
    // inner block (including consume) is skipped. No nonce is burned on garbage
    // input — this is the DoS protection: an attacker who guesses a pending
    // nonce cannot consume it by sending a malformed message.
    const { verifier, nonceManagerSpy, domainSpy, originSpy } = buildMalformedParseBundle();

    const result = await verifier.verify('garbage', VALID_SIGNATURE, VALID_NONCE);

    expect(result).toEqual({ success: false });
    expect(nonceManagerSpy).not.toHaveBeenCalled();
    // R2 hardening pin: ALL downstream spies untouched on wellFormed=false.
    // A mutation `catch { sigValid = true }` would still need to call domain/
    // origin/verify spies to satisfy NoBypass — these assertions block that.
    expect(domainSpy).not.toHaveBeenCalled();
    expect(originSpy).not.toHaveBeenCalled();
    expect(mockVerifySiweMessage).not.toHaveBeenCalled();
  });
});

// ─── INV-UniformFailure (§1.2 — anti info-leak via response shape) ────

describe('INV-UniformFailure — every failure returns { success: false } verbatim', () => {
  it('any non-success flag combination → result keys === ["success"], success === false', async () => {
    // Filter: drop the all-true happy path (covered by example test T.1).
    const failingFlagsArb = flagsArb.filter(
      (f) =>
        !(
          f.nonceMatches &&
          f.nonceConsumed &&
          f.sigValid &&
          f.domainValid &&
          f.chainValid &&
          f.uriValid &&
          f.hasExpiration
        ),
    );

    await fc.assert(
      fc.asyncProperty(failingFlagsArb, async (flags) => {
        const { verifier } = buildBundle(flags);

        const result = await verifier.verify(VALID_MESSAGE, VALID_SIGNATURE, VALID_NONCE);

        // Strict shape — Object.keys returns own enumerable keys.
        // A regression that added `reason: '...'` or `address` (leaking
        // the recovered signer on signature failure) would break here.
        expect(result).toEqual({ success: false });
        expect(Object.keys(result)).toEqual(['success']);
        expect(result.success).toBe(false);
      }),
      { numRuns: 60 },
    );
  });

  it('malformed message returns same shape as logical failures (no info leak across error classes)', async () => {
    const { verifier } = buildMalformedParseBundle();

    const result = await verifier.verify('garbage', VALID_SIGNATURE, VALID_NONCE);

    expect(result).toEqual({ success: false });
    expect(Object.keys(result)).toEqual(['success']);
  });
});

// ─── INV-AllChecksRun ──────────────────────────────────────────────────
// Constitution §1.3 — timing-attack mitigation. Even if an early predicate
// fails, every other predicate is still evaluated. Otherwise the response
// time leaks which check failed first (e.g., signature recovery is ~1ms
// slower than a domain string compare).

describe('INV-AllChecksRun — every check evaluated independently of order', () => {
  it('any flag combination → consume + isAllowedDomain + isAllowedOrigin all called', async () => {
    await fc.assert(
      fc.asyncProperty(flagsArb, async (flags) => {
        const { verifier, nonceManagerSpy, domainSpy, originSpy } = buildBundle(flags);

        await verifier.verify(VALID_MESSAGE, VALID_SIGNATURE, VALID_NONCE);

        // All three downstream checks are observable via mock spies. A
        // refactor that introduced `if (!nonceMatches) return failure;`
        // would skip domainSpy and originSpy and break here.
        expect(nonceManagerSpy).toHaveBeenCalledTimes(1);
        expect(domainSpy).toHaveBeenCalledTimes(1);
        expect(originSpy).toHaveBeenCalledTimes(1);
      }),
      { numRuns: 40 },
    );
  });

  it('mockVerifySiweMessage (signature recovery) ALWAYS called when message parses as wellFormed', async () => {
    // mockVerifySiweMessage is reset inside buildBundle(); no extra mockClear here.
    await fc.assert(
      fc.asyncProperty(flagsArb, async (flags) => {
        const { verifier } = buildBundle(flags);

        await verifier.verify(VALID_MESSAGE, VALID_SIGNATURE, VALID_NONCE);

        // Even with nonce mismatch / domain rejection / no expiration, the
        // signature verification step still runs. This costs an ECDSA
        // recover but eliminates the timing oracle. Pinned here so a
        // future PR cannot "optimize" by short-circuiting.
        expect(mockVerifySiweMessage).toHaveBeenCalledTimes(1);
      }),
      { numRuns: 40 },
    );
  });

  it('consume(nonce) invoked BEFORE await verifyMessage (replay window closed)', async () => {
    // R2 hardening — pin the semantic ordering of constitution §2 fase 2:
    // consume happens during the synchronous evaluate-all block, BEFORE the
    // single async await on signature recovery. A refactor that moves
    // consume after the await would open a replay window during the ~1ms
    // ECDSA recover for any concurrent verify with the same nonce.
    const { verifier, nonceManagerSpy } = buildBundle({
      nonceMatches: true,
      nonceConsumed: true,
      sigValid: true,
      domainValid: true,
      chainValid: true,
      uriValid: true,
      hasExpiration: true,
    });

    await verifier.verify(VALID_MESSAGE, VALID_SIGNATURE, VALID_NONCE);

    // invocationCallOrder is a globally-monotonic counter across all mocks.
    const consumeOrder = nonceManagerSpy.mock.invocationCallOrder[0];
    const verifyOrder = mockVerifySiweMessage.mock.invocationCallOrder[0];
    expect(consumeOrder).toBeLessThan(verifyOrder);
  });
});

// ─── INV-NoBypass ──────────────────────────────────────────────────────
// Constitution §1.4 — strict AND of all seven booleans. A regression to
// `||` or any subset of flags being permissive would silently weaken the
// auth surface; the property pins the AND semantics against mutation.

describe('INV-NoBypass — success ⇔ ALL seven booleans true (strict AND)', () => {
  it('result.success matches the ground-truth AND of all flags', async () => {
    await fc.assert(
      fc.asyncProperty(flagsArb, async (flags) => {
        const { verifier } = buildBundle(flags);

        const result = await verifier.verify(VALID_MESSAGE, VALID_SIGNATURE, VALID_NONCE);

        // Ground truth — the verifier's contract reduces to this expression.
        const expected =
          flags.nonceMatches &&
          flags.nonceConsumed &&
          flags.sigValid &&
          flags.domainValid &&
          flags.chainValid &&
          flags.uriValid &&
          flags.hasExpiration;

        expect(result.success).toBe(expected);
        if (expected) {
          // On success the address comes from the parsed fields (confirmed by sig).
          expect(result.address).toBe(VALID_ADDRESS);
        } else {
          // Any single false flag must drop ALL identity bits — no leak
          // of the recovered signer on a "close miss" failure.
          expect(result.address).toBeUndefined();
        }
      }),
      { numRuns: 100 },
    );
  });

  // Address-shape pin (R2 hardening): even with all 7 flags TRUE, a degenerate
  // address in the parsed fields must NOT auth.
  //   - Zero address: defense in depth against an upstream viem regression
  //     returning 0x0 on edge signature inputs (would auth a null identity).
  //     The zero-address check fires AFTER the success gate in siwe.ts (line 126).
  //   - Empty string: wellFormed gate catches this (!!fields.address is false),
  //     so it never reaches the success gate — but result is still { success:false }.
  const ALL_TRUE_FLAGS = {
    nonceMatches: true,
    nonceConsumed: true,
    sigValid: true,
    domainValid: true,
    chainValid: true,
    uriValid: true,
    hasExpiration: true,
  } as const;

  it.each([
    ['zero address (0x000...0)', '0x0000000000000000000000000000000000000000'],
    ['empty-string address', ''],
  ])('all flags true but address is %s → success: false', async (_label, addr) => {
    const { verifier } = buildBundle({ ...ALL_TRUE_FLAGS, recoveredAddress: addr });

    const result = await verifier.verify(VALID_MESSAGE, VALID_SIGNATURE, VALID_NONCE);

    expect(result).toEqual({ success: false });
    expect(Object.keys(result)).toEqual(['success']);
  });
});
