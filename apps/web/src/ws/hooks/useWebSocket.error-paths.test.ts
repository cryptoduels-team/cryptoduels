/**
 * useWebSocket — error/edge path tests.
 *
 * Sibling of useWebSocket.test.ts (which covers happy path + reconnect).
 * Split for CLAUDE.md 400-LoC compliance. Covers:
 *   - UW.E1  backpressure drop (bufferedAmount > 64KB, non-ack)
 *   - UW.E2  invalid JSON on first frame → ws:invalid_json log + skip
 *   - UW.E3  payload non-object (array/null/primitive) → ws:invalid_payload_shape log
 *   - UW.E4  nonce without `type` field (top-level nonce string) → SIWE flow runs
 *   - UW.E5  SIWE signMessageAsync throws → ws:siwe_auth_failed log + close 4001
 *   - UW.E6  flushQueue logs expired entries (ws:flush_expired_dropped)
 *   - UW.E7  ws.onerror → ws:transport_error log + ws.close()
 *   - UW.E8  auth code 4001 with authFailures >= MAX → ws:auth_exhausted + disconnect
 *   - UW.E9  disconnect() clears active reconnect timer
 */

import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mockSignMessageAsync = vi.fn();

vi.mock('wagmi', () => ({
  useAccount: vi.fn(() => ({ address: undefined, isConnected: false })),
  useConnectorClient: vi.fn(() => ({ data: undefined })),
  useSignMessage: vi.fn(() => ({ signMessageAsync: mockSignMessageAsync })),
}));

vi.mock('siwe', () => ({
  SiweMessage: class MockSiweMessage {
    prepareMessage() {
      return 'prepared-siwe-message';
    }
  },
}));

vi.mock('@/contracts/addresses', () => ({ CHAIN_ID: 2020 }));

vi.mock('@/ws/lib/ws-log', () => {
  const callable = vi.fn();
  Object.assign(callable, { info: vi.fn(), error: vi.fn() });
  return { wsLog: callable };
});

class MockWebSocket {
  static OPEN = 1;
  static CONNECTING = 0;
  static CLOSING = 2;
  static CLOSED = 3;

  readyState = MockWebSocket.OPEN;
  bufferedAmount = 0;
  url: string;

  onmessage: ((event: { data: string }) => void) | null = null;
  onclose: ((event: { code: number; reason: string }) => void) | null = null;
  onerror: (() => void) | null = null;

  send = vi.fn();
  close: ReturnType<typeof vi.fn>;

  constructor(url: string) {
    this.close = vi.fn(() => {
      this.readyState = MockWebSocket.CLOSED;
    });
    MockWebSocket.instances.push(this);
    this.url = url;
  }

  static instances: MockWebSocket[] = [];
  static lastInstance(): MockWebSocket {
    return MockWebSocket.instances[MockWebSocket.instances.length - 1];
  }
  static reset(): void {
    MockWebSocket.instances = [];
  }

  simulateMessage(data: unknown): void {
    this.onmessage?.({
      data: typeof data === 'string' ? data : JSON.stringify(data),
    });
  }

  simulateClose(code: number, reason = ''): void {
    this.onclose?.({ code, reason });
  }

  simulateError(): void {
    this.onerror?.();
  }
}

// eslint-disable-next-line import/order
import { useAccount, useConnectorClient } from 'wagmi';
// eslint-disable-next-line import/order
import { useWebSocket } from './useWebSocket';
// eslint-disable-next-line import/order
import { wsLog } from '@/ws/lib/ws-log';

const WS_URL = 'wss://test.cryptoduels.com/ws';
const PLAYER_ADDRESS = '0xAbCdEf0123456789AbCdEf0123456789AbCdEf01';

function setWalletConnected(connected: boolean): void {
  (useAccount as ReturnType<typeof vi.fn>).mockReturnValue({
    address: connected ? PLAYER_ADDRESS : undefined,
    isConnected: connected,
  });
  (useConnectorClient as ReturnType<typeof vi.fn>).mockReturnValue({
    data: connected ? { account: PLAYER_ADDRESS } : undefined,
  });
}

function renderWsHook(overrides: Record<string, unknown> = {}) {
  return renderHook(() =>
    useWebSocket({
      url: WS_URL,
      maxAttempts: 3,
      maxQueueSize: 3,
      messageTtlMs: 5000,
      ...overrides,
    }),
  );
}

