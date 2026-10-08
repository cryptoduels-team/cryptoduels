/**
 * Address normalization — the properties viem's `getAddress` gives us.
 *
 * These tests pin the HELPER, not the application: whether a call site should
 * store a checksummed or a lowercase spelling is a separate design decision (the
 * matchmaking queue and the session map use lowercase — see
 * handlers-normalize-address.test.ts). What is pinned here is what viem
 * guarantees, so the code relying on it can be reasoned about.
 *
 * The application-level consequence of a bad address — the SIWE claim is
 * CLIENT-CONTROLLED, so a wrong checksum can reach the auth path and must be
 * rejected actionably — lives in handlers-address-rejected.test.ts.
 */

import { getAddress } from 'viem';
import { describe, expect, it, vi } from 'vitest';
import { PLAYER_A } from '../__tests__/factories/constants.js';
import type { DuelStateManager } from '../duels/state.js';
import type { IMatchmakingQueue } from '../infra/interfaces.js';
import { handleAuthMessage } from './handlers.js';
import type { SessionManager } from './sessions.js';

// ── Mocks ──────────────────────────────────────────────────────────────

vi.mock('../logger.js', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
  WideEvent: class WideEvent {
    constructor(public action: string) {}
    add(_key: string, _value: unknown) {
      return this;
    }
    emit(_level: 'info' | 'warn' | 'error' | 'debug' | 'off') {}
    info() {}
    debug() {}
    warn() {}
    error() {}
  },
}));

// ── Helpers ────────────────────────────────────────────────────────────

function makeSessionManager() {
  return {
    register: vi.fn(),
    remove: vi.fn(),
    get: vi.fn(),
    notifyPlayer: vi.fn().mockReturnValue(true),
    notifyPlayers: vi.fn(),
    onlineCount: 0,
    values: vi.fn().mockReturnValue([]),
    entries: vi.fn().mockReturnValue([]),
    closeAll: vi.fn(),
  } as unknown as SessionManager;
}

function makeWsMock(_address: `0x${string}`) {
  return {
    authenticated: false,
    address: null as `0x${string}` | null,
    readyState: 1, // OPEN
    expectedNonce: '0xnonce123',
    authTimeout: undefined,
    releaseIpCapSlot: undefined,
    close: vi.fn(),
    send: vi.fn(),
    rateLimitViolations: 0,
  } as unknown as import('./types.js').AuthenticatedWebSocket;
}

// ── Tests ──────────────────────────────────────────────────────────────

