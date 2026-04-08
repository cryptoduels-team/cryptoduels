/**
 * SiweVerifier tests — message parsing, nonce, domain, chain, URI, expiration, signature.
 *
 * RED phase: all tests define the expected interface contract.
 * Mocks: SiweMessage (siwe package), NonceManager, Config subset.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { SiweVerifier } from './siwe.js';
import type { NonceManager } from './nonce.js';

// ── Mock SiweMessage ────────────────────────────────────────────────

const mockVerify = vi.fn();

vi.mock('siwe', () => {
  // Use a regular function (not arrow) so `new` works correctly
  const MockSiweMessage = vi.fn().mockImplementation(function (this: any) {
    if ((globalThis as any).__siweConstructorThrows) {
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

// Suppress logger output in tests
vi.mock('../logger.js', () => ({
  logger: { info: vi.fn(), warn: vi.fn() },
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

function createMockConfig(overrides: {
  domainAllowed?: boolean;
  originAllowed?: boolean;
  chainId?: number;
} = {}) {
  const { domainAllowed = true, originAllowed = true, chainId = 2020 } = overrides;
  return {
    siweDomains: {
      isAllowedDomain: vi.fn().mockReturnValue(domainAllowed),
    },
    allowedOrigins: {
      isAllowedOrigin: vi.fn().mockReturnValue(originAllowed),
    },
    chainId,
  } as any;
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
    (globalThis as any).__siweConstructorThrows = false;

    nonceManager = createMockNonceManager(true);

    mockVerify.mockResolvedValue({
      success: true,
      data: { address: VALID_ADDRESS },
    });
  });

  afterEach(() => {
    (globalThis as any).__siweConstructorThrows = false;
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
    expect(result).not.toHaveProperty('address');
  });

  // ── 3. Nonce mismatch ─────────────────────────────────────────

  it('fails when expected nonce does not match message nonce', async () => {
    const cfg = createMockConfig();
    verifier = new SiweVerifier(nonceManager, cfg);

    // Pass a different nonce than what SiweMessage.nonce returns
    const result = await verifier.verify(VALID_MESSAGE, VALID_SIGNATURE, 'different-nonce');

    expect(result).toEqual({ success: false });
    expect(result).not.toHaveProperty('address');
  });

  // ── 4. Wrong domain ───────────────────────────────────────────

  it('fails when domain is not in allowlist', async () => {
    const cfg = createMockConfig({ domainAllowed: false });
    verifier = new SiweVerifier(nonceManager, cfg);

    const result = await verifier.verify(VALID_MESSAGE, VALID_SIGNATURE, VALID_NONCE);

    expect(result).toEqual({ success: false });
    expect(result).not.toHaveProperty('address');
  });

  // ── 5. Wrong chainId ──────────────────────────────────────────

  it('fails when chainId does not match config', async () => {
    // Config expects chain 1 but message has chain 2020
    const cfg = createMockConfig({ chainId: 1 });
    verifier = new SiweVerifier(nonceManager, cfg);

    const result = await verifier.verify(VALID_MESSAGE, VALID_SIGNATURE, VALID_NONCE);

    expect(result).toEqual({ success: false });
    expect(result).not.toHaveProperty('address');
  });

  // ── 6. Invalid URI ────────────────────────────────────────────

  it('fails when URI is not in allowed origins', async () => {
    const cfg = createMockConfig({ originAllowed: false });
    verifier = new SiweVerifier(nonceManager, cfg);

    const result = await verifier.verify(VALID_MESSAGE, VALID_SIGNATURE, VALID_NONCE);

    expect(result).toEqual({ success: false });
    expect(result).not.toHaveProperty('address');
  });

  // ── 7. Missing expirationTime ─────────────────────────────────

  it('fails when expirationTime is missing', async () => {
    // Override the mock to return undefined expirationTime
    const { SiweMessage } = await import('siwe');
    (SiweMessage as any).mockImplementationOnce(function (this: any) {
      this.nonce = VALID_NONCE;
      this.domain = 'cryptoduels.gg';
      this.uri = 'https://cryptoduels.gg';
      this.chainId = 2020;
      this.expirationTime = undefined;
      this.verify = mockVerify;
    });

    const cfg = createMockConfig();
    verifier = new SiweVerifier(nonceManager, cfg);

    const result = await verifier.verify(VALID_MESSAGE, VALID_SIGNATURE, VALID_NONCE);

    expect(result).toEqual({ success: false });
    expect(result).not.toHaveProperty('address');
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
    expect(result).not.toHaveProperty('address');
  });

  // ── 9. Malformed message string ───────────────────────────────

  it('fails when SiweMessage constructor throws', async () => {
    (globalThis as any).__siweConstructorThrows = true;

    const cfg = createMockConfig();
    verifier = new SiweVerifier(nonceManager, cfg);

    const result = await verifier.verify('garbage-message', VALID_SIGNATURE, VALID_NONCE);

    expect(result).toEqual({ success: false });
    expect(result).not.toHaveProperty('address');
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
    (globalThis as any).__siweConstructorThrows = true;
    const v4 = new SiweVerifier(createMockNonceManager(true), createMockConfig());
    failures.push(await v4.verify('garbage', VALID_SIGNATURE, VALID_NONCE));
    (globalThis as any).__siweConstructorThrows = false;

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
});