describe('useWebSocket — error/edge paths', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    MockWebSocket.reset();
    mockSignMessageAsync.mockResolvedValue('0xsignature');
    vi.stubGlobal('WebSocket', MockWebSocket);
    setWalletConnected(false);
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('UW.E1 — backpressure drop logs structured when bufferedAmount > 64KB (non-ack)', async () => {
    setWalletConnected(true);
    const { result } = renderWsHook();

    const ws = MockWebSocket.lastInstance();
    await act(async () => {
      ws.simulateMessage({ type: 'auth:success', correlationId: 'a' });
    });

    // Simulate full buffer
    ws.bufferedAmount = 64 * 1024 + 1;
    ws.send.mockClear();

    act(() => {
      // biome-ignore lint/suspicious/noExplicitAny: test — partial ClientMessage
      result.current.send({ type: 'ping' } as any);
    });

    expect(ws.send).not.toHaveBeenCalled();
    expect(wsLog).toHaveBeenCalledWith(
      'ws:backpressure_drop',
      expect.objectContaining({ msgType: 'ping' }),
    );

    // ACK messages bypass backpressure (regression guard)
    act(() => {
      // biome-ignore lint/suspicious/noExplicitAny: test — partial ClientMessage
      result.current.send({ type: 'ack', correlationId: 'x' } as any);
    });
    expect(ws.send).toHaveBeenCalled();
  });

  it('UW.E2 — invalid JSON on incoming frame logs ws:invalid_json and skips', async () => {
    setWalletConnected(true);
    renderWsHook();

    const ws = MockWebSocket.lastInstance();
    await act(async () => {
      ws.simulateMessage('not-valid-json-{{{');
    });

    expect(wsLog).toHaveBeenCalledWith(
      'ws:invalid_json',
      expect.objectContaining({ payloadLength: expect.any(Number) }),
    );
  });

  it('UW.E3 — payload non-object (array) logs ws:invalid_payload_shape', async () => {
    setWalletConnected(true);
    renderWsHook();

    const ws = MockWebSocket.lastInstance();
    // JSON.parse('null') === null → typeof 'object' but === null → invalid
    await act(async () => {
      ws.simulateMessage('null');
    });

    expect(wsLog).toHaveBeenCalledWith(
      'ws:invalid_payload_shape',
      expect.objectContaining({ actualType: 'object' }),
    );
  });

  it('UW.E4 — top-level nonce string without type field triggers SIWE flow', async () => {
    setWalletConnected(true);
    const { result } = renderWsHook();

    const ws = MockWebSocket.lastInstance();

    // No `type` field, just nonce — exercises the `&& !msg.type` branch
    await act(async () => {
      ws.simulateMessage({ nonce: 'top-level-nonce-xyz' });
    });

    expect(result.current.state).toBe('authenticating');
    expect(mockSignMessageAsync).toHaveBeenCalled();
  });

  it('UW.E5 — SIWE signMessageAsync throws Error → ws:siwe_auth_failed log + close 4001', async () => {
    setWalletConnected(true);
    mockSignMessageAsync.mockRejectedValueOnce(new Error('user-rejected'));
    const { result } = renderWsHook();

    const ws = MockWebSocket.lastInstance();
    await act(async () => {
      ws.simulateMessage({ type: 'nonce', nonce: 'n' });
    });

    expect(wsLog).toHaveBeenCalledWith(
      'ws:siwe_auth_failed',
      expect.objectContaining({ error: 'user-rejected', attempt: 1 }),
    );
    expect(ws.close).toHaveBeenCalledWith(4001, 'auth_failed');
    expect(result.current).toBeDefined();
  });

  it('UW.E5b — SIWE rejects with non-Error (string) → log uses String(err) fallback', async () => {
    setWalletConnected(true);
    // Some wallets reject with a bare string. Covers `err instanceof Error ? ... : String(err)`.
    mockSignMessageAsync.mockRejectedValueOnce('user-cancelled-popup');
    renderWsHook();

    const ws = MockWebSocket.lastInstance();
    await act(async () => {
      ws.simulateMessage({ type: 'nonce', nonce: 'n' });
    });

    expect(wsLog).toHaveBeenCalledWith(
      'ws:siwe_auth_failed',
      expect.objectContaining({ error: 'user-cancelled-popup' }),
    );
  });

  it('UW.E6 — flushQueue logs ws:flush_expired_dropped when expired entries present', async () => {
    setWalletConnected(true);
    const { result } = renderWsHook({ messageTtlMs: 1 });

    const ws = MockWebSocket.lastInstance();
    // Mark CONNECTING so messages queue
    ws.readyState = MockWebSocket.CONNECTING;

    act(() => {
      // biome-ignore lint/suspicious/noExplicitAny: test
      result.current.send({ type: 'will-expire' } as any);
    });

    // Advance past TTL
    await act(async () => {
      vi.advanceTimersByTime(100);
    });

    // Now authenticate → flush runs → expired entries logged
    ws.readyState = MockWebSocket.OPEN;
    await act(async () => {
      ws.simulateMessage({ type: 'auth:success', correlationId: 'a' });
    });

    expect(wsLog).toHaveBeenCalledWith(
      'ws:flush_expired_dropped',
      expect.objectContaining({ expiredCount: 1, freshCount: 0 }),
    );
  });

  it('UW.E7 — onerror dispatches ws:transport_error log + ws.close()', async () => {
    setWalletConnected(true);
    renderWsHook();

    const ws = MockWebSocket.lastInstance();
    await act(async () => {
      ws.simulateError();
    });

    expect(wsLog).toHaveBeenCalledWith(
      'ws:transport_error',
      expect.objectContaining({ url: WS_URL }),
    );
    expect(ws.close).toHaveBeenCalled();
  });

  it('UW.E8 — code 4001 after MAX_AUTH_FAILURES logs ws:auth_exhausted', async () => {
    setWalletConnected(true);
    // SIWE fails 3 times consecutively → authFailuresRef reaches MAX
    mockSignMessageAsync.mockRejectedValue(new Error('persistent-reject'));
    renderWsHook({ maxAttempts: 10 });

    // Walk through 3 SIWE failures. Each triggers close(4001, 'auth_failed')
    // → onclose with code=4001 increments authFailuresRef via SIWE catch.
    // Once authFailuresRef >= MAX (3), onclose hits ws:auth_exhausted.
    for (let i = 0; i < 3; i++) {
      const ws = MockWebSocket.lastInstance();
      // react-doctor-disable-next-line react-doctor/async-await-in-loop
      await act(async () => {
        ws.simulateMessage({ type: 'nonce', nonce: 'n' + i });
      });
      // react-doctor-disable-next-line react-doctor/async-await-in-loop
      await act(async () => {
        ws.simulateClose(4001);
      });
      // react-doctor-disable-next-line react-doctor/async-await-in-loop
      await act(async () => {
        vi.advanceTimersByTime(35_000);
      });
    }

    expect(wsLog).toHaveBeenCalledWith(
      'ws:auth_exhausted',
      expect.objectContaining({ failures: expect.any(Number) }),
    );
  });

  it('UW.E8b — onclose after unmount early-returns (no setState, no reconnect)', async () => {
    setWalletConnected(true);
    const { result, unmount } = renderWsHook();

    const ws = MockWebSocket.lastInstance();
    await act(async () => {
      ws.simulateMessage({ type: 'auth:success', correlationId: 'a' });
    });
    expect(result.current.state).toBe('connected');

    const countBefore = MockWebSocket.instances.length;
    unmount();

    // Now simulate a late close arriving after unmount: hook should noop
    // (covers `if (!mountedRef.current) return` early branch in onclose).
    await act(async () => {
      ws.simulateClose(1006);
    });
    await act(async () => {
      vi.advanceTimersByTime(60_000);
    });
    expect(MockWebSocket.instances.length).toBe(countBefore);
  });

  it('UW.E9 — disconnect() clears an active reconnect timer', async () => {
    setWalletConnected(true);
    const { result } = renderWsHook();

    const ws = MockWebSocket.lastInstance();
    ws.readyState = MockWebSocket.CLOSED;
    await act(async () => {
      ws.simulateClose(1006);
    });
    expect(result.current.state).toBe('reconnecting');

    const countBeforeDisconnect = MockWebSocket.instances.length;
    act(() => result.current.disconnect());

    // Advance well past any backoff — disconnect cleared the timer
    await act(async () => {
      vi.advanceTimersByTime(60_000);
    });

    expect(MockWebSocket.instances.length).toBe(countBeforeDisconnect);
    expect(result.current.state).toBe('disconnected');
  });
});