describe('getAddress for checksum addresses', () => {
  it('HC.1 — getAddress normalizes mixed-case to EIP-55 checksum', () => {
    // Mixed-case address
    const mixed = '0xAAAaAaa1111BBBBbbb2222CCCCccc3333DDDDddd' as `0x${string}`;

    // getAddress should produce a consistent checksummed result
    const checksummed = getAddress(mixed);

    // Verify it's a valid 0x prefix + 40 hex chars
    expect(checksummed).toMatch(/^0x[0-9a-fA-F]{40}$/);

    // getAddress should be idempotent
    expect(getAddress(checksummed)).toBe(checksummed);

    // Mixed case and lowercase should produce the SAME checksummed result
    const lowercase = mixed.toLowerCase() as `0x${string}`;
    expect(getAddress(lowercase)).toBe(checksummed);
  });

  it('HC.2 — toLowerCase and getAddress produce different results for mixed-case', () => {
    const mixed = '0xAAAaAaa1111BBBBbbb2222CCCCccc3333DDDDddd' as `0x${string}`;

    const lower = mixed.toLowerCase();
    const checksummed = getAddress(mixed);

    // They should differ for mixed-case addresses
    expect(lower).not.toBe(checksummed);

    // But toLowerCase should be consistent with itself
    expect(mixed.toLowerCase()).toBe(lower);
  });
  it('HC.3 — SIWE auth stores lowercase address (system-wide convention)', async () => {
    // Storage stays lowercase: getAddress() (EIP-55 checksum) would break session
    // lookups because Map.get('0xde0B...') !== Map.get('0xde0b...'). Every
    // matchmaking/duel layer reads lowercase, so they all migrate together or not
    // at all.
    //
    // The claim itself is CLIENT-CONTROLLED — auth/siwe.ts verifies the signature
    // against the address written in the SIWE message — so a mixed-case spelling
    // with a WRONG checksum does reach this path. completeAuth now rejects it
    // before touching the session (see handlers-address-rejected.test.ts AR.1/AR.2).
    const lowercaseAddress = '0xaaaaaaa1111bbbbbbb2222ccccccc3333ddddddd' as `0x${string}`;
    const mixedCaseAddress = getAddress(lowercaseAddress);

    const siweVerifier = {
      verify: vi.fn().mockResolvedValue({
        success: true,
        address: mixedCaseAddress,
      }),
      publicClient: {} as unknown as import('viem').PublicClient,
      nonceManager: {} as unknown as import('../auth/nonce.js').NonceManager,
      cfg: {} as unknown as import('./handlers.js').HandlerDeps['config'],
      getPublicClient: vi.fn(),
    } as unknown as import('../auth/siwe.js').SiweVerifier;

    const sessions = makeSessionManager();
    const ws = makeWsMock(mixedCaseAddress);

    const deps = {
      redis: {} as unknown as import('ioredis').default,
      sessions,
      siweVerifier,
      matchmaking: {} as unknown as IMatchmakingQueue,
      duelCreator: {} as unknown as import('./handlers.js').HandlerDeps['duelCreator'],
      duelState: {} as unknown as DuelStateManager,
      config: {} as unknown as import('./handlers.js').HandlerDeps['config'],
      publicClient: {} as unknown as import('./handlers.js').HandlerDeps['publicClient'],
    };

    const authMessage = JSON.stringify({
      type: 'auth:siwe',
      payload: {
        message: `Sign in with Ethereum: ${mixedCaseAddress}`,
        signature: '0xsignature',
      },
    });

    await handleAuthMessage(ws, Buffer.from(authMessage), deps);

    expect(sessions.register).toHaveBeenCalledWith(lowercaseAddress, ws);
  });

  it('HC.4 — getAddress folds any casing into one checksummed spelling (helper property)', () => {
    // Mixed-case address
    const mixed = '0xAAAaAaa1111BBBBbbb2222CCCCccc3333DDDDddd' as `0x${string}`;

    // getAddress produces consistent checksummed key
    const key1 = getAddress(mixed);
    const key2 = getAddress(mixed.toLowerCase() as `0x${string}`);

    // Both should produce the same Redis key
    expect(key1).toBe(key2);

    // toLowerCase would produce different keys for different casings
    const lowerKey = mixed.toLowerCase();

    // But getAddress normalizes both to the same checksum
    expect(getAddress(lowerKey)).toBe(key1);
  });

  it('HC.5 — address already checksummed → getAddress is idempotent', () => {
    // PLAYER_A is already lowercase — getAddress should work fine
    const lower = PLAYER_A;
    const checksummed = getAddress(lower);

    // Should be a valid address
    expect(checksummed).toMatch(/^0x[0-9a-fA-F]{40}$/);

    // Calling getAddress again should return the same value
    expect(getAddress(checksummed)).toBe(checksummed);
  });

  it('HC.6 — getAddress yields one canonical spelling for a winner address (helper property)', () => {
    // Pins the helper only: this does NOT exercise handleDuelResolved. Whether a
    // winner is looked up by its lowercase or checksummed spelling is a call-site
    // decision, and today every layer uses lowercase (see HC.3).
    const mixedWinner = '0xAAAaAaa1111BBBBbbb2222CCCCccc3333DDDDddd' as `0x${string}`;
    const checksummedWinner = getAddress(mixedWinner);

    // Verify getAddress produces consistent result
    expect(getAddress(mixedWinner)).toBe(checksummedWinner);
    expect(getAddress(mixedWinner.toLowerCase() as `0x${string}`)).toBe(checksummedWinner);

    // The desired behavior: winner stored/compared as checksummed
    // This test documents the expected normalization
    expect(checksummedWinner).not.toBe(mixedWinner.toLowerCase());
  });

  it('HC.7 — getAddress handles valid addresses without throwing', () => {
    // All lowercase
    expect(() => getAddress(PLAYER_A)).not.toThrow();
    // Already checksummed
    expect(() => getAddress(getAddress(PLAYER_A))).not.toThrow();
    // Mixed case
    const mixed = `0x${PLAYER_A.slice(2)
      .split('')
      .map((c, i) => (i % 2 ? c.toUpperCase() : c))
      .join('')}`;
    expect(() => getAddress(mixed as `0x${string}`)).not.toThrow();
  });
});
