/**
 * handleMessage — correlationId echo for request-response messages.
 *
 * TDD RED phase — tests describe DESIRED behavior:
 *   When a client sends a message with correlationId, the server response
 *   for that message type MUST include the SAME correlationId (echoed).
 *   The client uses correlationId to match responses to requests.
 *
 * Current code: sendMessage calls in handlers use crypto.randomUUID()
 * (new correlationId), NOT echoing the incoming message's correlationId.
 * Expected code: handler reads incoming msg.correlationId and echoes it
 * in the response.
 *
 * We mock ClientMessageSchema so queue:join accepts correlationId,
 * then test handleMessage → sendMessages echoes it.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PLAYER_A, TIER_1 } from '../__tests__/factories/constants.js';
import { makeHandlerDeps } from '../__tests__/factories/handler-deps.js';
import { makeWs, sentMessages } from '../__tests__/factories/mock-ws.js';
import type { HandlerDeps } from './handlers.js';
import { handleMessage, sendMessage } from './handlers.js';
import { ClientMessageSchema } from './schemas.js';

// ── Mocks ─────────────────────────────────────────────────────────────

// Mock ClientMessageSchema to accept correlationId on queue:join
vi.mock('./schemas.js', () => {
  const actual = vi.importActual<typeof import('./schemas.js')>('./schemas.js');
  return {
    ...actual,
    AuthMessageSchema: { safeParse: vi.fn().mockReturnValue({ success: false }) },
    ClientMessageSchema: {
      safeParse: vi.fn().mockImplementation((data: unknown) => {
        if (typeof data === 'object' && data !== null) {
          const obj = data as Record<string, unknown>;
          if (obj.type === 'queue:join') {
            return {
              success: true,
              data: {
                type: 'queue:join',
                correlationId: obj.correlationId as string | undefined,
                payload: obj.payload,
              },
            };
          }
        }
        return { success: false, error: new Error('invalid') };
      }),
    },
  };
});

// Mock rate limiter to always pass
vi.mock('./rate-limiter.js', () => {
  const actual = vi.importActual<typeof import('./rate-limiter.js')>('./rate-limiter.js');
  return {
    ...actual,
    checkRateLimit: vi.fn().mockReturnValue(true),
  };
});

// ── Helpers ───────────────────────────────────────────────────────────

function makeJoinPayload(correlationId?: string): Record<string, unknown> {
  const base: Record<string, unknown> = {
    type: 'queue:join',
    payload: { tier: TIER_1, gameType: 0 },
  };
  if (correlationId) {
    base.correlationId = correlationId;
  }
  return base;
}

function findMessage(ws: ReturnType<typeof makeWs>, type: string) {
  return sentMessages(ws).find(
    (m: unknown) => (m as { type?: string }).type === type,
  );
}

// ── Tests ─────────────────────────────────────────────────────────────

describe('handleMessage — correlationId echo', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  // ── C1: queue:join with correlationId → response echoes it ─────────

  it('C1 — client sends queue:join with correlationId "req-cid-1", response echoes correlationId "req-cid-1"', async () => {
    const ws = makeWs(PLAYER_A);
    const deps = makeHandlerDeps();

    const msg = JSON.stringify(makeJoinPayload('req-cid-1'));

    await handleMessage(ws, Buffer.from(msg), deps);

    const joinedMsg = findMessage(ws, 'queue:joined');

    expect(joinedMsg).toBeDefined();
    // biome-ignore lint/suspicious/noExplicitAny: test — ServerMessage shape
    expect((joinedMsg as any).correlationId).toBe('req-cid-1');
  });

  // ── C2: message without correlationId → response has no correlationId ─

  it('C2 — client sends queue:join WITHOUT correlationId → response has no correlationId', async () => {
    const ws = makeWs(PLAYER_A);
    const deps = makeHandlerDeps();

    const msg = JSON.stringify(makeJoinPayload());

    await handleMessage(ws, Buffer.from(msg), deps);

    const joinedMsg = findMessage(ws, 'queue:joined');

    expect(joinedMsg).toBeDefined();
    // No correlationId field when the request had none
    // biome-ignore lint/suspicious/noExplicitAny: test
    expect((joinedMsg as any).correlationId).toBeUndefined();
  });
});