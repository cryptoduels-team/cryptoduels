/**
 * RED tests for deepsec findings A and B — rate-limit bypass in handleMessage.
 *
 * Finding A (handlers.ts:154-156): auth:siwe messages skip the rate-limit check
 * because of the `if (msg.type !== 'auth:siwe')` guard. An authenticated client
 * can flood auth:siwe with no cost.
 *
 * Finding B (handlers.ts:134-150): JSON.parse failures return BEFORE the
 * rate-limit check. Same for Zod safeParse failures. Neither path increments
 * rateLimitViolations nor eventually disconnects.
 *
 * These tests use the REAL checkRateLimit and REAL ClientMessageSchema
 * (no mock for rate-limiter.js) so the bypass behaviour is observable.
 *
 * At least tests RL-A.1, RL-A.2, RL-B.1, and RL-B.2 MUST FAIL on the
 * current (unpatched) code — that is the RED gate.
 */

import { WsErrorCode } from '@cryptoduels/shared/types/ws-error-codes';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PLAYER_A } from '../__tests__/factories/constants.js';
import { makeHandlerDeps } from '../__tests__/factories/handler-deps.js';
import { findSent, makeWs } from '../__tests__/factories/mock-ws.js';
import { CLOSE_CODES } from './close-codes.js';
import type { HandlerDeps } from './handlers.js';
import { handleMessage } from './handlers.js';
import type { AuthenticatedWebSocket } from './types.js';

// ── Mocks (logger only — rate-limiter intentionally NOT mocked) ───────

vi.mock('../logger.js', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    fatal: vi.fn(),
  },
}));

// Domain command handlers — not under test here, just need them to not throw.
vi.mock('./commands/join-queue.js', () => ({ handleJoinQueue: vi.fn() }));
vi.mock('./commands/leave-queue.js', () => ({ handleLeaveQueue: vi.fn() }));
vi.mock('./commands/choose.js', () => ({ handleChoose: vi.fn() }));
vi.mock('./commands/chess-move.js', () => ({ handleChessMove: vi.fn() }));
vi.mock('./commands/chess-resign.js', () => ({ handleChessResign: vi.fn() }));
vi.mock('./commands/chess-draw.js', () => ({
  handleChessDrawOffer: vi.fn(),
  handleChessDrawAccept: vi.fn(),
}));
vi.mock('./commands/pong-input.js', () => ({ handlePongPaddleInput: vi.fn() }));
vi.mock('./commands/pong-resign.js', () => ({ handlePongResign: vi.fn() }));

// ── Helpers ───────────────────────────────────────────────────────────

function buf(obj: unknown): Buffer {
  return Buffer.from(JSON.stringify(obj));
}

function rawBuf(str: string): Buffer {
  return Buffer.from(str);
}

/** Make a socket with a mocked close method. */
function makeAuthWs(address: `0x${string}` = PLAYER_A): AuthenticatedWebSocket {
  const ws = makeWs(address);
  (ws as unknown as { close: ReturnType<typeof vi.fn> }).close = vi.fn();
  return ws;
}

const AUTH_SIWE_MSG = {
  type: 'auth:siwe' as const,
  payload: { message: 'siwe-message-content', signature: '0xsig123' },
};

// ── Finding A: auth:siwe bypass ───────────────────────────────────────
//
// auth:siwe is in ClientMessageSchema so it passes Zod, but the guard at
// handlers.ts:155 (`if (msg.type !== 'auth:siwe')`) means checkRateLimit is
// never called for it. An authenticated client can flood auth:siwe messages
// with no rate cap, no rateLimitViolations increment, and no disconnect.
//
// The _default bucket has capacity=10. Without the bypass, sending 14 messages
// (10 + 1 violation-per-excess to reach MAX_VIOLATIONS=3) would trigger close.
// With the bypass, each message just gets ALREADY_AUTHENTICATED with no penalty.

