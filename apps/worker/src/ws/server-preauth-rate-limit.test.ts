/**
 * Pre-auth rate limiting (S1).
 *
 * Before SIWE completes, every inbound message used to start a full auth
 * handler — JSON parse, schema validation, then an ECDSA verification plus
 * Redis and RPC work — with nothing bounding how many ran at once. The buckets
 * in `rate-limiter.ts` only applied after authentication.
 *
 * These tests drive the real server through the WS harness, so they fail if
 * `server.ts` stops calling `checkRateLimit` on the unauthenticated branch.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { WebSocket } from 'ws';
import {
  bootWsHarness,
  closeClient,
  openClient,
  type WsHarness,
} from '../__tests__/factories/ws-test-harness.js';
import { AUTH_MESSAGE_BUCKET, checkRateLimit } from './rate-limiter.js';

/**
 * The limiter keys its buckets off the socket instance in a WeakMap, so any
 * stable object works and a real WebSocket is not needed.
 */
function fakeSocket(): WebSocket {
  return { _probe: true } as unknown as WebSocket;
}

const AUTH_MESSAGE = JSON.stringify({
  type: 'auth:siwe',
  payload: { message: 'not-a-siwe-message', signature: `0x${'00'.repeat(65)}` },
});

/** Collect the error envelopes and the close code the server produced. */
async function floodThenClose(
  port: number,
  messages: number,
): Promise<{ codes: number[]; closeCode: number | undefined }> {
  const client = await openClient(port);
  const codes: number[] = [];
  let closeCode: number | undefined;

  client.on('message', (raw) => {
    const parsed = JSON.parse(raw.toString()) as { type?: string; payload?: { code?: number } };
    if (parsed.type === 'error' && typeof parsed.payload?.code === 'number') {
      codes.push(parsed.payload.code);
    }
  });

  const closed = new Promise<void>((resolve) => {
    client.on('close', (code) => {
      closeCode = code;
      resolve();
    });
  });

  for (let i = 0; i < messages; i++) {
    if (client.readyState === 1) client.send(AUTH_MESSAGE);
  }

  await closed;
  await closeClient(client);
  return { codes, closeCode };
}

describe('pre-auth rate limit (S1)', () => {
  let harness: WsHarness;

  beforeEach(async () => {
    harness = await bootWsHarness();
  });

  afterEach(async () => {
    await harness.close();
  });

  it('S1.1 — an unauthenticated flood is throttled and closed with 4003', async () => {
    // 5 pass the bucket, then three violations trip MAX_VIOLATIONS.
    const verify = vi.spyOn(harness.deps.siweVerifier, 'verify');
    const { codes, closeCode } = await floodThenClose(harness.port, 10);

    expect(codes).toEqual([4003, 4003, 4003]);
    expect(closeCode).toBe(4003);
    // The invariant that survives any delivery ordering: the bucket caps the
    // expensive work, so no more than five verifications start per socket.
    expect(verify.mock.calls.length).toBeLessThanOrEqual(5);
  });

  it('S1.2 — a legitimate single attempt is not throttled', async () => {
    // One message reaches the auth logic, which rejects it with 4001. What
    // matters here is that the throttle did not answer first: a capacity of
    // zero would make the first honest attempt fail on the wrong reason.
    const { codes, closeCode } = await floodThenClose(harness.port, 1);

    expect(codes).not.toContain(4003);
    expect(closeCode).toBe(4001);
  });

  describe('bucket configuration', () => {
    it('S1.3 — auth bucket allows a 5-message burst, then refills at 1/s', () => {
      vi.useFakeTimers();
      const ws = fakeSocket();
      for (let i = 0; i < 5; i++) expect(checkRateLimit(ws, AUTH_MESSAGE_BUCKET)).toBe(true);
      expect(checkRateLimit(ws, AUTH_MESSAGE_BUCKET)).toBe(false);
      vi.advanceTimersByTime(1_000);
      expect(checkRateLimit(ws, AUTH_MESSAGE_BUCKET)).toBe(true);
      vi.useRealTimers();
    });

    it('S1.4 — a burst of 60 messages in one tick still stops at the bucket', () => {
      vi.useFakeTimers();
      const ws = fakeSocket();
      let allowed = 0;
      for (let i = 0; i < 60; i++) {
        if (checkRateLimit(ws, AUTH_MESSAGE_BUCKET)) allowed++;
      }
      // The auth bucket, not the global cap, is what bounds a burst: 5 tokens,
      // no refill inside the same instant. `auth` is deliberately absent from
      // GLOBAL_EXEMPT_TYPES, so pre-auth traffic also spends the global budget.
      expect(allowed).toBe(5);
      vi.useRealTimers();
    });
  });
});
