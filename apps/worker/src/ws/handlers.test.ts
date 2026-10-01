/**
 * Tests for WebSocket message routing hub (handlers.ts).
 *
 * Covers auth flow, message routing, rate limiting, and protocol messages.
 */

import { findMessageOrFail } from '@cryptoduels/shared/testing/find-message';
import { WsErrorCode } from '@cryptoduels/shared/types/ws-error-codes';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PLAYER_A, TIER_1 } from '../__tests__/factories/constants.js';
import { makeHandlerDeps } from '../__tests__/factories/handler-deps.js';
import { findSent, makeWs, sentMessages } from '../__tests__/factories/mock-ws.js';
import { CLOSE_CODES } from './close-codes.js';

// ── Mocks ────────────────────────────────────────────────────────────

vi.mock('../logger.js', () => {
  let _lastWideEvent:
    | { action: string; fields: Record<string, unknown>; level: string }
    | undefined;

  const loggerMock = {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    fatal: vi.fn(),
  };

  class WideEvent {
    public fields: Record<string, unknown> = {};

    constructor(public action: string) {
      _lastWideEvent = { action: this.action, fields: this.fields, level: '' };
    }

    add(key: string, value: unknown): this {
      this.fields[key] = value;
      return this;
    }

    emit(level: string): void {
      if (_lastWideEvent) _lastWideEvent.level = level;
    }

    info(): void {
      this.emit('info');
    }
    debug(): void {
      this.emit('debug');
    }
    warn(): void {
      this.emit('warn');
    }
    error(): void {
      this.emit('error');
    }
  }

  return {
    logger: loggerMock,
    WideEvent,
    get __wideEventInstance() {
      return _lastWideEvent;
    },
    __resetWideEvent: () => {
      _lastWideEvent = undefined;
    },
  };
});

vi.mock('./rate-limiter.js', () => ({
  checkRateLimit: vi.fn(() => true),
  MAX_VIOLATIONS: 3,
}));

// Import the mocked logger after vi.mock so we can access the __wideEventInstance
import * as _loggerMod from '../logger.js';

vi.mock('./request-id-registry.js', () => ({
  claimForReplay: vi.fn(),
  storeOutcome: vi.fn(),
}));

vi.mock('./commands/join-queue.js', () => ({
  handleJoinQueue: vi.fn(),
}));

vi.mock('./commands/leave-queue.js', () => ({
  handleLeaveQueue: vi.fn(),
}));

vi.mock('./commands/choose.js', () => ({
  handleChoose: vi.fn(),
}));

vi.mock('./commands/chess-move.js', () => ({
  handleChessMove: vi.fn(),
}));

vi.mock('./commands/chess-resign.js', () => ({
  handleChessResign: vi.fn(),
}));

vi.mock('./commands/chess-draw.js', () => ({
  handleChessDrawOffer: vi.fn(),
  handleChessDrawAccept: vi.fn(),
}));

// ── Imports (after mocks) ────────────────────────────────────────────

import type { ServerMessage } from '@cryptoduels/shared/types/message';
import { handleChessMove } from './commands/chess-move.js';
import { handleChoose } from './commands/choose.js';
import { handleJoinQueue } from './commands/join-queue.js';
import type { HandlerDeps } from './handlers.js';
import { handleAuthMessage, handleMessage, sendError, sendMessage } from './handlers.js';
import { checkRateLimit } from './rate-limiter.js';
import { claimForReplay, storeOutcome } from './request-id-registry.js';
import type { AuthenticatedWebSocket } from './types.js';

// ── Helpers ──────────────────────────────────────────────────────────

function buf(obj: unknown): Buffer {
  return Buffer.from(JSON.stringify(obj));
}

function rawBuf(str: string): Buffer {
  return Buffer.from(str);
}

