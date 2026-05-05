/**
 * Property-based invariant tests for `SiweVerifier` — executable §1.1-§1.4
 * of `docs/SIWE-CONSTITUTION.md`. Uses `fast-check` 4.7 with shrinking.
 *
 * Companion to `nonce.property.test.ts` (manager-level §1.5-§1.7) and
 * `siwe.test.ts` (canonical example-based cases T.1-T.11).
 *
 * Properties covered here (verifier-level):
 *   INV-NonceConsumption    — consume(expectedNonce) ALWAYS called once when
 *                             the SIWE message parses, regardless of outcome.
 *   INV-UniformFailure      — every failure returns EXACTLY { success: false };
 *                             keys.length === 1 (no info leak via shape).
 *   INV-AllChecksRun        — no short-circuit: even if domain fails, nonce/uri
 *                             are still evaluated (timing-attack mitigation).
 *   INV-NoBypass            — success ⇔ AND of all seven internal booleans.
 *                             Any single false → result.success === false.
 */

import fc from 'fast-check';
import { SiweMessage } from 'siwe';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Config } from '../config.js';
import type { NonceManager } from './nonce.js';
import { SiweVerifier } from './siwe.js';

// Resolved at module load — vi.mock() is hoisted before this line, so the
// imported SiweMessage IS the mock factory. vi.mocked() reveals the mock
// methods (.mockImplementationOnce, .mockClear) without a `require` call.
const MockedSiweMessage = vi.mocked(SiweMessage);

// ─── Mock setup ────────────────────────────────────────────────────────

interface MockSiweInstance {
  nonce: string;
  domain: string;
  uri: string;
  chainId: number;
  expirationTime: string | undefined;
  verify: ReturnType<typeof vi.fn>;
}

declare global {
  // eslint-disable-next-line no-var
  var __siweCtorThrows: boolean;
}

const mockVerify = vi.fn();

