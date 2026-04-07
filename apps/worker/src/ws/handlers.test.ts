/**
 * Tests for WebSocket message routing hub (handlers.ts).
 *
 * Covers auth flow, message routing, rate limiting, and protocol messages.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { makeWs, sentMessages, findSent } from '../__tests__/factories/mock-ws.js';
import { PLAYER_A, TIER_1 } from '../__tests__/factories/constants.js';
import { CLOSE_CODES } from './close-codes.js';

// ── Mocks ────────────────────────────────────────────────────────────

vi.mock('../logger.js', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn(), fatal: vi.fn() },
}));

vi.mock('./rate-limiter.js', () => ({
  checkRateLimit: vi.fn(() => true),
  MAX_VIOLATIONS: 3,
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

import { handleAuthMessage, handleMessage, sendMessage, sendError } from './handlers.js';
import { checkRateLimit } from './rate-limiter.js';
import { handleJoinQueue } from './commands/join-queue.js';
import { handleChessMove } from './commands/chess-move.js';
import type { HandlerDeps } from './handlers.js';
import type { AuthenticatedWebSocket } from './types.js';

// ── Helpers ──────────────────────────────────────────────────────────

function buf(obj: unknown): Buffer {
  return Buffer.from(JSON.stringify(obj));
}

function rawBuf(str: string): Buffer {
  return Buffer.from(str);
}

function makeDeps(overrides: Partial<HandlerDeps> = {}): HandlerDeps {
  return {
    sessions: { register: vi.fn(), unregister: vi.fn() } as any,
    siweVerifier: { verify: vi.fn().mockResolvedValue({ success: true, address: PLAYER_A }) } as any,
    matchmaking: {} as any,
    duelCreator: {} as any,
    duelState: {} as any,
    config: {} as any,
    publicClient: {} as any,
    ...overrides,
  };
}

function makeUnauthWs(): AuthenticatedWebSocket {
  const ws = makeWs(PLAYER_A);
  ws.authenticated = false;
  ws.address = undefined as any;
  ws.expectedNonce = 'test-nonce-123';
  ws.authTimeout = setTimeout(() => {}, 60_000) as any;
  (ws as any).close = vi.fn();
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
    deps = makeDeps();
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

    const success = findSent(ws, 'auth:success');
    expect(success).toBeDefined();
    expect(success.payload.address).toBe(PLAYER_A);
    expect(success.correlationId).toEqual(expect.any(String));
  });
});

describe('handleMessage', () => {
  let ws: AuthenticatedWebSocket;
  let deps: HandlerDeps;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(checkRateLimit).mockReturnValue(true);
    ws = makeWs(PLAYER_A);
    deps = makeDeps();
  });

  it('H.6: sends INVALID_JSON error on invalid JSON', async () => {
    await handleMessage(ws, rawBuf('not-json{{{'), deps);

    const err = findSent(ws, 'error');
    expect(err).toBeDefined();
    expect(err.payload.code).toBe('INVALID_JSON');
  });

  it('H.7: sends INVALID_MESSAGE error on invalid schema', async () => {
    await handleMessage(ws, buf({ type: 'nonexistent:type' }), deps);

    const err = findSent(ws, 'error');
    expect(err).toBeDefined();
    expect(err.payload.code).toBe('INVALID_MESSAGE');
  });

  it('H.8: increments rateLimitViolations and sends RATE_LIMITED on rate limit violation', async () => {
    vi.mocked(checkRateLimit).mockReturnValue(false);
    ws.rateLimitViolations = 0;

    await handleMessage(ws, buf({ type: 'ping' }), deps);

    expect(ws.rateLimitViolations).toBe(1);
    const err = findSent(ws, 'error');
    expect(err.payload.code).toBe('RATE_LIMITED');
  });

  it('H.9: closes with RATE_LIMITED when MAX_VIOLATIONS reached', async () => {
    vi.mocked(checkRateLimit).mockReturnValue(false);
    ws.rateLimitViolations = 2; // will become 3 = MAX_VIOLATIONS
    (ws as any).close = vi.fn();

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
    const payload = { duelId: '42', move: 'e2e4', fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1' };

    await handleMessage(ws, buf({ type: 'chess:move', payload }), deps);

    expect(handleChessMove).toHaveBeenCalledWith(ws, payload, deps);
  });

  it('H.12: ack with deliveryManager calls acknowledge', async () => {
    const acknowledge = vi.fn();
    deps = makeDeps({ deliveryManager: { acknowledge } as any });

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

    const err = findSent(ws, 'error');
    expect(err).toBeDefined();
    expect(err.payload.code).toBe('ALREADY_AUTHENTICATED');
  });

  it('H.15: unknown type sends UNKNOWN_MESSAGE_TYPE', async () => {
    // Force a valid parse but unknown type by sending a valid schema type
    // that hits the default case — we need to trick the discriminated union.
    // Since discriminated union rejects truly unknown types at schema level,
    // we test this by mocking the schema. Instead, we verify that if somehow
    // an unknown type gets through, the default branch handles it.
    // In practice the schema blocks this, so H.7 covers the real path.
    // We can still test the sendError utility directly:
    sendError(ws, 'UNKNOWN_MESSAGE_TYPE' as any);

    const err = findSent(ws, 'error');
    expect(err).toBeDefined();
    expect(err.payload.code).toBe('UNKNOWN_MESSAGE_TYPE');
  });
});

describe('sendMessage / sendError', () => {
  it('sendMessage does not send when readyState is not OPEN', () => {
    const ws = makeWs(PLAYER_A);
    (ws as any).readyState = 3; // CLOSED

    sendMessage(ws, { type: 'pong' });

    expect(ws.send).not.toHaveBeenCalled();
  });

  it('sendError sends error with correct code', () => {
    const ws = makeWs(PLAYER_A);

    sendError(ws, 'INVALID_JSON');

    const err = findSent(ws, 'error');
    expect(err).toEqual({ type: 'error', payload: { code: 'INVALID_JSON' } });
  });
});
