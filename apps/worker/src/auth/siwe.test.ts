/**
 * SiweVerifier tests — message parsing, nonce, domain, chain, URI, expiration, signature.
 *
 * Mocks: parseSiweMessage + verifySiweMessage (viem/siwe), createPublicClient (viem), NonceManager, Config.
 *
 * The `siwe` package was replaced by viem utilities in siwe.ts:
 *   - parseSiweMessage(str)      → returns EIP-4361 fields (never throws; partial on bad input)
 *   - verifySiweMessage(client, {message, signature}) → Promise<boolean> (EOA + EIP-1271)
 *
 * Design note (wellFormed gate): parseSiweMessage never throws — it returns whatever fields
 * it could extract. The impl checks all 7 required EIP-4361 fields before touching the nonce.
 * Missing-field scenarios are represented by returning an object with one required field absent.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Config } from '../config.js';
import type { NonceManager } from './nonce.js';
import { SiweVerifier } from './siwe.js';

// ── Mock setup via vi.hoisted ────────────────────────────────────────
//
// vi.mock() factories are hoisted to the top of the file by Vitest. Any
// top-level variable referenced inside a factory must therefore be created
// with vi.hoisted() — otherwise the variable is not yet initialized when the
// factory runs and we get "Cannot access before initialization".

const { mockParseSiweMessage, mockVerifySiweMessage, loggerMock } = vi.hoisted(() => ({
  mockParseSiweMessage: vi.fn(),
  mockVerifySiweMessage: vi.fn(),
  loggerMock: { info: vi.fn(), warn: vi.fn() },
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
  logger: loggerMock,
}));

// ── Helpers ──────────────────────────────────────────────────────────

/**
 * A well-formed EIP-4361 fields object — all 7 required fields present.
 * Each test can override individual fields via mockReturnValueOnce.
 */
function wellFormedFields(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    address: VALID_ADDRESS,
    domain: 'cryptoduels.gg',
    uri: 'https://cryptoduels.gg',
    version: '1',
    chainId: 2020,
    nonce: 'valid-nonce-abc',
    issuedAt: new Date(),
    expirationTime: new Date(Date.now() + 10 * 60 * 1000),
    ...overrides,
  };
}

function createMockNonceManager(consumeResult: string | null = '1'): NonceManager {
  return {
    generate: vi.fn().mockResolvedValue('some-nonce'),
    consume: vi.fn().mockResolvedValue(consumeResult),
    has: vi.fn().mockResolvedValue(true),
    size: 0,
  } as unknown as NonceManager;
}

function createMockConfig(
  overrides: {
    domainAllowed?: boolean;
    originAllowed?: boolean;
    chainId?: number;
    nodeEnv?: string;
    siweVerboseAuthLog?: boolean;
  } = {},
) {
  const {
    domainAllowed = true,
    originAllowed = true,
    chainId = 2020,
    nodeEnv = 'test',
    siweVerboseAuthLog = false,
  } = overrides;
  return {
    siweDomains: {
      isAllowedDomain: vi.fn().mockReturnValue(domainAllowed),
    },
    allowedOrigins: {
      isAllowedOrigin: vi.fn().mockReturnValue(originAllowed),
    },
    chainId,
    nodeEnv,
    siweVerboseAuthLog,
  } as unknown as Config;
}

const VALID_MESSAGE = 'cryptoduels.gg wants you to sign in...';
const VALID_SIGNATURE = '0xvalidsignature';
const VALID_NONCE = 'valid-nonce-abc';
const VALID_ADDRESS = '0x1234567890abcdef1234567890abcdef12345678';

// ── Tests ────────────────────────────────────────────────────────────