vi.mock('siwe', () => {
  const MockSiweMessage = vi.fn().mockImplementation(function (this: MockSiweInstance) {
    if (globalThis.__siweCtorThrows) {
      throw new Error('Invalid SIWE message');
    }
    // Defaults overridden per-test via mockImplementationOnce.
    this.nonce = 'valid-nonce-abc';
    this.domain = 'cryptoduels.gg';
    this.uri = 'https://cryptoduels.gg';
    this.chainId = 2020;
    this.expirationTime = '2026-12-31T23:59:59Z';
    this.verify = mockVerify;
  });
  return { SiweMessage: MockSiweMessage };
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
  /** Override the recovered address. Defaults to VALID_ADDRESS. */
  readonly recoveredAddress?: string;
}

interface MockBundle {
  readonly verifier: SiweVerifier;
  readonly nonceManagerSpy: ReturnType<typeof vi.fn>;
  readonly domainSpy: ReturnType<typeof vi.fn>;
  readonly originSpy: ReturnType<typeof vi.fn>;
}

function buildBundle(flags: FlagOpts): MockBundle {
  // Reset the GLOBAL mockVerify queue between iterations of fc.asyncProperty.
  // mockReset (not mockClear) because mockResolvedValueOnce queues a slot
  // that mockClear leaves intact — a failed iteration mid-shrink could leak
  // a queued return value into the next iteration. mockReset clears history
  // AND queued implementations (anti-pattern #9 — history accumulated across
  // property iterations). Spies created below are fresh per-call.
  mockVerify.mockReset();

  const nonceConsume = vi.fn().mockReturnValue(flags.nonceConsumed);
  const nonceManager = {
    generate: vi.fn().mockReturnValue('any'),
    consume: nonceConsume,
    has: vi.fn().mockReturnValue(true),
    stop: vi.fn(),
    size: 0,
  } as unknown as NonceManager;

  const domainCheck = vi.fn().mockReturnValue(flags.domainValid);
  const originCheck = vi.fn().mockReturnValue(flags.uriValid);
  const cfg = {
    siweDomains: { isAllowedDomain: domainCheck },
    allowedOrigins: { isAllowedOrigin: originCheck },
    chainId: CONFIG_CHAIN_ID,
  } as unknown as Config;

  // Drive message-side flags via the SiweMessage mock factory.
  // mockImplementationOnce overrides the default for the next constructor
  // call only — exactly one new SiweMessage(...) per verify() invocation.
  // Cast: the siwe ctor accepts string|Partial<SiweMessage>; the test only
  // exercises the fields populated by SiweVerifier, so the narrower mock
  // signature is sufficient.
  MockedSiweMessage.mockImplementationOnce(function (this: MockSiweInstance) {
    this.nonce = flags.nonceMatches ? VALID_NONCE : 'mismatched-nonce';
    this.domain = 'cryptoduels.gg';
    this.uri = 'https://cryptoduels.gg';
    this.chainId = flags.chainValid ? CONFIG_CHAIN_ID : CONFIG_CHAIN_ID + 1;
    this.expirationTime = flags.hasExpiration ? '2026-12-31T23:59:59Z' : undefined;
    this.verify = mockVerify;
  } as unknown as (param: string | Partial<SiweMessage>) => void);

  mockVerify.mockResolvedValueOnce({
    success: flags.sigValid,
    data: { address: flags.recoveredAddress ?? VALID_ADDRESS },
  });

  return {
    verifier: new SiweVerifier(nonceManager, cfg),
    nonceManagerSpy: nonceConsume,
    domainSpy: domainCheck,
    originSpy: originCheck,
  };
}

// Variant for parse-failure tests: skips mockImplementationOnce so the
// default mock factory (which honours globalThis.__siweCtorThrows) stays
// active. Returns the same spy surface as buildBundle.
function buildParseFailureBundle(): MockBundle {
  const nonceConsume = vi.fn().mockReturnValue(true);
  const nonceManager = {
    generate: vi.fn().mockReturnValue('any'),
    consume: nonceConsume,
    has: vi.fn().mockReturnValue(true),
    stop: vi.fn(),
    size: 0,
  } as unknown as NonceManager;

  const domainCheck = vi.fn().mockReturnValue(true);
  const originCheck = vi.fn().mockReturnValue(true);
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
  globalThis.__siweCtorThrows = false;
});

afterEach(() => {
  globalThis.__siweCtorThrows = false;
});

// ─── INV-NonceConsumption ──────────────────────────────────────────────
// Constitution §1.1 — replay protection. The nonce is consumed regardless
// of whether the surrounding signature/domain/chain checks pass. A buggy
// implementation that skipped consume() on early failure would leave the
// nonce reusable after the first replay attempt.

describe('INV-NonceConsumption — consume(expectedNonce) called once on every parse', () => {
  it('any flag combination → consume(expectedNonce) invoked exactly once', async () => {
    await fc.assert(
      fc.asyncProperty(flagsArb, async (flags) => {
        const { verifier, nonceManagerSpy } = buildBundle(flags);

        await verifier.verify(VALID_MESSAGE, VALID_SIGNATURE, VALID_NONCE);

        // Strict count assertion (anti-pattern #8) — any code path that
        // double-consumed (retry) or skip-consumed (early return) would
        // break this exact equality. Includes the success path (all-true
        // flags) for symmetry: the consume happens regardless of outcome.
        expect(nonceManagerSpy).toHaveBeenCalledTimes(1);
        expect(nonceManagerSpy).toHaveBeenCalledWith(VALID_NONCE);
      }),
      { numRuns: 50 },
    );
  });

  it('SiweMessage constructor throws → consume NOT called (parse precedes consume)', async () => {
    // Boundary: when the SIWE library rejects the raw string, no expected
    // nonce semantics exist yet, so the ctor throw path documents the
    // current contract and pins it against future drift.
    globalThis.__siweCtorThrows = true;
    const { verifier, nonceManagerSpy, domainSpy, originSpy } = buildParseFailureBundle();

    const result = await verifier.verify('garbage', VALID_SIGNATURE, VALID_NONCE);

    expect(result).toEqual({ success: false });
    // Documents — and pins — the current behavior: the consume is inside
    // the try block, so a parse failure short-circuits before consume().
    // Acceptable because a malformed message reveals NO honest nonce, so
    // there is no replay vector to mitigate.
    expect(nonceManagerSpy).not.toHaveBeenCalled();
    // R2 hardening: pin that the ctor-throw path leaves ALL downstream
    // spies untouched. A future mutation that "rescues" the catch by
    // assigning flags inside it (e.g. `catch { sigValid = true }`) would
    // require the catch block to also call domainSpy/originSpy/mockVerify
    // to satisfy NoBypass — these assertions ensure the catch stays an
    // empty rescue, NOT a happy-path-by-mutation.
    expect(domainSpy).not.toHaveBeenCalled();
    expect(originSpy).not.toHaveBeenCalled();
    expect(mockVerify).not.toHaveBeenCalled();
  });
});

