/**
 * A handler that THROWS must still leave one failure line that carries the
 * request context.
 *
 * The failure line used to be emitted by the last-resort catch in ws/server.ts,
 * which lives OUTSIDE the `runWithContext` scope opened in handlers.ts:61. When a
 * handler threw — the DLQ path of the duel-creation saga being the documented
 * case — the operator got `address` and the error message, but NOT the
 * `correlationId` the client sent nor the `command` being executed. During an
 * incident with thousands of concurrent connections, an address alone does not
 * correlate anything; the line must carry what the client sent.
 *
 * This test pins both halves: the line is emitted WITH the context, and the
 * outer catch does not duplicate it without.
 */
import { describe, expect, it, vi } from 'vitest';
import type { DuelStateManager } from '../duels/state.js';
import type { IMatchmakingQueue } from '../infra/interfaces.js';
import { logger } from '../logger.js';
import { handleMessage } from './handlers.js';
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

const PLAYER = '0xaaa0000000000000000000000000000000000000' as `0x${string}`;
/** `CorrelationId` in the shared schema accepts a UUID or a ULID — nothing else. */
const CORRELATION_ID = '3f2a1b4c-5d6e-4f70-8192-a3b4c5d6e7f8';

function makeWs() {
  return {
    authenticated: true,
    address: PLAYER,
    lastAuthValidation: Date.now(),
    readyState: 1,
    expectedNonce: '0xnonce',
    authTimeout: undefined,
    releaseIpCapSlot: undefined,
    close: vi.fn(),
    send: vi.fn(),
    rateLimitViolations: 0,
  } as unknown as import('./types.js').AuthenticatedWebSocket;
}

function makeDeps(addPlayer: () => Promise<never>) {
  const sessions = {
    register: vi.fn(),
    remove: vi.fn(),
    get: vi.fn(),
    notifyPlayer: vi.fn(),
    notifyPlayers: vi.fn(),
    onlineCount: 0,
    values: vi.fn().mockReturnValue([]),
    entries: vi.fn().mockReturnValue([]),
    closeAll: vi.fn(),
  } as unknown as SessionManager;
  return {
    redis: {},
    sessions,
    siweVerifier: {},
    matchmaking: { addPlayer } as unknown as IMatchmakingQueue,
    duelCreator: {},
    duelState: {} as unknown as DuelStateManager,
    config: {},
    publicClient: {},
  } as unknown as import('./handlers.js').HandlerDeps;
}

const frame = () =>
  Buffer.from(
    JSON.stringify({
      type: 'queue:join',
      correlationId: CORRELATION_ID,
      payload: { tier: 1 },
    }),
  );

describe('handler failure lines keep the request context', () => {
  it('HCX.1 — the failure line carries playerId, command and correlationId', async () => {
    const ws = makeWs();

    // The trigger is irrelevant: ANY throw from inside the handler must land in
    // this scope. The deps here are deliberately thin, so the throw comes from
    // an unimplemented dependency rather than from a domain rule.
    await expect(
      handleMessage(
        ws,
        frame(),
        makeDeps(() => Promise.reject(new Error('boom'))),
      ),
    ).rejects.toThrow();

    const call = vi
      .mocked(logger.error)
      .mock.calls.find(([action]) => action === 'ws:handler_error');
    expect(call).toBeDefined();
    expect(call?.[1]).toMatchObject({
      playerId: PLAYER,
      command: 'queue:join',
      correlationId: CORRELATION_ID,
    });
    const entry = call?.[1] as { error?: unknown } | undefined;
    expect(typeof entry?.error).toBe('string');
  });

  it('HCX.2 — the error is marked so the outer catch does not log it again', async () => {
    // `clearMocks` is off worker-wide, so history accumulates across tests.
    vi.mocked(logger.error).mockClear();
    const ws = makeWs();
    let caught: unknown;
    try {
      await handleMessage(
        ws,
        frame(),
        makeDeps(() => Promise.reject(new Error('boom'))),
      );
    } catch (err) {
      caught = err;
    }

    const { HANDLER_ERROR_LOGGED } = await import('./handlers.js');
    expect(caught).toBeInstanceOf(Error);
    expect(HANDLER_ERROR_LOGGED in (caught as object)).toBe(true);
    expect(
      vi.mocked(logger.error).mock.calls.filter(([a]) => a === 'ws:handler_error'),
    ).toHaveLength(1);
  });
});