/** Auth-specific deps with custom siweVerifier mock. Only for handleAuthMessage tests. */
function makeAuthDeps(overrides: Partial<HandlerDeps> = {}): HandlerDeps {
  return {
    redis: { set: vi.fn().mockResolvedValue('OK') } as unknown as HandlerDeps['redis'],
    sessions: { register: vi.fn(), unregister: vi.fn() } as unknown as HandlerDeps['sessions'],
    siweVerifier: {
      verify: vi.fn().mockResolvedValue({ success: true, address: PLAYER_A }),
    } as unknown as HandlerDeps['siweVerifier'],
    matchmaking: {} as unknown as HandlerDeps['matchmaking'],
    duelCreator: {} as unknown as HandlerDeps['duelCreator'],
    duelState: {} as unknown as HandlerDeps['duelState'],
    config: {} as unknown as HandlerDeps['config'],
    publicClient: {} as unknown as HandlerDeps['publicClient'],
    ...overrides,
  };
}

function makeUnauthWs(): AuthenticatedWebSocket {
  const ws = makeWs(PLAYER_A);
  ws.authenticated = false;
  ws.address = undefined as unknown as `0x${string}`;
  ws.expectedNonce = 'test-nonce-123';
  ws.authTimeout = setTimeout(() => {}, 60_000) as unknown as ReturnType<typeof setTimeout>;
  (ws as unknown as { close: ReturnType<typeof vi.fn> }).close = vi.fn();
  return ws;
}

const VALID_AUTH_MSG = {
  type: 'auth:siwe' as const,
  payload: { message: 'siwe-message-content', signature: '0xsig123' },
};

// ── Tests ────────────────────────────────────────────────────────────

