import { afterEach, describe, expect, it, vi } from 'vitest';
import { createReauthHandler } from './reauth.js';
import type { SessionManager } from './sessions.js';
import type { AuthenticatedWebSocket } from './types.js';

function makeWs(overrides: Partial<AuthenticatedWebSocket> = {}): AuthenticatedWebSocket {
  return {
    authenticated: true,
    address: '0xabc',
    lastAuthValidation: 0,
    close: vi.fn(),
    ...overrides,
  } as unknown as AuthenticatedWebSocket;
}

describe('createReauthHandler', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('closes the socket with 4001 when the session no longer exists', async () => {
    vi.useFakeTimers();
    const sessions = { get: vi.fn().mockReturnValue(undefined) } as unknown as SessionManager;
    const ws = makeWs();

    createReauthHandler({ sessions, intervalMs: 1_000 })(ws);
    await vi.advanceTimersByTimeAsync(1_000);

    expect(ws.close).toHaveBeenCalledWith(4001, 'Session expired');
  });

  it('refreshes lastAuthValidation and keeps the socket open for a live session', async () => {
    vi.useFakeTimers();
    const sessions = {
      get: vi.fn().mockReturnValue({ address: '0xabc' }),
    } as unknown as SessionManager;
    const ws = makeWs();

    createReauthHandler({ sessions, intervalMs: 1_000 })(ws);
    await vi.advanceTimersByTimeAsync(1_000);

    expect(ws.close).not.toHaveBeenCalled();
    expect(ws.lastAuthValidation).toBeGreaterThan(0);
  });

  it('skips re-validation for unauthenticated sockets', async () => {
    vi.useFakeTimers();
    const get = vi.fn();
    const sessions = { get } as unknown as SessionManager;
    const ws = makeWs({ authenticated: false });

    createReauthHandler({ sessions, intervalMs: 1_000 })(ws);
    await vi.advanceTimersByTimeAsync(1_000);

    expect(get).not.toHaveBeenCalled();
    expect(ws.close).not.toHaveBeenCalled();
  });

  it('closes the socket when lastAuthValidation is older than 2 intervals', async () => {
    vi.useFakeTimers();
    const sessions = {
      get: vi.fn().mockReturnValue({ address: '0xabc' }),
    } as unknown as SessionManager;
    // Simulate a stale session: lastAuthValidation was set long ago
    const staleTime = Date.now() - 3_000; // 3 intervals of 1s
    const ws = makeWs({ lastAuthValidation: staleTime });

    createReauthHandler({ sessions, intervalMs: 1_000 })(ws);

    // Before the timer fires, lastAuthValidation is stale (3s > 2 * 1s)
    await vi.advanceTimersByTimeAsync(1_000);

    expect(ws.close).toHaveBeenCalledWith(4001, 'Session expired');
  });
});
