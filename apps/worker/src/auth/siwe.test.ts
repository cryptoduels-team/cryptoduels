/**
 * SiweVerifier tests — message parsing, nonce, domain, chain, URI, expiration, signature.
 *
 * RED phase: all tests define the expected interface contract.
 * Mocks: SiweMessage (siwe package), NonceManager, Config subset.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Config } from '../config.js';
import type { NonceManager } from './nonce.js';
import { SiweVerifier } from './siwe.js';

// ── Mock SiweMessage ────────────────────────────────────────────────

/** Test-only global flag to make SiweMessage constructor throw */
declare global {
  var __siweConstructorThrows: boolean;
}

/** Shape of mock SiweMessage instance */
interface MockSiweInstance {
  nonce: string;
  domain: string;
  uri: string;
  chainId: number;
  expirationTime: string | undefined;
  verify: ReturnType<typeof vi.fn>;
}

const mockVerify = vi.fn();

vi.mock('siwe', () => {
  // Use a regular function (not arrow) so `new` works correctly
  const MockSiweMessage = vi.fn().mockImplementation(function (this: MockSiweInstance) {
    if (globalThis.__siweConstructorThrows) {
      throw new Error('Invalid SIWE message');
    }
    this.nonce = 'valid-nonce-abc';
    this.domain = 'cryptoduels.gg';
    this.uri = 'https://cryptoduels.gg';
    this.chainId = 2020;
    this.expirationTime = '2026-12-31T23:59:59Z';
    this.verify = mockVerify;
  });
  return { SiweMessage: MockSiweMessage };
});

// Capture logger calls so verbose-log tests can assert payloads.
// `vi.hoisted` defers the mock instance creation until after `vi.mock` hoists,
// avoiding the "Cannot access loggerMock before initialization" error.
const { loggerMock } = vi.hoisted(() => ({
  loggerMock: { info: vi.fn(), warn: vi.fn() },
}));
vi.mock('../logger.js', () => ({
  logger: loggerMock,
}));

// ── Helpers ─────────────────────────────────────────────────────────