describe('handleAuthMessage', () => {
  let ws: AuthenticatedWebSocket;
  let deps: HandlerDeps;

  beforeEach(() => {
    vi.clearAllMocks();
    ws = makeUnauthWs();
    deps = makeAuthDeps();
  });

  afterEach(() => {
    if (ws?.authTimeout) clearTimeout(ws.authTimeout);
  });

  it('H.1: closes with AUTH_FAILED on invalid JSON', async () => {
    await handleAuthMessage(ws, rawBuf('not-json{{{'), deps);

    expect(ws.close).toHaveBeenCalledWith(CLOSE_CODES.AUTH_FAILED, 'Authentication failed');
    expect(ws.authenticated).toBe(false);
  });

  it('H.2: closes with AUTH_FAILED on invalid schema (valid JSON, wrong shape)', async () => {
    await handleAuthMessage(ws, buf({ type: 'auth:siwe', payload: { wrong: true } }), deps);

    expect(ws.close).toHaveBeenCalledWith(CLOSE_CODES.AUTH_FAILED, 'Authentication failed');
  });

  it('H.3: closes with AUTH_FAILED when expectedNonce is undefined', async () => {
    ws.expectedNonce = undefined;

    await handleAuthMessage(ws, buf(VALID_AUTH_MSG), deps);

    expect(ws.close).toHaveBeenCalledWith(CLOSE_CODES.AUTH_FAILED, 'Authentication failed');
    expect(deps.siweVerifier.verify).not.toHaveBeenCalled();
  });

  it('H.4: closes with AUTH_FAILED when siweVerifier returns {success: false}', async () => {
    (deps.siweVerifier.verify as ReturnType<typeof vi.fn>).mockResolvedValue({ success: false });

    await handleAuthMessage(ws, buf(VALID_AUTH_MSG), deps);

    expect(ws.close).toHaveBeenCalledWith(CLOSE_CODES.AUTH_FAILED, 'Authentication failed');
    expect(ws.authenticated).toBe(false);
  });

  it('H.5: auth success → sets authenticated, address, registers session, sends auth:success, clears timeout', async () => {
    await handleAuthMessage(ws, buf(VALID_AUTH_MSG), deps);

    expect(ws.authenticated).toBe(true);
    expect(ws.address).toBe(PLAYER_A);
    expect(ws.authTimeout).toBeUndefined();
    expect(deps.sessions.register).toHaveBeenCalledWith(PLAYER_A, ws);

    const success = findMessageOrFail(sentMessages(ws), 'auth:success');
    expect(success.payload.address).toBe(PLAYER_A);
    expect(success.correlationId).toEqual(expect.any(String));
  });

  // ── H.5b: H1 cross-model regression (money path) ─────────────────────
  //
  // @security Reconnect within Pong's 5s grace window must cancel the forfeit
  // timer armed by the close handler. Before this wire, the timer fired even
  // after a successful reconnect → player auto-forfeited + opponent received
  // escrow on-chain. Pure auth flow must invoke pongManager.handleReconnect.
  it('H.5b: auth success → calls pongManager.handleReconnect to cancel any pending forfeit timer (H1 regression)', async () => {
    const handleReconnect = vi.fn();
    const pongDeps = makeAuthDeps({
      pongManager: {
        handleReconnect,
        // Other manager methods are not exercised by handleAuthMessage.
      } as unknown as HandlerDeps['pongManager'],
    });

    await handleAuthMessage(ws, buf(VALID_AUTH_MSG), pongDeps);

    expect(handleReconnect).toHaveBeenCalledTimes(1);
    expect(handleReconnect).toHaveBeenCalledWith(PLAYER_A, ws);
  });

  it('H.5c: auth success works without pongManager (optional dep stays optional)', async () => {
    // Default makeAuthDeps does NOT inject pongManager. Auth must still succeed
    // and register the session — pongManager?.handleReconnect must not throw.
    await handleAuthMessage(ws, buf(VALID_AUTH_MSG), deps);

    expect(deps.sessions.register).toHaveBeenCalledWith(PLAYER_A, ws);
    expect(ws.authenticated).toBe(true);
  });

  // ── H.5d: per-IP cap release on successful auth ──────────────────────
  //
  // @security The pre-SIWE IP cap holds a slot per upgrade. handleAuthMessage
  // MUST invoke `ws.releaseIpCapSlot` so users behind the same NAT aren't
  // blocked by already-authenticated peers. Without this line the cap defends
  // the upgrade path correctly but never returns slots — the NAT collision
  // scenario from engram #2191 reappears silently.
  it('H.5d: auth success → invokes ws.releaseIpCapSlot to free the pre-auth IP slot', async () => {
    const releaseIpCapSlot = vi.fn();
    ws.releaseIpCapSlot = releaseIpCapSlot;

    await handleAuthMessage(ws, buf(VALID_AUTH_MSG), deps);

    expect(releaseIpCapSlot).toHaveBeenCalledTimes(1);
    // Release must precede session registration so the slot returns to the
    // pool the moment the wallet is verified, not after downstream side
    // effects run.
    const sessionsRegister = deps.sessions.register as ReturnType<typeof vi.fn>;
    expect(releaseIpCapSlot.mock.invocationCallOrder[0]).toBeLessThan(
      sessionsRegister.mock.invocationCallOrder[0]!,
    );
  });

  it('H.5e: auth success tolerates a socket without releaseIpCapSlot (optional surface)', async () => {
    // Sockets stamped before the upgrade-handler refactor — or test stubs
    // that never attach the closure — must still authenticate cleanly.
    ws.releaseIpCapSlot = undefined;

    await expect(handleAuthMessage(ws, buf(VALID_AUTH_MSG), deps)).resolves.toBeUndefined();
    expect(ws.authenticated).toBe(true);
    expect(deps.sessions.register).toHaveBeenCalledWith(PLAYER_A, ws);
  });

  it('H.5f: auth failure (siweVerifier rejects) does NOT invoke releaseIpCapSlot', async () => {
    // The cap-decrement on auth failure must come from the close-handler
    // path, not the release path — otherwise an attacker who keeps sending
    // garbage SIWE payloads would chip away at the cap.
    const releaseIpCapSlot = vi.fn();
    ws.releaseIpCapSlot = releaseIpCapSlot;
    (deps.siweVerifier.verify as ReturnType<typeof vi.fn>).mockResolvedValue({ success: false });

    await handleAuthMessage(ws, buf(VALID_AUTH_MSG), deps);

    expect(releaseIpCapSlot).not.toHaveBeenCalled();
    expect(ws.close).toHaveBeenCalledWith(CLOSE_CODES.AUTH_FAILED, 'Authentication failed');
  });

  // ── Resume token auth (H.6+) ───────────────────────────────────────

  const VALID_RESUME_MSG = {
    type: 'auth:resume' as const,
    payload: { token: 'a'.repeat(64) },
  };

  function makeResumeDeps(overrides: Partial<HandlerDeps> = {}): HandlerDeps {
    const mockStore = {
      consume: vi.fn().mockResolvedValue(PLAYER_A),
      issue: vi.fn().mockResolvedValue('b'.repeat(64)),
    };
    // completeAuth checks resumeTokenStore && redis before calling issue()
    return makeAuthDeps({
      redis: { set: vi.fn().mockResolvedValue('OK') } as never,
      resumeTokenStore: mockStore as never,
      ...overrides,
    });
  }

  it('H.6: resume auth success → consumes token, registers session, sends auth:success with fresh token', async () => {
    ws.expectedNonce = undefined; // resume does NOT require nonce
    deps = makeResumeDeps();

    await handleAuthMessage(ws, buf(VALID_RESUME_MSG), deps);

    expect(ws.authenticated).toBe(true);
    expect(ws.address).toBe(PLAYER_A);
    expect(deps.sessions.register).toHaveBeenCalledWith(PLAYER_A, ws);

    // Old token was consumed (single-use via GETDEL)
    const store = deps.resumeTokenStore as {
      consume: ReturnType<typeof vi.fn>;
      issue: ReturnType<typeof vi.fn>;
    };
    expect(store.consume).toHaveBeenCalledWith(VALID_RESUME_MSG.payload.token);

    // Fresh token was issued for rotation
    expect(store.issue).toHaveBeenCalledWith(PLAYER_A);

    const success = findMessageOrFail(sentMessages(ws), 'auth:success');
    expect(success.payload.address).toBe(PLAYER_A);
    expect(success.payload.resumeToken).toBe('b'.repeat(64));
  });

  it('H.6b: resume with unknown token → close 4001 uniform', async () => {
    ws.expectedNonce = undefined;
    const mockStore = { consume: vi.fn().mockResolvedValue(null) };
    const resumeDeps = makeAuthDeps({
      resumeTokenStore: mockStore as never,
    });

    await handleAuthMessage(ws, buf(VALID_RESUME_MSG), resumeDeps);

    expect(ws.close).toHaveBeenCalledWith(CLOSE_CODES.AUTH_FAILED, 'Authentication failed');
  });

  it('H.6c: resume with consumed token (second attempt) → close 4001 uniform', async () => {
    ws.expectedNonce = undefined;
    let consumed = false;
    const mockStore = {
      consume: vi.fn().mockImplementation(async () => {
        if (consumed) return null; // second consume → null
        consumed = true;
        return PLAYER_A;
      }),
      issue: vi.fn().mockResolvedValue('b'.repeat(64)),
    };
    deps = makeAuthDeps({
      resumeTokenStore: mockStore as never,
      redis: { set: vi.fn().mockResolvedValue('OK') } as never,
    });

    // First consume succeeds
    await handleAuthMessage(ws, buf(VALID_RESUME_MSG), deps);
    expect(ws.authenticated).toBe(true);

    // Second attempt with same token fails
    vi.clearAllMocks();
    ws.expectedNonce = undefined;
    ws.authenticated = false;
    ws.address = undefined;

    // The same message (same token) should now fail
    await handleAuthMessage(ws, buf(VALID_RESUME_MSG), deps);
    expect(ws.close).toHaveBeenCalledWith(CLOSE_CODES.AUTH_FAILED, 'Authentication failed');
  });

  it('H.6d: resume without resumeTokenStore → close 4001', async () => {
    ws.expectedNonce = undefined;
    deps = makeAuthDeps(); // no resumeTokenStore

    await handleAuthMessage(ws, buf(VALID_RESUME_MSG), deps);

    expect(ws.close).toHaveBeenCalledWith(CLOSE_CODES.AUTH_FAILED, 'Authentication failed');
  });

  it('H.6e: siwe path still works with resumeTokenStore present', async () => {
    deps = makeResumeDeps();

    await handleAuthMessage(ws, buf(VALID_AUTH_MSG), deps);

    expect(ws.authenticated).toBe(true);
    expect(deps.siweVerifier.verify).toHaveBeenCalled();

    // Token was still issued (rotation on siwe too)
    const store = deps.resumeTokenStore as unknown as { issue: ReturnType<typeof vi.fn> };
    expect(store.issue).toHaveBeenCalledWith(PLAYER_A);
    const success = findMessageOrFail(sentMessages(ws), 'auth:success');
    expect(success.payload.resumeToken).toBe('b'.repeat(64));
  });

  it('H.6f: siwe without resumeTokenStore still works (token omitted)', async () => {
    deps = makeAuthDeps(); // no resumeTokenStore

    await handleAuthMessage(ws, buf(VALID_AUTH_MSG), deps);

    expect(ws.authenticated).toBe(true);
    const success = findMessageOrFail(sentMessages(ws), 'auth:success');
    expect(success.payload.resumeToken).toBeUndefined();
  });
});

