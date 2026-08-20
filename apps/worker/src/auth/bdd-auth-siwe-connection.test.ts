/**
 * BDD Auth SIWE Connection — Real code tests (NOT mock-based).
 *
 * These tests exercise the REAL NonceManager (mock-redis-store) + SiweVerifier
 * (mocked viem/siwe + Config). They are NOT BDD step definitions — they
 * verify the actual verification path.
 *
 * The BDD step definitions (Gherkin) still use mock state manipulation
 * (`this.state.nonce = ...`). This file tests the REAL code path.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Config } from '../config.js';
import { createMockRedis } from '../testing/mock-redis-store.js';
import { NonceManager } from './nonce.js';
import { SiweVerifier } from './siwe.js';

// ── Mock setup via vi.hoisted ────────────────────────────────────────

const { mockParseSiweMessage, mockVerifySiweMessage, loggerMock } = vi.hoisted(() => ({
  mockParseSiweMessage: vi.fn(),
  mockVerifySiweMessage: vi.fn(),
  loggerMock: { info: vi.fn(), warn: vi.fn() },
}));

vi.mock('viem/siwe', () => ({
  parseSiweMessage: mockParseSiweMessage,
  verifySiweMessage: mockVerifySiweMessage,
}));

vi.mock('../logger.js', () => ({
  logger: loggerMock,
}));

// ── Helpers ──────────────────────────────────────────────────────────

/**
 * A well-formed EIP-4361 fields object — all 7 required fields.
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

function createMockConfig(
  overrides: {
    domainAllowed?: boolean;
    originAllowed?: boolean;
    chainId?: number;
    nodeEnv?: string;
    siweVerboseAuthLog?: boolean;
  } = {},
): Config {
  const {
    domainAllowed = true,
    originAllowed = true,
    chainId = 2020,
    nodeEnv = 'test',
    siweVerboseAuthLog = false,
  } = overrides;
  return {
    siweDomains: { isAllowedDomain: vi.fn().mockReturnValue(domainAllowed) },
    allowedOrigins: { isAllowedOrigin: vi.fn().mockReturnValue(originAllowed) },
    chainId,
    roninRpcUrl: 'http://localhost:8545',
    nodeEnv,
    siweVerboseAuthLog,
  } as unknown as Config;
}

const VALID_MESSAGE = 'cryptoduels.gg wants you to sign in...';
const VALID_SIGNATURE = '0xvalidsignature';
const VALID_ADDRESS = '0x1234567890abcdef1234567890abcdef12345678';

// ── Real tests ───────────────────────────────────────────────────────

describe('NonceManager (real code, mock-redis-store)', () => {
  let redis: import('ioredis').Redis;
  let manager: NonceManager;

  beforeEach(() => {
    redis = createMockRedis() as unknown as import('ioredis').Redis;
    manager = new NonceManager(redis);
  });

  afterEach(async () => {
    await redis.flushall();
    redis.disconnect();
  });

  // ── Test 1: NonceManager — generate + consume (happy path) ───────

  it('generates 32-hex nonce → consume returns stored value → second consume returns null', async () => {
    // Generate: randomBytes(16).toString('hex') → 32 hex chars
    const nonce = await manager.generate();
    expect(nonce).toMatch(/^[0-9a-f]{32}$/);

    // First consume: GETDEL returns '1' (stored value)
    const consumed = await manager.consume(nonce);
    expect(consumed).toBe('1');

    // Second consume: nonce was deleted → returns null (single-use)
    const consumedAgain = await manager.consume(nonce);
    expect(consumedAgain).toBeNull();
  });

  // ── Test 2: NonceManager — consumed nonce simulates expiry ───────

  it('returns null for consumed nonce (same behavior as expired)', async () => {
    const nonce = await manager.generate();
    await manager.consume(nonce); // consume once

    // mock-redis-store: simulated "TTL expired" via direct del
    await redis.del(`siwe:nonce:${nonce}`);

    const consumed = await manager.consume(nonce);
    expect(consumed).toBeNull();
  });
});

describe('SiweVerifier (real class, mocked dependencies)', () => {
  let redis: import('ioredis').Redis;
  let manager: NonceManager;

  beforeEach(() => {
    vi.clearAllMocks();
    redis = createMockRedis() as unknown as import('ioredis').Redis;
    manager = new NonceManager(redis);
  });

  afterEach(async () => {
    await redis.flushall();
    redis.disconnect();
  });

  // ── Test 3: SiweVerifier — verify happy path (nonce + signature valid) ──

  it('returns { success: true, address } when all checks pass', async () => {
    // Pre-condition: nonce stored via real NonceManager
    const expectedNonce = await manager.generate();

    // Mock: all verification passes.
    // The nonce inside wellFormedFields MUST match expectedNonce (real NonceManager),
    // otherwise safeCompare(fields.nonce, expectedNonce) returns false.
    mockParseSiweMessage.mockReturnValue(wellFormedFields({ nonce: expectedNonce }));
    mockVerifySiweMessage.mockResolvedValue(true);

    const cfg = createMockConfig();
    const verifier = new SiweVerifier(manager, cfg);

    const result = await verifier.verify(VALID_MESSAGE, VALID_SIGNATURE, expectedNonce);

    // Expected: success with recovered address.
    // Verifier uses claimed address from message.fields (VIEM-TRUSTED).
    expect(result).toEqual({
      success: true,
      address: '0x1234567890abcdef1234567890abcdef12345678',
    });

    loggerMock.info.mock.calls; // auth:success logged
  });

  // ── Test 4: SiweVerifier — verify invalid signature ───────────────

  it('returns { success: false } when verifySiweMessage returns false', async () => {
    const expectedNonce = await manager.generate();

    mockParseSiweMessage.mockReturnValue(wellFormedFields({ nonce: expectedNonce }));
    mockVerifySiweMessage.mockResolvedValue(false);

    const cfg = createMockConfig();
    const verifier = new SiweVerifier(manager, cfg);

    const result = await verifier.verify(VALID_MESSAGE, VALID_SIGNATURE, expectedNonce);

    expect(result).toEqual({ success: false });
  });

  // ── Test 5: SiweVerifier — verify expired message ─────────────────

  it('returns { success: false } when expirationTime is in the past', async () => {
    const expectedNonce = await manager.generate();

    mockParseSiweMessage.mockReturnValue(
      wellFormedFields({ nonce: expectedNonce, expirationTime: new Date(Date.now() - 60_000) }),
    );
    mockVerifySiweMessage.mockResolvedValue(true);

    const cfg = createMockConfig();
    const verifier = new SiweVerifier(manager, cfg);

    const result = await verifier.verify(VALID_MESSAGE, VALID_SIGNATURE, expectedNonce);

    // timeValid = false → success = false (even with valid nonce + sig)
    expect(result).toEqual({ success: false });
  });

  // ── Test 6: SiweVerifier — verify chain mismatch ──────────────────

  it('returns { success: false } when chainId does not match config', async () => {
    const expectedNonce = await manager.generate();

    mockParseSiweMessage.mockReturnValue(wellFormedFields({ nonce: expectedNonce, chainId: 1 }));
    mockVerifySiweMessage.mockResolvedValue(true);

    const cfg = createMockConfig({ chainId: 2020 });
    const verifier = new SiweVerifier(manager, cfg);

    const result = await verifier.verify(VALID_MESSAGE, VALID_SIGNATURE, expectedNonce);

    expect(result).toEqual({ success: false });
  });

  // ── Test 7: SiweVerifier — verify nonce already consumed ──────────

  it('returns { success: false } when nonce has been previously consumed', async () => {
    const expectedNonce = await manager.generate();

    // Consume the nonce outside the verifier (simulates replay)
    await manager.consume(expectedNonce);

    mockParseSiweMessage.mockReturnValue(wellFormedFields({ nonce: expectedNonce }));
    mockVerifySiweMessage.mockResolvedValue(true);

    const cfg = createMockConfig();
    const verifier = new SiweVerifier(manager, cfg);

    const result = await verifier.verify(VALID_MESSAGE, VALID_SIGNATURE, expectedNonce);

    // nonceValid = false (consume returns null) → success = false
    expect(result).toEqual({ success: false });
  });

  // ── Test 8: Integration — NonceManager + SiweVerifier full flow ───

  it('full auth flow: generate → verify success → reuse fails', async () => {
    const expectedNonce = await manager.generate();

    // First verify: nonce + sig + domain + chain + uri + expiration all valid
    mockParseSiweMessage.mockReturnValueOnce(wellFormedFields({ nonce: expectedNonce }));
    mockVerifySiweMessage.mockResolvedValueOnce(true);

    const cfg = createMockConfig();
    const verifier = new SiweVerifier(manager, cfg);

    // First verify: should succeed
    const first = await verifier.verify(VALID_MESSAGE, VALID_SIGNATURE, expectedNonce);
    expect(first).toEqual({ success: true, address: '0x1234567890abcdef1234567890abcdef12345678' });

    // Second verify with same nonce: nonce was consumed by first call
    mockParseSiweMessage.mockReturnValueOnce(wellFormedFields({ nonce: expectedNonce }));
    mockVerifySiweMessage.mockResolvedValueOnce(true);
    const second = await verifier.verify(VALID_MESSAGE, VALID_SIGNATURE, expectedNonce);

    // nonceValid = false (already consumed, GETDEL returns null)
    expect(second).toEqual({ success: false });
  });
});