function createMockNonceManager(consumeResult = true): NonceManager {
  return {
    generate: vi.fn().mockReturnValue('some-nonce'),
    consume: vi.fn().mockReturnValue(consumeResult),
    has: vi.fn().mockReturnValue(true),
    stop: vi.fn(),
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

// ── Tests ───────────────────────────────────────────────────────────

describe('SiweVerifier', () => {
  let nonceManager: NonceManager;
  let verifier: SiweVerifier;

  beforeEach(() => {
    vi.clearAllMocks();
    globalThis.__siweConstructorThrows = false;

    nonceManager = createMockNonceManager(true);

    mockVerify.mockResolvedValue({
      success: true,
      data: { address: VALID_ADDRESS },
    });
  });

  afterEach(() => {
    globalThis.__siweConstructorThrows = false;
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
    nonceManager = createMockNonceManager(false);
    const cfg = createMockConfig();
    verifier = new SiweVerifier(nonceManager, cfg);

    const result = await verifier.verify(VALID_MESSAGE, VALID_SIGNATURE, VALID_NONCE);

    expect(result).toEqual({ success: false });
  });

  // ── 3. Nonce mismatch ─────────────────────────────────────────

  it('fails when expected nonce does not match message nonce', async () => {
    const cfg = createMockConfig();
    verifier = new SiweVerifier(nonceManager, cfg);

    // Pass a different nonce than what SiweMessage.nonce returns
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
    // Config expects chain 1 but message has chain 2020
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
    // Override the mock to return undefined expirationTime.
    // Cast: the siwe constructor signature is wider than our mock instance shape;
    // the test only exercises fields populated by this implementation.
    const { SiweMessage } = await import('siwe');
    vi.mocked(SiweMessage).mockImplementationOnce(function (this: MockSiweInstance) {
      this.nonce = VALID_NONCE;
      this.domain = 'cryptoduels.gg';
      this.uri = 'https://cryptoduels.gg';
      this.chainId = 2020;
      this.expirationTime = undefined;
      this.verify = mockVerify;
    } as unknown as (param: string | Partial<import('siwe').SiweMessage>) => void);

    const cfg = createMockConfig();
    verifier = new SiweVerifier(nonceManager, cfg);

    const result = await verifier.verify(VALID_MESSAGE, VALID_SIGNATURE, VALID_NONCE);

    expect(result).toEqual({ success: false });
  });

  // ── 8. Invalid signature ──────────────────────────────────────

  it('fails when message.verify returns success false', async () => {
    mockVerify.mockResolvedValueOnce({
      success: false,
      data: { address: VALID_ADDRESS },
    });

    const cfg = createMockConfig();
    verifier = new SiweVerifier(nonceManager, cfg);

    const result = await verifier.verify(VALID_MESSAGE, VALID_SIGNATURE, VALID_NONCE);

    expect(result).toEqual({ success: false });
  });

  // ── 9. Malformed message string ───────────────────────────────

  it('fails when SiweMessage constructor throws', async () => {
    globalThis.__siweConstructorThrows = true;

    const cfg = createMockConfig();
    verifier = new SiweVerifier(nonceManager, cfg);

    const result = await verifier.verify('garbage-message', VALID_SIGNATURE, VALID_NONCE);

    expect(result).toEqual({ success: false });
  });

  // ── 10. Uniform failure shape ─────────────────────────────────

  it('returns identical failure shape for all error types (no info leak)', async () => {
    const cfg = createMockConfig();

    // Collect failure results from different error conditions
    const failures: Array<{ success: boolean; address?: string }> = [];

    // Nonce failure
    const nm1 = createMockNonceManager(false);
    const v1 = new SiweVerifier(nm1, cfg);
    failures.push(await v1.verify(VALID_MESSAGE, VALID_SIGNATURE, VALID_NONCE));

    // Domain failure
    const cfgBadDomain = createMockConfig({ domainAllowed: false });
    const v2 = new SiweVerifier(createMockNonceManager(true), cfgBadDomain);
    failures.push(await v2.verify(VALID_MESSAGE, VALID_SIGNATURE, VALID_NONCE));

    // Signature failure
    mockVerify.mockResolvedValueOnce({ success: false, data: { address: VALID_ADDRESS } });
    const v3 = new SiweVerifier(createMockNonceManager(true), createMockConfig());
    failures.push(await v3.verify(VALID_MESSAGE, VALID_SIGNATURE, VALID_NONCE));

    // Parse failure
    globalThis.__siweConstructorThrows = true;
    const v4 = new SiweVerifier(createMockNonceManager(true), createMockConfig());
    failures.push(await v4.verify('garbage', VALID_SIGNATURE, VALID_NONCE));
    globalThis.__siweConstructorThrows = false;

    // ALL failures must be identical shape
    for (const f of failures) {
      expect(f).toEqual({ success: false });
      expect(Object.keys(f)).toEqual(['success']);
    }
  });

  // ── 11. Nonce consumed even when signature invalid ────────────

  it('consumes nonce even when signature verification fails (replay prevention)', async () => {
    mockVerify.mockResolvedValueOnce({
      success: false,
      data: { address: VALID_ADDRESS },
    });

    const cfg = createMockConfig();
    verifier = new SiweVerifier(nonceManager, cfg);

    await verifier.verify(VALID_MESSAGE, VALID_SIGNATURE, VALID_NONCE);

    // Nonce must have been consumed regardless of signature outcome
    expect(nonceManager.consume).toHaveBeenCalledWith(VALID_NONCE);
    expect(nonceManager.consume).toHaveBeenCalledTimes(1);
  });

  // ── 12. Verbose auth log — integration debugging gate ─────────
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

    // ── Regression guard: verbose flag covers the parse-throw path ──
    //
    // When `SiweMessage` constructor throws (malformed message), the entire
    // `try` block aborts BEFORE any boolean is set. Every flag stays at its
    // initial `false`. Verbose mode must still emit the full payload so the
    // integration log clearly shows "everything failed because parse threw".
    // Without this test, a future refactor could short-circuit the verbose
    // branch on the catch path and we wouldn't notice.

    it('verbose flag still emits booleans when SiweMessage parse throws', async () => {
      globalThis.__siweConstructorThrows = true;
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
        hasAddress: false,
      });
    });
  });
});
