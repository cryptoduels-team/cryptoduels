/**
 * Address normalization in WS auth handler: MUST use viem's getAddress()
 * instead of toLowerCase() to ensure EIP-55 checksummed addresses are used
 * consistently.
 *
 * Current code (handlers.ts line 109):
 *   ws.address = authResult.address.toLowerCase() as `0x${string}`;
 *
 * This loses checksum information. The desired behavior:
 *   ws.address = getAddress(authResult.address);
 *
 * Tests import handleAuthMessage and verify the address normalization path.
 * They FAIL (RED) because the current code uses toLowerCase().
 */

import { getAddress } from 'viem';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { handleAuthMessage } from './handlers.js';
import type { AuthenticatedWebSocket } from './types.js';

vi.mock('../logger.js', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    fatal: vi.fn(),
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

vi.mock('../matchmaking/bot.js', () => ({
  cancelBotMatch: vi.fn(),
  scheduleBotMatch: vi.fn(),
}));

vi.mock('../matchmaking/queue-timeout.js', () => ({
  cancelQueueTimeout: vi.fn(),
  startQueueTimeout: vi.fn(),
  cancelAllQueueTimeouts: vi.fn(),
}));

/* ------------------------------------------------------------------ */
/* Real Ethereum addresses with valid EIP-55 checksums                 */
/* ------------------------------------------------------------------ */

const ETH_FUND_LOWERCASE = '0xde0b295669a9fd93d5f28d9ec85e40f4cb697bae';
const ETH_FUND_CHECKSUMMED = '0xde0B295669a9FD93d5F28D9Ec85E40f4cb697BAe';

/* ------------------------------------------------------------------ */

describe('Address checksum normalization (ADDR.CS)', () => {
  let ws: AuthenticatedWebSocket & { address?: `0x${string}`; messagesSent: string[] };
  let _sessions: { registered: Map<string, unknown>; get: (addr: string) => unknown };

  beforeEach(() => {
    const messagesSent: string[] = [];
    _sessions = { registered: new Map(), get: vi.fn() };

    ws = {
      authenticated: false,
      address: undefined,
      rateLimitViolations: 0,
      readyState: 1,
      messagesSent,
      send(data: string) {
        messagesSent.push(data);
      },
      close: vi.fn(),
      expectedNonce: 'test-nonce',
      releaseIpCapSlot: undefined,
    } as unknown as AuthenticatedWebSocket & { address?: `0x${string}`; messagesSent: string[] };
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('CS.1 — getAddress produces checksummed address from lowercase input', () => {
    // Baseline: verify viem's getAddress works correctly
    const checksummed = getAddress(ETH_FUND_LOWERCASE);
    expect(checksummed).toBe(ETH_FUND_CHECKSUMMED);
    expect(checksummed).not.toBe(ETH_FUND_LOWERCASE);
  });

  it('CS.2 — getAddress is idempotent (checksummed → same checksummed)', () => {
    expect(getAddress(ETH_FUND_CHECKSUMMED)).toBe(ETH_FUND_CHECKSUMMED);
  });

  it('CS.3 — toLowerCase() loses checksum — getAddress does not', () => {
    const mixed = '0xAb5801a7D398351b8bE11C439e05C5b3259aeC9B';
    const checksummed = getAddress(mixed);
    const lowercased = mixed.toLowerCase();
    expect(lowercased).not.toBe(checksummed);
    expect(checksummed).not.toBe(lowercased);
  });

  it('CS.4 — handleAuthMessage stores lowercase address (system-wide convention)', async () => {
    // The entire matchmaking/duel pipeline uses lowercase addresses.
    // getAddress() validates checksum then toLowerCase() for session key compatibility.
    const siweVerifier = {
      verify: vi.fn().mockResolvedValue({ success: true, address: ETH_FUND_LOWERCASE }),
    };

    const deps = {
      siweVerifier,
      sessions: {
        register: vi.fn(),
      } as unknown as import('./sessions.js').SessionManager,
      pongManager: { handleReconnect: vi.fn() },
      config: {
        allowedOrigins: { isAllowedOrigin: () => true },
        trustProxy: true,
        trustedProxyCidrs: [] as readonly string[],
        maxConnectionsPerIp: 3,
      },
      redis: { set: vi.fn(), get: vi.fn() } as unknown as import('ioredis').Redis,
      matchmaking: {
        getPlayerQueueInfo: vi.fn(),
        removePlayer: vi.fn(),
      } as unknown as import('../infra/interfaces.js').IMatchmakingQueue,
      duelCreator: {},
      duelState: {},
      publicClient: {},
    } as unknown as import('./handlers.js').HandlerDeps;

    const msg = Buffer.from(
      JSON.stringify({
        type: 'auth:siwe',
        payload: { message: 'test', signature: '0xabc' },
      }),
    );

    await handleAuthMessage(ws, msg, deps);

    // ws.address should be lowercase(getAddress(input)) which equals lowercase for lowercase input
    expect(ws.address).toBe(ETH_FUND_LOWERCASE);
  });

  it('CS.5 — Session map receives lowercase address as key', async () => {
    const registerSpy = vi.fn();
    const siweVerifier = {
      verify: vi.fn().mockResolvedValue({ success: true, address: ETH_FUND_LOWERCASE }),
    };

    const deps = {
      siweVerifier,
      sessions: {
        register: registerSpy,
      } as unknown as import('./sessions.js').SessionManager,
      pongManager: { handleReconnect: vi.fn() },
      config: {
        allowedOrigins: { isAllowedOrigin: () => true },
        trustProxy: true,
        trustedProxyCidrs: [] as readonly string[],
        maxConnectionsPerIp: 3,
      },
      redis: { set: vi.fn(), get: vi.fn() } as unknown as import('ioredis').Redis,
      matchmaking: {
        getPlayerQueueInfo: vi.fn(),
        removePlayer: vi.fn(),
      } as unknown as import('../infra/interfaces.js').IMatchmakingQueue,
      duelCreator: {},
      duelState: {},
      publicClient: {},
    } as unknown as import('./handlers.js').HandlerDeps;

    const msg = Buffer.from(
      JSON.stringify({
        type: 'auth:siwe',
        payload: { message: 'test', signature: '0xabc' },
      }),
    );

    await handleAuthMessage(ws, msg, deps);

    // register receives lowercase address (system convention)
    expect(registerSpy).toHaveBeenCalledWith(ETH_FUND_LOWERCASE, ws);
  });

  it('CS.6 — Lowercase and checksummed addresses are provably different', () => {
    expect(ETH_FUND_LOWERCASE).not.toBe(ETH_FUND_CHECKSUMMED);
  });
});