describe('SiweVerifier', () => {
  let nonceManager: NonceManager;
  let verifier: SiweVerifier;

  beforeEach(() => {
    vi.clearAllMocks();

    nonceManager = createMockNonceManager('1');

    // Default: well-formed message with valid address
    mockParseSiweMessage.mockReturnValue(wellFormedFields());
    // Default: valid signature (EOA verify → boolean true)
    mockVerifySiweMessage.mockResolvedValue(true);
  });

  afterEach(() => {
    // nothing — vi.clearAllMocks() in beforeEach handles cleanup
  });

  // ── 1. Happy path ───────────────────────────────────────────────

  it('returns success with address when all checks pass', async () => {
    const cfg = createMockConfig();
    verifier = new SiweVerifier(nonceManager, cfg);

    const result = await verifier.verify(VALID_MESSAGE, VALID_SIGNATURE, VALID_NONCE);

    expect(result).toEqual({ success: true, address: VALID_ADDRESS });
  });

  // ── 2. Nonce not consumed ─────────────────────────────────────

  it('fails when nonceManager.consume returns false', async () => {
    nonceManager = createMockNonceManager(null);
    const cfg = createMockConfig();
    verifier = new SiweVerifier(nonceManager, cfg);

    const result = await verifier.verify(VALID_MESSAGE, VALID_SIGNATURE, VALID_NONCE);

    expect(result).toEqual({ success: false });
  });

  // ── 3. Nonce mismatch ─────────────────────────────────────────

  it('fails when expected nonce does not match message nonce', async () => {
    // parseSiweMessage returns 'valid-nonce-abc' but we pass a different expectedNonce
    const cfg = createMockConfig();
    verifier = new SiweVerifier(nonceManager, cfg);

    const result = await verifier.verify(VALID_MESSAGE, VALID_SIGNATURE, 'different-nonce');

    expect(result).toEqual({ success: false });
  });

  // ── 4. Wrong domain ───────────────────────────────────────────

  it('fails when domain is not in allowlist', async () => {
    const cfg = createMockConfig({ domainAllowed: false });
    verifier = new SiweVerifier(nonceManager, cfg);

    const result = await verifier.verify(VALID_MESSAGE, VALID_SIGNATURE, VALID_NONCE);

    expect(result).toEqual({ success: false });
  });

  // ── 5. Wrong chainId ──────────────────────────────────────────

  it('fails when chainId does not match config', async () => {
    // Config expects chain 1 but parseSiweMessage returns chainId 2020
    const cfg = createMockConfig({ chainId: 1 });
    verifier = new SiweVerifier(nonceManager, cfg);

    const result = await verifier.verify(VALID_MESSAGE, VALID_SIGNATURE, VALID_NONCE);

    expect(result).toEqual({ success: false });
  });

  // ── 6. Invalid URI ────────────────────────────────────────────

  it('fails when URI is not in allowed origins', async () => {
    const cfg = createMockConfig({ originAllowed: false });
    verifier = new SiweVerifier(nonceManager, cfg);

    const result = await verifier.verify(VALID_MESSAGE, VALID_SIGNATURE, VALID_NONCE);

    expect(result).toEqual({ success: false });
  });

  // ── 7. Missing expirationTime ─────────────────────────────────

  it('fails when expirationTime is missing', async () => {
    mockParseSiweMessage.mockReturnValueOnce(wellFormedFields({ expirationTime: undefined }));

    const cfg = createMockConfig();
    verifier = new SiweVerifier(nonceManager, cfg);

    const result = await verifier.verify(VALID_MESSAGE, VALID_SIGNATURE, VALID_NONCE);

    expect(result).toEqual({ success: false });
  });

  // ── 8. Invalid signature ──────────────────────────────────────

  it('fails when verifyMessage returns false', async () => {
    mockVerifySiweMessage.mockResolvedValueOnce(false);

    const cfg = createMockConfig();
    verifier = new SiweVerifier(nonceManager, cfg);

    const result = await verifier.verify(VALID_MESSAGE, VALID_SIGNATURE, VALID_NONCE);

    expect(result).toEqual({ success: false });
  });

  // ── 9. Malformed message (missing required field) ─────────────
  //
  // In the old mock, a global flag made the SiweMessage constructor throw.
  // With viem, parseSiweMessage NEVER throws — it returns whatever it could
  // extract. A malformed message results in a partial object that fails the
  // wellFormed gate (missing required EIP-4361 field). The semantics preserved:
  //   - result is { success: false }
  //   - nonceManager.consume is NOT called (nonce is NOT consumed on malformed input)
  // This pins the DoS protection: a crafted garbage message cannot burn a pending nonce.

  it('fails and does NOT consume nonce when message is malformed (missing issuedAt)', async () => {
    // parseSiweMessage returns a partial object: issuedAt is missing
    // → wellFormed = false → the entire inner block is skipped
    mockParseSiweMessage.mockReturnValueOnce(wellFormedFields({ issuedAt: undefined }));

    const cfg = createMockConfig();
    verifier = new SiweVerifier(nonceManager, cfg);

    const result = await verifier.verify('garbage-message', VALID_SIGNATURE, VALID_NONCE);

    expect(result).toEqual({ success: false });
    expect(nonceManager.consume).not.toHaveBeenCalled();
  });

  it('fails and does NOT consume nonce when version is not "1" (EIP-4361 requires version 1)', async () => {
    // A `version` field with a different value ('2') is non-conformant EIP-4361:
    // rejected like a malformed message — the nonce is NOT burned (DoS pin,
    // same rationale as the missing-field gate).
    mockParseSiweMessage.mockReturnValueOnce(wellFormedFields({ version: '2' }));

    const cfg = createMockConfig();
    verifier = new SiweVerifier(nonceManager, cfg);

    const result = await verifier.verify(VALID_MESSAGE, VALID_SIGNATURE, VALID_NONCE);

    expect(result).toEqual({ success: false });
    expect(nonceManager.consume).not.toHaveBeenCalled();
    expect(mockVerifySiweMessage).not.toHaveBeenCalled();
  });

  // ── 10. Uniform failure shape ─────────────────────────────────

  it('returns identical failure shape for all error types (no info leak)', async () => {
    const cfg = createMockConfig();

    const failures: Array<{ success: boolean; address?: string }> = [];

    // Nonce consume returns null (failed)
    const nm1 = createMockNonceManager(null);
    const v1 = new SiweVerifier(nm1, cfg);
    failures.push(await v1.verify(VALID_MESSAGE, VALID_SIGNATURE, VALID_NONCE));

    // Domain failure
    const cfgBadDomain = createMockConfig({ domainAllowed: false });
    const v2 = new SiweVerifier(createMockNonceManager('1'), cfgBadDomain);
    failures.push(await v2.verify(VALID_MESSAGE, VALID_SIGNATURE, VALID_NONCE));

    // Signature failure
    mockVerifySiweMessage.mockResolvedValueOnce(false);
    const v3 = new SiweVerifier(createMockNonceManager('1'), createMockConfig());
    failures.push(await v3.verify(VALID_MESSAGE, VALID_SIGNATURE, VALID_NONCE));

    // Malformed (missing address → wellFormed false → no consume)
    mockParseSiweMessage.mockReturnValueOnce(wellFormedFields({ address: undefined }));
    const v4 = new SiweVerifier(createMockNonceManager('1'), createMockConfig());
    failures.push(await v4.verify('garbage', VALID_SIGNATURE, VALID_NONCE));

    // ALL failures must be identical shape
    for (const f of failures) {
      expect(f).toEqual({ success: false });
      expect(Object.keys(f)).toEqual(['success']);
    }
  });

  // ── 11. Nonce consumed even when signature invalid ────────────

  it('consumes nonce even when signature verification fails (replay prevention)', async () => {
    mockVerifySiweMessage.mockResolvedValueOnce(false);

    const cfg = createMockConfig();
    verifier = new SiweVerifier(nonceManager, cfg);

    await verifier.verify(VALID_MESSAGE, VALID_SIGNATURE, VALID_NONCE);

    // Nonce must have been consumed regardless of signature outcome
    expect(nonceManager.consume).toHaveBeenCalledWith(VALID_NONCE);
    expect(nonceManager.consume).toHaveBeenCalledTimes(1);
  });

  // ── 12. Temporal validation — expirationTime in the past ────────
  //
  // The message IS well-formed (all 7 required EIP-4361 fields present), so
  // the wellFormed gate passes and nonceManager.consume IS called. Only
  // timeValid fails — the expiration has already elapsed.

  it('fails when expirationTime is in the past (timeValid = false)', async () => {
    mockParseSiweMessage.mockReturnValueOnce(
      wellFormedFields({ expirationTime: new Date(Date.now() - 60_000) }),
    );

    const cfg = createMockConfig();
    verifier = new SiweVerifier(nonceManager, cfg);

    const result = await verifier.verify(VALID_MESSAGE, VALID_SIGNATURE, VALID_NONCE);

    expect(result).toEqual({ success: false });
    // Message is well-formed → nonce IS consumed (anti-replay contract)
    expect(nonceManager.consume).toHaveBeenCalledWith(VALID_NONCE);
    expect(nonceManager.consume).toHaveBeenCalledTimes(1);
  });

  // ── 13. Temporal validation — notBefore in the future ────────────
  //
  // Message is well-formed, expirationTime is valid (future), but notBefore
  // is still in the future → the client should not be accepted yet.
  // timeValid is false even though hasExpiration is true.

  it('fails when notBefore is in the future (timeValid = false, expiration future)', async () => {
    mockParseSiweMessage.mockReturnValueOnce(
      wellFormedFields({
        notBefore: new Date(Date.now() + 60_000),
        // expirationTime stays as the default future value from wellFormedFields()
      }),
    );

    const cfg = createMockConfig();
    verifier = new SiweVerifier(nonceManager, cfg);

    const result = await verifier.verify(VALID_MESSAGE, VALID_SIGNATURE, VALID_NONCE);

    expect(result).toEqual({ success: false });
    // Message is well-formed → nonce IS consumed
    expect(nonceManager.consume).toHaveBeenCalledWith(VALID_NONCE);
    expect(nonceManager.consume).toHaveBeenCalledTimes(1);
  });

  // ── 14. Temporal happy path — notBefore in the past + future expiry ─
  //
  // Complements the existing happy path (test 1) by explicitly confirming
  // that a message with a past notBefore + future expirationTime succeeds.
  // This pins that temporal validation does NOT break the valid-token case.

  it('succeeds when notBefore is in the past and expirationTime is in the future', async () => {
    mockParseSiweMessage.mockReturnValueOnce(
      wellFormedFields({
        notBefore: new Date(Date.now() - 60_000),
        expirationTime: new Date(Date.now() + 10 * 60 * 1000),
      }),
    );

    const cfg = createMockConfig();
    verifier = new SiweVerifier(nonceManager, cfg);

    const result = await verifier.verify(VALID_MESSAGE, VALID_SIGNATURE, VALID_NONCE);

    expect(result).toEqual({ success: true, address: VALID_ADDRESS });
  });

  // ── 15. Verbose auth log — integration debugging gate ─────────
  //
  // Defense-in-depth: a per-check breakdown is logged ONLY when BOTH
  // `nodeEnv !== 'production'` AND `siweVerboseAuthLog === true`.
  // Production NEVER reveals the failing check (uniform log preserved).
  // The client-facing `result` is invariant in all cases.

  describe('verbose auth log (integration debugging)', () => {
    beforeEach(() => {
      loggerMock.warn.mockClear();
      loggerMock.info.mockClear();
    });

    it('emits per-check details on failure when flag ON and nodeEnv != production', async () => {
      const cfg = createMockConfig({
        nodeEnv: 'test',
        siweVerboseAuthLog: true,
        domainAllowed: false, // force a failure path
      });
      verifier = new SiweVerifier(nonceManager, cfg);

      const result = await verifier.verify(VALID_MESSAGE, VALID_SIGNATURE, VALID_NONCE);

      expect(result).toEqual({ success: false });
      expect(loggerMock.warn).toHaveBeenCalledTimes(1);
      const [action, payload] = loggerMock.warn.mock.calls[0] as [string, Record<string, unknown>];
      expect(action).toBe('auth:failed');
      expect(payload.reason).toBe('verification_failed');
      // Verbose payload MUST include per-check booleans
      expect(payload).toHaveProperty('nonceValid');
      expect(payload).toHaveProperty('sigValid');
      expect(payload).toHaveProperty('domainValid', false);
      expect(payload).toHaveProperty('chainValid');
      expect(payload).toHaveProperty('uriValid');
      expect(payload).toHaveProperty('hasExpiration');
      expect(payload).toHaveProperty('timeValid');
      expect(payload).toHaveProperty('hasAddress');
    });

    it('keeps uniform log when flag ON but nodeEnv = production (defense-in-depth)', async () => {
      const cfg = createMockConfig({
        nodeEnv: 'production',
        siweVerboseAuthLog: true, // flag is ON but prod must win
        domainAllowed: false,
      });
      verifier = new SiweVerifier(nonceManager, cfg);

      const result = await verifier.verify(VALID_MESSAGE, VALID_SIGNATURE, VALID_NONCE);

      expect(result).toEqual({ success: false });
      expect(loggerMock.warn).toHaveBeenCalledTimes(1);
      const [action, payload] = loggerMock.warn.mock.calls[0] as [string, Record<string, unknown>];
      expect(action).toBe('auth:failed');
      // Uniform payload: ONLY `reason`, no per-check leaks
      expect(Object.keys(payload).sort()).toEqual(['reason']);
    });

    it('keeps uniform log when flag OFF in non-production (default behaviour)', async () => {
      const cfg = createMockConfig({
        nodeEnv: 'test',
        siweVerboseAuthLog: false,
        domainAllowed: false,
      });
      verifier = new SiweVerifier(nonceManager, cfg);

      const result = await verifier.verify(VALID_MESSAGE, VALID_SIGNATURE, VALID_NONCE);

      expect(result).toEqual({ success: false });
      const [, payload] = loggerMock.warn.mock.calls[0] as [string, Record<string, unknown>];
      expect(Object.keys(payload).sort()).toEqual(['reason']);
    });

    it('does NOT log warn on success even with verbose flag ON', async () => {
      const cfg = createMockConfig({ nodeEnv: 'test', siweVerboseAuthLog: true });
      verifier = new SiweVerifier(nonceManager, cfg);

      const result = await verifier.verify(VALID_MESSAGE, VALID_SIGNATURE, VALID_NONCE);

      expect(result).toEqual({ success: true, address: VALID_ADDRESS });
      expect(loggerMock.warn).not.toHaveBeenCalled();
      expect(loggerMock.info).toHaveBeenCalledWith('auth:success', { address: VALID_ADDRESS });
    });

    it('verbose payload NEVER leaks sensitive values (only booleans)', async () => {
      const cfg = createMockConfig({
        nodeEnv: 'test',
        siweVerboseAuthLog: true,
        domainAllowed: false,
      });
      verifier = new SiweVerifier(nonceManager, cfg);

      await verifier.verify(VALID_MESSAGE, VALID_SIGNATURE, VALID_NONCE);

      const [, payload] = loggerMock.warn.mock.calls[0] as [string, Record<string, unknown>];
      const serialised = JSON.stringify(payload);
      // No domain, uri, address, signature or nonce values in payload
      expect(serialised).not.toContain('cryptoduels.gg');
      expect(serialised).not.toContain('https://');
      expect(serialised).not.toContain(VALID_ADDRESS);
      expect(serialised).not.toContain(VALID_SIGNATURE);
      expect(serialised).not.toContain(VALID_NONCE);
    });

    // ── Regression guard: verbose flag covers the malformed-message path ──
    //
    // When parseSiweMessage returns an object with a missing required field,
    // the wellFormed gate is false and the entire inner block is skipped —
    // every boolean stays at its initial false. Verbose mode must still emit
    // the full payload so the integration log clearly shows "everything failed
    // because the message was malformed". Without this test, a future refactor
    // could short-circuit the verbose branch on the wellFormed=false path.

    it('verbose flag still emits booleans when message is malformed (missing issuedAt)', async () => {
      mockParseSiweMessage.mockReturnValueOnce(wellFormedFields({ issuedAt: undefined }));
      const cfg = createMockConfig({ nodeEnv: 'test', siweVerboseAuthLog: true });
      verifier = new SiweVerifier(nonceManager, cfg);

      const result = await verifier.verify('garbage', VALID_SIGNATURE, VALID_NONCE);

      expect(result).toEqual({ success: false });
      expect(loggerMock.warn).toHaveBeenCalledTimes(1);
      const [action, payload] = loggerMock.warn.mock.calls[0] as [string, Record<string, unknown>];
      expect(action).toBe('auth:failed');
      // All booleans must be present and false; hasAddress must be false too
      expect(payload).toMatchObject({
        reason: 'verification_failed',
        nonceValid: false,
        sigValid: false,
        domainValid: false,
        chainValid: false,
        uriValid: false,
        hasExpiration: false,
        timeValid: false,
        hasAddress: false,
      });
    });
  });

  // ── 17. EIP-1271 smart contract wallet support ──────────────
  //
  // verifySiweMessage auto-detects EOA vs EIP-1271. This test confirms
  // that a smart contract wallet signature is accepted when verifySiweMessage
  // returns true (simulating successful EIP-1271 verification).

  it('verifySiweMessage handles smart contract wallet (EIP-1271)', async () => {
    mockVerifySiweMessage.mockResolvedValueOnce(true);

    const cfg = createMockConfig();
    verifier = new SiweVerifier(nonceManager, cfg);

    const result = await verifier.verify(VALID_MESSAGE, VALID_SIGNATURE, VALID_NONCE);

    expect(result).toEqual({ success: true, address: VALID_ADDRESS });
    expect(mockVerifySiweMessage).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ message: VALID_MESSAGE, signature: VALID_SIGNATURE }),
    );
  });

  // ─── Stryker campaign round: siwe.ts survivors (78.38% baseline) ─────

  describe('chain selection + client cache (L57-L79)', () => {
    /**
     * MK-S-1 — L58 Conditional/Equality/L57 Block on resolveChain:
     * chain 202601 must resolve the Saigon RPC chain; the public client is
     * built lazily and cached (L72 → "true" would rebuild it per call).
     */
    it('saigon chainId resolves the saigon RPC chain and the client is cached', async () => {
      const { createPublicClient } = await import('viem');
      vi.mocked(createPublicClient).mockClear();
      const cfg = createMockConfig({ chainId: 202601 });
      mockParseSiweMessage.mockReturnValue(wellFormedFields({ chainId: 202601 }));
      const v = new SiweVerifier(createMockNonceManager('1'), cfg);

      const ok = await v.verify(VALID_MESSAGE, VALID_SIGNATURE, VALID_NONCE);
      expect(ok.success).toBe(true);

      const calls = vi.mocked(createPublicClient).mock.calls;
      expect(calls).toHaveLength(1);
      const opts = calls[0][0] as {
        chain?: { id?: number; rpcUrls?: { default?: { http?: string[] } } };
      };
      expect(opts.chain?.id).toBe(202601);
      expect(opts.chain?.rpcUrls?.default?.http?.[0]).toContain('saigon');

      // Second verify must reuse the cached client (L72 → "true" rebuilds).
      await v.verify(VALID_MESSAGE, VALID_SIGNATURE, VALID_NONCE);
      expect(vi.mocked(createPublicClient).mock.calls).toHaveLength(1);
    });

    /**
     * MK-S-2 — the default branch (L58 → "false" skips Saigon even for 202601):
     * mainnet chainId resolves the Ronin RPC chain.
     */
    it('mainnet chainId resolves the ronin RPC chain', async () => {
      const { createPublicClient } = await import('viem');
      const cfg = createMockConfig({ chainId: 2020 });
      const v = new SiweVerifier(createMockNonceManager('1'), cfg);

      await v.verify(VALID_MESSAGE, VALID_SIGNATURE, VALID_NONCE);

      const opts = vi.mocked(createPublicClient).mock.calls.at(-1)?.[0] as {
        chain?: { id?: number; rpcUrls?: { default?: { http?: string[] } } };
      };
      expect(opts.chain?.id).toBe(2020);
      expect(opts.chain?.rpcUrls?.default?.http?.[0]).toContain('alchemy');
    });
  });

  describe('wellFormed gate per-field pinning (L105-L112)', () => {
    const requiredFields = [
      'address',
      'domain',
      'uri',
      'version',
      'nonce',
      'chainId',
      'issuedAt',
    ] as const;

    /**
     * MK-S-3 — every `&&`/conditional drop in the wellFormed conjunction must
     * be caught: with exactly one required field missing the nonce must NOT
     * be consumed and no verification may run (DoS pin, per field).
     */
    it.each(requiredFields)(
      'missing required field %s never reaches nonce consume',
      async (field) => {
        const cfg = createMockConfig();
        const nm = createMockNonceManager('1');
        mockParseSiweMessage.mockReturnValue(wellFormedFields({ [field]: undefined }));
        const v = new SiweVerifier(nm, cfg);

        const result = await v.verify(VALID_MESSAGE, VALID_SIGNATURE, VALID_NONCE);

        expect(result).toEqual({ success: false });
        expect(nm.consume).not.toHaveBeenCalled();
        expect(mockVerifySiweMessage).not.toHaveBeenCalled();
      },
    );
  });

  describe('temporal window boundaries (L136-L139)', () => {
    /**
     * MK-S-4 — L138 EqualityOperator `>` → `>=`: a token expiring at exactly
     * `now` is expired (the old siwe lib used a strict expiry check).
     */
    it('expirationTime exactly at now is rejected', async () => {
      vi.useFakeTimers();
      try {
        const now = new Date('2026-09-01T12:00:00.000Z');
        vi.setSystemTime(now);
        const cfg = createMockConfig();
        mockParseSiweMessage.mockReturnValue(wellFormedFields({ expirationTime: now }));
        const v = new SiweVerifier(createMockNonceManager('1'), cfg);

        const result = await v.verify(VALID_MESSAGE, VALID_SIGNATURE, VALID_NONCE);
        expect(result).toEqual({ success: false });
      } finally {
        vi.useRealTimers();
      }
    });

    /**
     * MK-S-5 — L139 EqualityOperator `<=` → `<`: a token whose notBefore is
     * exactly `now` is already valid (inclusive lower bound).
     */
    it('notBefore exactly at now is accepted', async () => {
      vi.useFakeTimers();
      try {
        const now = new Date('2026-09-01T12:00:00.000Z');
        vi.setSystemTime(now);
        const cfg = createMockConfig();
        mockParseSiweMessage.mockReturnValue(
          wellFormedFields({
            notBefore: now,
            expirationTime: new Date(now.getTime() + 60_000),
          }),
        );
        const v = new SiweVerifier(createMockNonceManager('1'), cfg);

        const result = await v.verify(VALID_MESSAGE, VALID_SIGNATURE, VALID_NONCE);
        expect(result).toEqual({ success: true, address: VALID_ADDRESS });
      } finally {
        vi.useRealTimers();
      }
    });
  });

  // ── 18. verifySiweMessage called with message + signature only ──────
  //
  // viem 2.56.3 does not accept an extra canonical-strictness flag — the
  // property was silently dropped by the previous TypeScript cast.
  // Canonical validation is handled by SiweVerifier: chainId match,
  // domain allowlist, URI allowlist, expiration/notBefore, and nonce
  // consume-once. This test confirms the call shape has NO extra options.

  it('verifySiweMessage is called with only message and signature', async () => {
    const cfg = createMockConfig();
    verifier = new SiweVerifier(nonceManager, cfg);

    await verifier.verify(VALID_MESSAGE, VALID_SIGNATURE, VALID_NONCE);

    expect(mockVerifySiweMessage).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        message: VALID_MESSAGE,
        signature: VALID_SIGNATURE,
      }),
    );
    // Extract the actual options object and assert no extra keys
    const callArgs = mockVerifySiweMessage.mock.calls[0] as [unknown, Record<string, unknown>];
    const optsKeys = Object.keys(callArgs[1]);
    expect(optsKeys).toEqual(['message', 'signature']);
  });

  describe('zero-address gate (L175)', () => {
    /**
     * MK-S-6 — the `address.toLowerCase() !== ZERO_ADDRESS` clause must hold
     * even if every other check passes (kills the →true and toUpperCase
     * mutations that would admit the zero address).
     */
    it('the zero address is rejected even when signature verification passes', async () => {
      const cfg = createMockConfig();
      mockParseSiweMessage.mockReturnValue(
        wellFormedFields({ address: '0x0000000000000000000000000000000000000000' }),
      );
      const v = new SiweVerifier(createMockNonceManager('1'), cfg);

      const result = await v.verify(VALID_MESSAGE, VALID_SIGNATURE, VALID_NONCE);

      expect(result).toEqual({ success: false });
      expect(loggerMock.info).not.toHaveBeenCalledWith('auth:success', expect.anything());
    });
  });
});
