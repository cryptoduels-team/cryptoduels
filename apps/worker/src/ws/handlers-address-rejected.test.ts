/**
 * A SIWE claim whose mixed-case spelling does not match its own EIP-55 checksum
 * must fail with an ACTIONABLE error, and must leave no half-applied session.
 *
 * Why this file exists: the address that reaches `completeAuth` is the one
 * CLAIMED in the SIWE message (auth/siwe.ts verifies the signature against that
 * claim), so it is client-controlled. Before this guard the session was marked
 * `authenticated = true` BEFORE `normalizeAddress` ran, so a rejected address
 * left an authenticated socket with no identity and died in the generic 4001
 * catch in ws/server.ts — the player was locked out with no way to know why.
 *
 * The bad-checksum vector is the official EIP-55 sample with its last character
 * re-cased: same bytes, invalid checksum.
 */

import { WsErrorCode } from '@cryptoduels/shared/types/ws-error-codes';
import { describe, expect, it, vi } from 'vitest';
import type { DuelStateManager } from '../duels/state.js';
import type { IMatchmakingQueue } from '../infra/interfaces.js';
import { handleAuthMessage } from './handlers.js';
import type { SessionManager } from './sessions.js';

vi.mock('../logger.js', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
  WideEvent: class WideEvent {
    constructor(public action: string) {}
    add() {
      return this;
    }
    emit() {}
    info() {}
    debug() {}
    warn() {}
    error() {}
  },
}));

/** Official EIP-55 vector and the same bytes with the last nibble re-cased. */
const VALID_CHECKSUM = '0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed' as `0x${string}`;
const BAD_CHECKSUM = '0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAeD' as `0x${string}`;
const LOWERCASE = '0x5aaeb6053f3e94c9b9a09f33669435e7ef1beaed' as `0x${string}`;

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

function makeWs() {
  return {
    authenticated: false,
    address: null as `0x${string}` | null,
    readyState: 1,
    expectedNonce: '0xnonce123',
    authTimeout: undefined,
    releaseIpCapSlot: undefined,
    close: vi.fn(),
    send: vi.fn(),
    rateLimitViolations: 0,
  } as unknown as import('./types.js').AuthenticatedWebSocket & {
    close: ReturnType<typeof vi.fn>;
    send: ReturnType<typeof vi.fn>;
  };
}

function makeDeps(address: `0x${string}`, sessions: SessionManager) {
  const siweVerifier = {
    verify: vi.fn().mockResolvedValue({ success: true, address }),
    publicClient: {},
    nonceManager: {},
    cfg: {},
    getPublicClient: vi.fn(),
  };
  return {
    deps: {
      redis: {},
      sessions,
      siweVerifier,
      matchmaking: {} as unknown as IMatchmakingQueue,
      duelCreator: {},
      duelState: {} as unknown as DuelStateManager,
      config: {},
      publicClient: {},
    } as unknown as import('./handlers.js').HandlerDeps,
    siweVerifier,
  };
}

const authFrame = (address: `0x${string}`) =>
  Buffer.from(
    JSON.stringify({
      type: 'auth:siwe',
      payload: { message: `Sign in with Ethereum: ${address}`, signature: '0xsignature' },
    }),
  );

describe('SIWE auth — address casing', () => {
  it('AR.1 — rejects a mixed-case claim with a bad EIP-55 checksum, actionably', async () => {
    const sessions = makeSessionManager();
    const ws = makeWs();
    const { deps } = makeDeps(BAD_CHECKSUM, sessions);

    await handleAuthMessage(ws, authFrame(BAD_CHECKSUM), deps);

    // The client is TOLD what is wrong before the socket closes…
    expect(ws.send).toHaveBeenCalledTimes(1);
    const sent = JSON.parse(ws.send.mock.calls[0][0] as string);
    expect(sent).toEqual({ type: 'error', payload: { code: WsErrorCode.INVALID_MESSAGE } });
    // …and the close reason names the cause instead of a bare 'Authentication failed'.
    expect(ws.close).toHaveBeenCalledWith(4001, 'Address failed validation');
  });

  it('AR.2 — leaves no half-applied session behind (the regression this guards)', async () => {
    const sessions = makeSessionManager();
    const ws = makeWs();
    const { deps } = makeDeps(BAD_CHECKSUM, sessions);

    await handleAuthMessage(ws, authFrame(BAD_CHECKSUM), deps);

    // The bug was `authenticated = true` set BEFORE normalization threw: the
    // socket stayed authenticated with `address = null`.
    expect(ws.authenticated).toBe(false);
    expect(ws.address).toBeNull();
    expect(sessions.register).not.toHaveBeenCalled();
  });

  it('AR.3 — accepts a valid EIP-55 checksummed claim and stores it lowercase', async () => {
    const sessions = makeSessionManager();
    const ws = makeWs();
    const { deps } = makeDeps(VALID_CHECKSUM, sessions);

    await handleAuthMessage(ws, authFrame(VALID_CHECKSUM), deps);

    expect(ws.close).not.toHaveBeenCalled();
    expect(ws.authenticated).toBe(true);
    expect(ws.address).toBe(LOWERCASE);
    expect(sessions.register).toHaveBeenCalledWith(LOWERCASE, ws);
  });

  it('AR.4 — accepts a uniformly-cased claim (no checksum to verify)', async () => {
    const sessions = makeSessionManager();
    const ws = makeWs();
    const { deps } = makeDeps(LOWERCASE, sessions);

    await handleAuthMessage(ws, authFrame(LOWERCASE), deps);

    expect(ws.close).not.toHaveBeenCalled();
    expect(ws.address).toBe(LOWERCASE);
  });

  it('AR.5 — rejects a malformed claim (wrong length) with the same actionable error', async () => {
    const sessions = makeSessionManager();
    const ws = makeWs();
    const short = '0x1234' as `0x${string}`;
    const { deps } = makeDeps(short, sessions);

    await handleAuthMessage(ws, authFrame(short), deps);

    expect(ws.authenticated).toBe(false);
    expect(ws.close).toHaveBeenCalledWith(4001, 'Address failed validation');
    expect(sessions.register).not.toHaveBeenCalled();
  });
});
