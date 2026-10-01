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
});