// ─── INV-UniformFailure ────────────────────────────────────────────────
// Constitution §1.2 — anti info-leak. Every failure returns the exact same
// shape so an attacker probing distinct error conditions cannot learn which
// check failed via response inspection.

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

  it('parse failure returns same shape as logical failures (no info leak across error classes)', async () => {
    globalThis.__siweCtorThrows = true;
    const { verifier } = buildParseFailureBundle();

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

  it('mockVerify (signature recovery) ALWAYS called when message parses', async () => {
    // mockVerify is reset inside buildBundle(); no extra mockClear here.
    await fc.assert(
      fc.asyncProperty(flagsArb, async (flags) => {
        const { verifier } = buildBundle(flags);

        await verifier.verify(VALID_MESSAGE, VALID_SIGNATURE, VALID_NONCE);

        // Even with nonce mismatch / domain rejection / no expiration, the
        // signature verification step still runs. This costs an ECDSA
        // recover but eliminates the timing oracle. Pinned here so a
        // future PR cannot "optimize" by short-circuiting.
        expect(mockVerify).toHaveBeenCalledTimes(1);
      }),
      { numRuns: 40 },
    );
  });

  it('consume(nonce) invoked BEFORE await message.verify (replay window closed)', async () => {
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
    const verifyOrder = mockVerify.mock.invocationCallOrder[0];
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
          // On success the address comes from the signature recovery.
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

  it('zero address (0x000...0) recovered with all flags true → success: false', async () => {
    // R2 hardening — defense in depth against the upstream `siwe` library
    // ever returning a zero-address recovery on edge inputs (empty/invalid
    // signatures recoverable to a default). The verifier MUST refuse auth
    // for the zero address regardless of the seven boolean flags.
    const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000';
    const { verifier } = buildBundle({
      nonceMatches: true,
      nonceConsumed: true,
      sigValid: true,
      domainValid: true,
      chainValid: true,
      uriValid: true,
      hasExpiration: true,
      recoveredAddress: ZERO_ADDRESS,
    });

    const result = await verifier.verify(VALID_MESSAGE, VALID_SIGNATURE, VALID_NONCE);

    expect(result).toEqual({ success: false });
    expect(Object.keys(result)).toEqual(['success']);
  });

  it('empty-string address recovered with all flags true → success: false', async () => {
    // Belt-and-suspenders: an empty string is falsy in JS, so the original
    // `&& address` guard already rejects it. Pin the behavior so a refactor
    // that loosens the truthy check (e.g. `address !== undefined`) breaks.
    const { verifier } = buildBundle({
      nonceMatches: true,
      nonceConsumed: true,
      sigValid: true,
      domainValid: true,
      chainValid: true,
      uriValid: true,
      hasExpiration: true,
      recoveredAddress: '',
    });

    const result = await verifier.verify(VALID_MESSAGE, VALID_SIGNATURE, VALID_NONCE);

    expect(result).toEqual({ success: false });
  });
});