describe('Finding A — auth:siwe skips rate-limit for authenticated clients', () => {
  let ws: AuthenticatedWebSocket;
  let deps: HandlerDeps;

  beforeEach(() => {
    vi.useFakeTimers();
    ws = makeAuthWs();
    deps = makeHandlerDeps();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  // RED: current code never calls checkRateLimit for auth:siwe, so
  // rateLimitViolations stays 0 and the socket never closes.
  // After the fix this test should PASS (violations increment + close fires).
  it('RL-A.1: auth:siwe flood increments rateLimitViolations after bucket exhausted', async () => {
    // _default bucket has capacity=10. Exhaust it, then send 1 more to get violation.
    // With fake timers at a fixed point, no refill occurs.
    for (let i = 0; i < 11; i++) {
      await handleMessage(ws, buf(AUTH_SIWE_MSG), deps);
    }

    // After 11 messages: 10 consumed bucket tokens, 11th should trigger violation.
    // RED: current code never increments rateLimitViolations for auth:siwe.
    expect(ws.rateLimitViolations).toBeGreaterThan(0);
  });

  // RED: current code never closes the socket for auth:siwe floods.
  it('RL-A.2: auth:siwe flood beyond MAX_VIOLATIONS closes socket with RATE_LIMITED', async () => {
    // Send 13 auth:siwe messages. _default capacity=10, so msgs 11, 12, 13
    // each produce a violation. After 3 violations (msg 13), ws.close should fire.
    for (let i = 0; i < 13; i++) {
      await handleMessage(ws, buf(AUTH_SIWE_MSG), deps);
    }

    // RED: current code sends ALREADY_AUTHENTICATED but never closes.
    expect(ws.close).toHaveBeenCalledWith(CLOSE_CODES.RATE_LIMITED, 'Rate limit exceeded');
  });

  // Sanity (passing baseline): auth:siwe within bucket still gets ALREADY_AUTHENTICATED
  it('RL-A.0 (baseline): first auth:siwe when authenticated sends ALREADY_AUTHENTICATED', async () => {
    await handleMessage(ws, buf(AUTH_SIWE_MSG), deps);

    const err = findSent(ws, 'error');
    // ALREADY_AUTHENTICATED → AUTH_FAILED on the wire (4031)
    expect(err?.payload.code).toBe(WsErrorCode.AUTH_FAILED);
  });
});

// ── Finding B: malformed JSON bypasses rate-limit ─────────────────────
//
// At handlers.ts:137-139, JSON.parse failures return BEFORE the rate-limit
// check at line 155-163. Sending garbage bytes is unlimited: no violation
// count, no disconnect.

describe('Finding B1 — malformed JSON bypasses rate-limit', () => {
  let ws: AuthenticatedWebSocket;
  let deps: HandlerDeps;

  beforeEach(() => {
    vi.useFakeTimers();
    ws = makeAuthWs();
    deps = makeHandlerDeps();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  // RED: current code returns at the JSON.parse catch with no violation count.
  it('RL-B.1: repeated malformed JSON increments rateLimitViolations', async () => {
    // Send enough malformed JSON buffers to exhaust default bucket and trigger violations.
    // Current code: each returns early with INVALID_JSON, never incrementing violations.
    for (let i = 0; i < 13; i++) {
      await handleMessage(ws, rawBuf('not-json{garbage'), deps);
    }

    // RED: rateLimitViolations stays 0 in current code.
    expect(ws.rateLimitViolations).toBeGreaterThan(0);
  });

  // RED: current code never closes for malformed JSON floods.
  it('RL-B.2: malformed JSON flood eventually closes socket with RATE_LIMITED', async () => {
    // Send 50 malformed buffers. After fix: bucket exhausts, violations reach
    // MAX_VIOLATIONS=3, socket closes. Before fix: no close.
    for (let i = 0; i < 50; i++) {
      await handleMessage(ws, rawBuf(`bad-json-${i}`), deps);
    }

    // RED: ws.close never called in current code for malformed JSON.
    expect(ws.close).toHaveBeenCalledWith(CLOSE_CODES.RATE_LIMITED, 'Rate limit exceeded');
  });
});

// ── Finding B: Zod-invalid messages bypass rate-limit ─────────────────
//
// At handlers.ts:143-150, Zod safeParse failures return BEFORE the rate-limit
// check. Sending valid JSON with an unrecognised shape is unlimited.

describe('Finding B2 — Zod-invalid messages bypass rate-limit', () => {
  let ws: AuthenticatedWebSocket;
  let deps: HandlerDeps;

  beforeEach(() => {
    vi.useFakeTimers();
    ws = makeAuthWs();
    deps = makeHandlerDeps();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  // RED: current code returns at the safeParse failure with no violation count.
  it('RL-B.3: Zod-invalid messages increment rateLimitViolations', async () => {
    // Valid JSON, wrong shape — passes JSON.parse, fails ClientMessageSchema.
    const zodInvalid = { type: 'nonexistent:type', payload: {} };

    for (let i = 0; i < 13; i++) {
      await handleMessage(ws, buf(zodInvalid), deps);
    }

    // RED: rateLimitViolations stays 0 in current code.
    expect(ws.rateLimitViolations).toBeGreaterThan(0);
  });

  // RED: current code never closes for Zod-invalid floods.
  it('RL-B.4: Zod-invalid flood eventually closes socket with RATE_LIMITED', async () => {
    const zodInvalid = { type: 'nonexistent:type', payload: {} };

    for (let i = 0; i < 50; i++) {
      await handleMessage(ws, buf(zodInvalid), deps);
    }

    // RED: ws.close never called in current code for Zod-invalid messages.
    expect(ws.close).toHaveBeenCalledWith(CLOSE_CODES.RATE_LIMITED, 'Rate limit exceeded');
  });

  // Sanity (passing baseline): Zod-invalid still gets INVALID_MESSAGE error
  it('RL-B.0 (baseline): Zod-invalid message sends INVALID_MESSAGE error', async () => {
    const zodInvalid = { type: 'nonexistent:type', payload: {} };
    await handleMessage(ws, buf(zodInvalid), deps);

    const err = findSent(ws, 'error');
    expect(err?.payload.code).toBe(WsErrorCode.INVALID_MESSAGE);
  });
});