describe('handleMessage', () => {
  let ws: AuthenticatedWebSocket;
  let deps: HandlerDeps;

  beforeEach(() => {
    vi.clearAllMocks();
    (_loggerMod as any).__resetWideEvent?.();
    vi.mocked(checkRateLimit).mockReturnValue(true);
    ws = makeWs(PLAYER_A);
    deps = makeHandlerDeps();
  });

  it('H.6: sends INVALID_JSON error on invalid JSON', async () => {
    await handleMessage(ws, rawBuf('not-json{{{'), deps);

    const err = findMessageOrFail(sentMessages(ws), 'error');
    // INVALID_JSON maps to WsErrorCode.PROTOCOL_ERROR (wire code 4000)
    expect(err.payload.code).toBe(WsErrorCode.PROTOCOL_ERROR);
  });

  it('H.7: sends INVALID_MESSAGE error on invalid schema', async () => {
    await handleMessage(ws, buf({ type: 'nonexistent:type' }), deps);

    const err = findMessageOrFail(sentMessages(ws), 'error');
    expect(err.payload.code).toBe(WsErrorCode.INVALID_MESSAGE);
  });

  it('H.8: increments rateLimitViolations and sends RATE_LIMITED on rate limit violation', async () => {
    vi.mocked(checkRateLimit).mockReturnValue(false);
    ws.rateLimitViolations = 0;

    await handleMessage(ws, buf({ type: 'ping' }), deps);

    expect(ws.rateLimitViolations).toBe(1);
    const err = findMessageOrFail(sentMessages(ws), 'error');
    expect(err.payload.code).toBe(WsErrorCode.RATE_LIMITED);
  });

  it('H.9: closes with RATE_LIMITED when MAX_VIOLATIONS reached', async () => {
    vi.mocked(checkRateLimit).mockReturnValue(false);
    ws.rateLimitViolations = 2; // will become 3 = MAX_VIOLATIONS
    (ws as unknown as { close: ReturnType<typeof vi.fn> }).close = vi.fn();

    await handleMessage(ws, buf({ type: 'ping' }), deps);

    expect(ws.rateLimitViolations).toBe(3);
    expect(ws.close).toHaveBeenCalledWith(CLOSE_CODES.RATE_LIMITED, 'Rate limit exceeded');
  });

  it('H.10: queue:join routes to handleJoinQueue', async () => {
    const payload = { tier: TIER_1 };

    await handleMessage(ws, buf({ type: 'queue:join', payload }), deps);

    expect(handleJoinQueue).toHaveBeenCalledWith(ws, payload, deps);
  });

  it('H.11: chess:move routes to handleChessMove', async () => {
    const payload = {
      duelId: '42',
      move: 'e2e4',
      fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    };

    await handleMessage(ws, buf({ type: 'chess:move', payload }), deps);

    expect(handleChessMove).toHaveBeenCalledWith(ws, payload, deps);
  });

  it('H.12: ack with deliveryManager calls acknowledge', async () => {
    const acknowledge = vi.fn();
    deps = makeHandlerDeps({
      deliveryManager: { acknowledge } as unknown as HandlerDeps['deliveryManager'],
    });

    await handleMessage(ws, buf({ type: 'ack', correlationId: 'corr-123' }), deps);

    expect(acknowledge).toHaveBeenCalledWith('corr-123');
  });

  it('H.13: ping responds with pong', async () => {
    await handleMessage(ws, buf({ type: 'ping' }), deps);

    const pong = findSent(ws, 'pong');
    expect(pong).toBeDefined();
  });

  it('H.14: auth:siwe when already authenticated sends ALREADY_AUTHENTICATED', async () => {
    await handleMessage(ws, buf(VALID_AUTH_MSG), deps);

    const err = findMessageOrFail(sentMessages(ws), 'error');
    // ALREADY_AUTHENTICATED collapses to WsErrorCode.AUTH_FAILED (wire code 4031)
    expect(err.payload.code).toBe(WsErrorCode.AUTH_FAILED);
  });

  // H.15 removed: The default branch in handleMessage's switch is unreachable
  // because Zod's discriminated union rejects unknown types at schema level
  // (covered by H.7). The previous test called sendError() directly, which
  // doesn't exercise handleMessage routing and was therefore misleading.

  // ── H4: Chess handler error propagation ─────────────────────────────

  it('H4.1 — chess handler sync throw is caught by handleMessage caller', async () => {
    vi.mocked(handleChessMove).mockImplementation(() => {
      throw new Error('sync chess boom');
    });

    // handleMessage should propagate the error (caller catches via .catch)
    await expect(
      handleMessage(
        ws,
        buf({
          type: 'chess:move',
          payload: {
            duelId: '1',
            move: 'e2e4',
            fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
          },
        }),
        deps,
      ),
    ).rejects.toThrow('sync chess boom');
  });

  it('H4.2 — chess handler async rejection is caught by handleMessage caller', async () => {
    vi.mocked(handleChessMove).mockRejectedValue(new Error('async chess boom'));

    await expect(
      handleMessage(
        ws,
        buf({
          type: 'chess:move',
          payload: {
            duelId: '1',
            move: 'e2e4',
            fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
          },
        }),
        deps,
      ),
    ).rejects.toThrow('async chess boom');
  });

  // ── M7: Handler crash error boundary ──────────────────────────────────

  describe('M7: Handler crash error boundary', () => {
    it('M7.1 — handleMessage that throws is caught at the caller level (does not propagate uncaught)', async () => {
      // handleMessage propagates the error — the caller (server.ts) catches via .catch()
      // This test documents that errors DO propagate (are not swallowed silently)
      vi.mocked(handleJoinQueue).mockRejectedValue(new Error('handler-crash'));

      // The caller (server.ts) wraps handleMessage in .catch(), so errors are caught there
      // handleMessage itself does NOT catch handler errors — they propagate up
      await expect(
        handleMessage(ws, buf({ type: 'queue:join', payload: { tier: TIER_1 } }), deps),
      ).rejects.toThrow('handler-crash');
    });

    it('M7.2 — after handler error, WebSocket connection remains open (not closed)', async () => {
      vi.mocked(handleJoinQueue).mockRejectedValue(new Error('handler-crash'));
      (ws as unknown as { close: ReturnType<typeof vi.fn> }).close = vi.fn();

      try {
        await handleMessage(ws, buf({ type: 'queue:join', payload: { tier: TIER_1 } }), deps);
      } catch {
        // Expected to throw
      }

      // ws.close should NOT have been called by handleMessage itself
      expect(ws.close).not.toHaveBeenCalled();
      // Connection stays open — the caller decides what to do with the error
      expect(ws.readyState).toBe(1); // OPEN
    });
  });

  // ── IR: requestId dedup in dispatch path ─────────────────────────────

  it('IR.1: duplicate requestId from same player sends DUPLICATE_REQUEST_ID and skips handler', async () => {
    vi.mocked(claimForReplay).mockResolvedValue({ kind: 'inFlight' });

    await handleMessage(
      ws,
      buf({
        type: 'duel:choose',
        requestId: 'req-dup',
        payload: { duelId: '42', choice: 'CARA', timestamp: Date.now() },
      }),
      deps,
    );

    const err = findMessageOrFail(sentMessages(ws), 'error');
    expect(err.payload.code).toBe(WsErrorCode.INVALID_MESSAGE);
    expect(handleChoose).not.toHaveBeenCalled();

    // ── Wide-event assertion ──────────────────────────────────────
    const we = (_loggerMod as any).__wideEventInstance;
    expect(we?.action).toBe('ws:command');
    expect(we?.fields.event).toBe('ws:command');
    expect(we?.fields.requestId).toBe('req-dup');
    expect(we?.fields.playerId).toBe(PLAYER_A);
    expect(we?.fields.command).toBe('duel:choose');
    expect(we?.fields.outcome).toBe('rejected');
    expect(we?.fields.errorCode).toBe('DUPLICATE_REQUEST_ID');
  });

  it('IR.2: first-time requestId passes claim and handler runs', async () => {
    vi.mocked(claimForReplay).mockResolvedValue({ kind: 'first' });
    Object.defineProperty(deps.config, 'wsRequestIdReplayWindowMs', { value: 300_000 });

    await handleMessage(
      ws,
      buf({
        type: 'duel:choose',
        requestId: 'req-first',
        payload: { duelId: '42', choice: 'CARA', timestamp: Date.now() },
      }),
      deps,
    );

    expect(claimForReplay).toHaveBeenCalledWith(
      deps.redis,
      'req-first',
      `player:${PLAYER_A}`,
      300_000,
    );
    expect(handleChoose).toHaveBeenCalledTimes(1);
    // Outcome stored for first execution
    expect(storeOutcome).toHaveBeenCalledWith(
      deps.redis,
      'req-first',
      `player:${PLAYER_A}`,
      300_000,
      expect.any(Array),
    );
  });

  it('IR.3: messages without requestId skip the registry', async () => {
    await handleMessage(ws, buf({ type: 'ping' }), deps);

    expect(claimForReplay).not.toHaveBeenCalled();
    const pong = findSent(ws, 'pong');
    expect(pong).toBeDefined();
  });

  it('IR.4: claims use the config windowMs value', async () => {
    vi.mocked(claimForReplay).mockResolvedValue({ kind: 'first' });
    (deps.config as unknown as { wsRequestIdReplayWindowMs: number }).wsRequestIdReplayWindowMs =
      60_000;

    await handleMessage(
      ws,
      buf({
        type: 'duel:choose',
        requestId: 'req-window',
        payload: { duelId: '42', choice: 'CARA', timestamp: Date.now() },
      }),
      deps,
    );

    expect(claimForReplay).toHaveBeenCalledWith(
      deps.redis,
      'req-window',
      `player:${PLAYER_A}`,
      60_000,
    );
  });

  it('IR.5: replay sends stored messages instead of running the handler', async () => {
    const storedMessages: ServerMessage[] = [{ type: 'pong' }];
    vi.mocked(claimForReplay).mockResolvedValue({
      kind: 'replay',
      outcome: { ts: 12345, messages: storedMessages },
    });

    await handleMessage(
      ws,
      buf({
        type: 'duel:choose',
        requestId: 'req-replay',
        payload: { duelId: '42', choice: 'CARA', timestamp: Date.now() },
      }),
      deps,
    );

    // Handler was NOT called
    expect(handleChoose).not.toHaveBeenCalled();
    // Stored messages were replayed
    expect(sentMessages(ws)).toEqual(storedMessages);
    // Outcome NOT stored for replay
    expect(storeOutcome).not.toHaveBeenCalled();
  });

  it('IR.6: inFlight duplicate sends DUPLICATE_REQUEST_ID and skips handler', async () => {
    vi.mocked(claimForReplay).mockResolvedValue({ kind: 'inFlight' });

    await handleMessage(
      ws,
      buf({
        type: 'duel:choose',
        requestId: 'req-inflight',
        payload: { duelId: '42', choice: 'CARA', timestamp: Date.now() },
      }),
      deps,
    );

    const err = findMessageOrFail(sentMessages(ws), 'error');
    expect(err.payload.code).toBe(WsErrorCode.INVALID_MESSAGE);
    expect(handleChoose).not.toHaveBeenCalled();

    // Wide-event assertion
    const we = (_loggerMod as any).__wideEventInstance;
    expect(we?.action).toBe('ws:command');
    expect(we?.fields.event).toBe('ws:command');
    expect(we?.fields.requestId).toBe('req-inflight');
    expect(we?.fields.playerId).toBe(PLAYER_A);
    expect(we?.fields.command).toBe('duel:choose');
    expect(we?.fields.outcome).toBe('rejected');
    expect(we?.fields.errorCode).toBe('DUPLICATE_REQUEST_ID');
  });

  // ── W1: Wide events (canonical log lines) ────────────────────────────

  it('W1: successful command emits wide event with outcome "ok"', async () => {
    // Isolation: reset handleJoinQueue mock from earlier M7 tests
    vi.mocked(handleJoinQueue).mockResolvedValue(undefined);

    await handleMessage(ws, buf({ type: 'queue:join', payload: { tier: TIER_1 } }), deps);

    const we = (_loggerMod as any).__wideEventInstance;
    expect(we?.action).toBe('ws:command');
    expect(we?.fields.event).toBe('ws:command');
    expect(we?.fields.playerId).toBe(PLAYER_A);
    expect(we?.fields.command).toBe('queue:join');
    expect(we?.fields.outcome).toBe('ok');
  });

  it('W2: command without requestId omits requestId field', async () => {
    await handleMessage(ws, buf({ type: 'ping' }), deps);

    const we = (_loggerMod as any).__wideEventInstance;
    expect(we?.fields.command).toBe('ping');
    expect(we?.fields.outcome).toBe('ok');
    expect(we?.fields.requestId).toBe(undefined);
  });

  it('W3: wide event field set matches the documented table (exact keys)', async () => {
    // Isolation: reset chess handler mock from earlier H4 tests
    vi.mocked(handleChessMove).mockResolvedValue(undefined);

    await handleMessage(
      ws,
      buf({
        type: 'chess:move',
        requestId: 'req-w3',
        payload: {
          duelId: '1',
          move: 'e2e4',
          fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
        },
      }),
      deps,
    );

    const we = (_loggerMod as any).__wideEventInstance;
    // Only the documented fields may be present (plus ts, level, event set by the emitter)
    const fieldKeys = new Set(Object.keys(we?.fields ?? {}));
    const allowed = new Set(['event', 'requestId', 'playerId', 'command', 'outcome', 'latencyMs']);
    for (const key of fieldKeys) {
      expect(allowed.has(key)).toBe(true);
    }
  });
});

describe('sendMessage / sendError', () => {
  it('sendMessage does not send when readyState is not OPEN', () => {
    const ws = makeWs(PLAYER_A);
    (ws as unknown as { readyState: number }).readyState = 3; // CLOSED

    sendMessage(ws, { type: 'pong' });

    expect(ws.send).not.toHaveBeenCalled();
  });

  it('sendError sends error with correct code', () => {
    const ws = makeWs(PLAYER_A);

    sendError(ws, 'INVALID_JSON');

    const err = findSent(ws, 'error');
    // INVALID_JSON maps to WsErrorCode.PROTOCOL_ERROR (wire code 4000)
    expect(err).toEqual({ type: 'error', payload: { code: WsErrorCode.PROTOCOL_ERROR } });
  });
});
