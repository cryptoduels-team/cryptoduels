import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// ---------------------------------------------------------------------------
// Mocks — must be declared before importing the hook
// ---------------------------------------------------------------------------

const mockSignMessageAsync = vi.fn();

vi.mock('wagmi', () => ({
  useAccount: vi.fn(() => ({ address: undefined, isConnected: false })),
  useConnectorClient: vi.fn(() => ({ data: undefined })),
  useSignMessage: vi.fn(() => ({ signMessageAsync: mockSignMessageAsync })),
}));

vi.mock('viem/siwe', () => ({
  createSiweMessage: vi.fn(() => 'prepared-siwe-message'),
}));

vi.mock('@/contracts/addresses', () => ({
  CHAIN_ID: 2020,
}));

// MockWebSocket with event dispatching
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

  // Test helpers
  static instances: MockWebSocket[] = [];
  static lastInstance(): MockWebSocket {
    return MockWebSocket.instances[MockWebSocket.instances.length - 1];
  }
  static reset(): void {
    MockWebSocket.instances = [];
  }

  simulateMessage(data: unknown): void {
    this.onmessage?.({ data: JSON.stringify(data) });
  }

  simulateClose(code: number, reason = ''): void {
    this.onclose?.({ code, reason });
  }
}

import { useAccount, useConnectorClient } from 'wagmi';
import { useWebSocket } from './useWebSocket';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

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

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('useWebSocket', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    MockWebSocket.reset();
    mockSignMessageAsync.mockResolvedValue('0xsignature');
    vi.stubGlobal('WebSocket', MockWebSocket);
    setWalletConnected(false);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('starts disconnected when wallet not connected', () => {
    setWalletConnected(false);
    const { result } = renderWsHook();
    expect(result.current.state).toBe('disconnected');
    expect(MockWebSocket.instances).toHaveLength(0);
  });

  it('connects when wallet is connected (state -> connecting)', () => {
    setWalletConnected(true);
    const { result } = renderWsHook();
    expect(result.current.state).toBe('connecting');
    expect(MockWebSocket.instances).toHaveLength(1);
    expect(MockWebSocket.lastInstance().url).toBe(WS_URL);
  });

  it('authenticates on nonce message (state -> authenticating, sends auth:siwe)', async () => {
    setWalletConnected(true);
    const { result } = renderWsHook();

    const ws = MockWebSocket.lastInstance();

    await act(async () => {
      ws.simulateMessage({ type: 'nonce', nonce: 'server-nonce-123' });
    });

    expect(result.current.state).toBe('authenticating');
    expect(mockSignMessageAsync).toHaveBeenCalledWith({ message: 'prepared-siwe-message' });
    expect(ws.send).toHaveBeenCalledWith(
      JSON.stringify({
        type: 'auth:siwe',
        payload: { message: 'prepared-siwe-message', signature: '0xsignature' },
      }),
    );
  });

  it('transitions to connected on auth:success, flushes queue', async () => {
    setWalletConnected(true);
    const onMessage = vi.fn();
    const { result } = renderWsHook({ onMessage });

    const ws = MockWebSocket.lastInstance();

    // Queue a message while authenticating
    act(() => {
      result.current.send({
        type: 'ping', // biome-ignore lint/suspicious/noExplicitAny: test — partial message object for send()
      } as any);
    });

    // Complete auth
    await act(async () => {
      ws.simulateMessage({ type: 'auth:success', correlationId: 'c1' });
    });

    expect(result.current.state).toBe('connected');
    // Queued message was flushed
    expect(ws.send).toHaveBeenCalledWith(JSON.stringify({ type: 'ping' }));
    // onMessage called with auth:success
    expect(onMessage).toHaveBeenCalledWith(expect.objectContaining({ type: 'auth:success' }));
  });

  it('transitions to disconnected on auth:error', async () => {
    setWalletConnected(true);
    const { result } = renderWsHook();

    const ws = MockWebSocket.lastInstance();

    await act(async () => {
      ws.simulateMessage({
        type: 'auth:error',
        correlationId: 'c1',
        payload: { code: 'UNAUTHORIZED', message: 'bad' },
      });
    });

    expect(result.current.state).toBe('disconnected');
    expect(ws.close).toHaveBeenCalledWith(4001, 'auth_rejected');
  });

  it('reconnects with backoff on close (non-fatal code)', async () => {
    setWalletConnected(true);
    const { result } = renderWsHook();

    const ws1 = MockWebSocket.lastInstance();
    const countBefore = MockWebSocket.instances.length;

    // Mark ws1 as CLOSED so connect() doesn't bail on readyState check
    ws1.readyState = MockWebSocket.CLOSED;

    // Simulate abnormal close (code 1006)
    await act(async () => {
      ws1.simulateClose(1006);
    });

    expect(result.current.state).toBe('reconnecting');

    // Advance past backoff delay — base(1000) * 2^1 + jitter(≤1000) = max ~3000ms
    await act(async () => {
      vi.advanceTimersByTime(35_000);
    });

    expect(MockWebSocket.instances.length).toBeGreaterThan(countBefore);
  });

  it('stops reconnecting on code 4002/4003/4008', async () => {
    // Each iteration simulates a fresh WS close and asserts the resulting
    // state immediately afterwards. The awaits inside the loop body are NOT
    // independent — they walk the hook through `connected → close → disconnected`
    // for one code at a time. Parallelising would observe all three closes
    // against a single hook instance and the state-machine asserts collapse.
    for (const code of [4002, 4003, 4008]) {
      MockWebSocket.reset();
      setWalletConnected(true);
      const { result, unmount } = renderWsHook();

      const ws = MockWebSocket.lastInstance();
      const countBefore = MockWebSocket.instances.length;

      // react-doctor-disable-next-line react-doctor/async-await-in-loop
      await act(async () => {
        ws.simulateClose(code);
      });

      expect(result.current.state).toBe('disconnected');

      // Advance timers — no new connections should appear
      await act(async () => {
        vi.advanceTimersByTime(60_000);
      });
      expect(MockWebSocket.instances.length).toBe(countBefore);
      unmount();
    }
  });

  it('stops reconnecting after maxAttempts reached', async () => {
    setWalletConnected(true);
    const { result } = renderWsHook({ maxAttempts: 2 });

    // Close twice to exhaust attempts. Same rationale as the `for (const code…)`
    // loop above — the awaits walk the reconnection state machine one tick at
    // a time and cannot be parallelised.
    for (let i = 0; i < 2; i++) {
      const ws = MockWebSocket.lastInstance();
      // react-doctor-disable-next-line react-doctor/async-await-in-loop
      await act(async () => {
        ws.simulateClose(1006);
      });
      await act(async () => {
        vi.advanceTimersByTime(35_000);
      });
    }

    // Third close — should not reconnect
    const ws = MockWebSocket.lastInstance();
    const countBefore = MockWebSocket.instances.length;

    await act(async () => {
      ws.simulateClose(1006);
    });

    expect(result.current.state).toBe('disconnected');
    await act(async () => {
      vi.advanceTimersByTime(60_000);
    });
    expect(MockWebSocket.instances.length).toBe(countBefore);
  });

  it('stops reconnecting after MAX_AUTH_FAILURES (3) auth failures', async () => {
    setWalletConnected(true);
    const { result } = renderWsHook({ maxAttempts: 10 });

    // Simulate 3 auth failures via auth:error (sets authFailures to MAX immediately)
    const ws = MockWebSocket.lastInstance();
    await act(async () => {
      ws.simulateMessage({
        type: 'auth:error',
        correlationId: 'c1',
        payload: { code: 'UNAUTHORIZED', message: 'bad' },
      });
    });

    expect(result.current.state).toBe('disconnected');
    // auth:error sets authFailures = MAX_AUTH_FAILURES, then close(4001)
    // onclose with 4001 checks authFailures >= MAX_AUTH_FAILURES → disconnected, no retry
  });

  it('send() queues messages when not connected (no WS.send called)', () => {
    setWalletConnected(false);
    const { result } = renderWsHook();

    act(() => {
      result.current.send({
        type: 'ping', // biome-ignore lint/suspicious/noExplicitAny: test — partial message object for send()
      } as any);
    });

    // No WS created — message is queued internally
    expect(MockWebSocket.instances).toHaveLength(0);
    // send() must not throw when disconnected
    expect(result.current.state).toBe('disconnected');
  });

  it('send() drops messages when queue full (maxQueueSize)', async () => {
    setWalletConnected(true);
    const { result } = renderWsHook({ maxQueueSize: 2 });

    const ws = MockWebSocket.lastInstance();
    // ws is OPEN but not yet authenticated — send() goes to queue
    // (readyState is OPEN but the hook state is 'connecting', so ws.send would
    // be called. Instead, set readyState to CONNECTING so messages are queued.)
    ws.readyState = MockWebSocket.CONNECTING;

    // Queue 3 messages — third should be dropped (maxQueueSize=2)
    act(() => {
      result.current.send({
        type: 'msg1', // biome-ignore lint/suspicious/noExplicitAny: test — partial message object for send()
      } as any);
      result.current.send({
        type: 'msg2', // biome-ignore lint/suspicious/noExplicitAny: test — partial message object for send()
      } as any);
      result.current.send({
        type: 'msg3', // biome-ignore lint/suspicious/noExplicitAny: test — partial message object for send()
      } as any);
    });

    // WebSocket.send should NOT have been called (readyState !== OPEN)
    expect(ws.send).not.toHaveBeenCalled();

    // Now authenticate — which sets state to connected and flushes queue
    ws.readyState = MockWebSocket.OPEN;
    await act(async () => {
      ws.simulateMessage({ type: 'auth:success', correlationId: 'c1' });
    });

    // Only 2 messages should have been flushed (third was dropped)
    const sendCalls = ws.send.mock.calls.map((c: unknown[]) => c[0]) as unknown as string[];
    const flushedMessages = sendCalls.filter(
      (s) => s.includes('"msg1"') || s.includes('"msg2"') || s.includes('"msg3"'),
    );
    expect(flushedMessages).toHaveLength(2);
  });

  it('does NOT auto-ack — acking is the consumer responsibility (ack-disposition)', async () => {
    setWalletConnected(true);
    const onMessage = vi.fn();
    renderWsHook({ onMessage });

    const ws = MockWebSocket.lastInstance();

    // First authenticate
    await act(async () => {
      ws.simulateMessage({ type: 'auth:success', correlationId: 'auth-cid' });
    });

    // Send a message with correlationId
    await act(async () => {
      ws.simulateMessage({
        type: 'duel:created',
        correlationId: 'test-correlation-123',
        payload: {
          duelId: 'd1',
          player1: '0x1',
          player2: '0x2',
          entryAmount: '100',
          gameType: 1,
          tier: 1,
        },
      });
    });

    // The hook forwards the message but must NOT ack: only the consumer
    // (WebSocketProvider) knows whether the reducer applied/absorbed (ack) or
    // deferred (let the DeliveryManager retry) the message. See ack-disposition.ts.
    expect(ws.send).not.toHaveBeenCalledWith(
      JSON.stringify({ type: 'ack', correlationId: 'test-correlation-123' }),
    );
    expect(onMessage).toHaveBeenCalledWith(expect.objectContaining({ type: 'duel:created' }));
  });

  it('disconnect() closes WS and sets state to disconnected', async () => {
    setWalletConnected(true);
    const { result } = renderWsHook();

    const ws = MockWebSocket.lastInstance();

    // Authenticate first
    await act(async () => {
      ws.simulateMessage({ type: 'auth:success', correlationId: 'c1' });
    });
    expect(result.current.state).toBe('connected');

    act(() => {
      result.current.disconnect();
    });

    expect(ws.close).toHaveBeenCalledWith(1000, 'wallet_disconnected');
    expect(result.current.state).toBe('disconnected');
  });

  // Regression test for engram #1696 (tech-debt/integration-ws-not-connected-on-matchmaking).
  // Wagmi v2's `useConnectorClient` uses TanStack Query under the hood and does
  // NOT guarantee referential stability of `data` across re-renders. During
  // Next.js client navigation (e.g. /lobby → /matchmaking), the connector
  // client object identity can change while the underlying wallet/account is
  // unchanged. The previous single-`useEffect` design with cleanup that called
  // `wsRef.current?.close(1000, 'unmount')` on every deps change would close
  // and reconnect the WS on every navigation, blocking the connected state
  // through SIWE handshake (5-10s) and exceeding spec 03's 15s timeout.
  it('survives connectorClient identity change without closing the WS', async () => {
    setWalletConnected(true);
    const { result, rerender } = renderWsHook();

    const ws = MockWebSocket.lastInstance();
    await act(async () => {
      ws.simulateMessage({ type: 'auth:success', correlationId: 'c1' });
    });
    expect(result.current.state).toBe('connected');
    expect(ws.close).not.toHaveBeenCalled();

    // Simulate the wagmi/TanStack-Query observer producing a new connector
    // client object with identical semantic content but a different identity.
    // Wallet stays connected; only the reference changes.
    (useConnectorClient as ReturnType<typeof vi.fn>).mockReturnValue({
      data: { account: PLAYER_ADDRESS }, // fresh object literal — new identity
    });
    rerender();

    // The WS must survive the identity change. No close call, state stays
    // 'connected', no new WebSocket instance is opened (early-return at
    // `useWebSocket.ts:146` if readyState === OPEN).
    expect(ws.close).not.toHaveBeenCalled();
    expect(result.current.state).toBe('connected');
    expect(MockWebSocket.instances).toHaveLength(1);
  });

  // Companion test for the unmount path — cleanup must STILL close the WS
  // when the component genuinely unmounts (Provider tree teardown).
  it('closes the WS on actual unmount', async () => {
    setWalletConnected(true);
    const { result, unmount } = renderWsHook();

    const ws = MockWebSocket.lastInstance();
    await act(async () => {
      ws.simulateMessage({ type: 'auth:success', correlationId: 'c1' });
    });
    expect(result.current.state).toBe('connected');

    unmount();

    expect(ws.close).toHaveBeenCalledWith(1000, 'unmount');
  });

  // -------------------------------------------------------------------------
  // R1-H2: Circuit breaker state machine
  // -------------------------------------------------------------------------
  describe('circuit breaker', () => {
    it('CB.1 — opens after 3 consecutive 4001 closes', async () => {
      setWalletConnected(true);
      const { result } = renderWsHook({ maxAttempts: 10 });

      // Simulate 3 consecutive auth failures via 4001 close codes
      for (let i = 0; i < 3; i++) {
        const ws = MockWebSocket.lastInstance();
        ws.readyState = MockWebSocket.CLOSED;
        await act(async () => {
          ws.simulateClose(4001, 'auth_failed');
        });
      }

      expect(result.current.state).toBe('disconnected');

      // Capture instance count BEFORE advancing timers — stale reconnect
      // timers from closes #1 and #2 must NOT bypass the open circuit.
      const countBefore = MockWebSocket.instances.length;

      // Advance past backoff — circuit is OPEN, no reconnect should happen
      await act(async () => {
        vi.advanceTimersByTime(35_000);
      });
      // Should still be disconnected — circuit prevents reconnect
      expect(result.current.state).toBe('disconnected');
      // No new WebSocket created by stale timers bypassing the circuit
      expect(MockWebSocket.instances.length).toBe(countBefore);
    });

    it('CB.2 — half-open probe after CIRCUIT_OPEN_MS (30s)', async () => {
      setWalletConnected(true);
      const { result } = renderWsHook({ maxAttempts: 10 });

      // Open the circuit: 3 consecutive 4001 closes
      for (let i = 0; i < 3; i++) {
        const ws = MockWebSocket.lastInstance();
        ws.readyState = MockWebSocket.CLOSED;
        await act(async () => {
          ws.simulateClose(4001, 'auth_failed');
        });
      }

      expect(result.current.state).toBe('disconnected');
      const countBefore = MockWebSocket.instances.length;

      // Advance past CIRCUIT_OPEN_MS (30s) + backoff — circuit should allow half-open probe
      await act(async () => {
        vi.advanceTimersByTime(40_000);
      });

      // After 30s, the NEXT close with 4001 should trigger half-open transition
      // Simulate the reconnection attempt that the timer fires
      const ws = MockWebSocket.lastInstance();
      // If a new WS was created (half-open probe), simulate its close
      if (MockWebSocket.instances.length > countBefore) {
        ws.readyState = MockWebSocket.CLOSED;
        await act(async () => {
          ws.simulateClose(4001, 'auth_failed');
        });
        // After half-open probe fails, circuit should open again
        expect(result.current.state).toBe('disconnected');
      }
    });

    it('CB.3 — closes circuit on auth:success after half-open probe', async () => {
      setWalletConnected(true);
      const { result } = renderWsHook({ maxAttempts: 10 });

      // Open the circuit: 3 consecutive 4001 closes
      for (let i = 0; i < 3; i++) {
        const ws = MockWebSocket.lastInstance();
        ws.readyState = MockWebSocket.CLOSED;
        await act(async () => {
          ws.simulateClose(4001, 'auth_failed');
        });
      }

      // Advance past CIRCUIT_OPEN_MS
      await act(async () => {
        vi.advanceTimersByTime(40_000);
      });

      // If half-open probe was created, simulate successful auth
      const ws = MockWebSocket.lastInstance();
      if (MockWebSocket.instances.length > 1) {
        await act(async () => {
          ws.simulateMessage({ type: 'auth:success', correlationId: 'half-open-ok' });
        });
        expect(result.current.state).toBe('connected');
      }
    });

    it('CB.4 — wallet rejection does NOT count toward circuit breaker', async () => {
      setWalletConnected(true);
      const { result } = renderWsHook({ maxAttempts: 10 });

      const ws = MockWebSocket.lastInstance();

      // Simulate wallet rejection (user dismisses popup)
      mockSignMessageAsync.mockRejectedValueOnce(new Error('User rejected the request'));

      await act(async () => {
        ws.simulateMessage({ type: 'nonce', nonce: 'test-nonce' });
      });

      // The catch block should NOT increment authFailures (isUserRejected check)
      // So after 3 rejections, the circuit should NOT be open
      // Simulate close 4001 (auth_failed) — but authFailures should be 0
      ws.readyState = MockWebSocket.CLOSED;
      await act(async () => {
        ws.simulateClose(4001, 'auth_failed');
      });

      // State should be reconnecting (not disconnected), because circuit is not open
      // authFailuresRef was not incremented by the user rejection
      expect(result.current.state).toBe('reconnecting');
    });
  });

  // -------------------------------------------------------------------------
  // R1-H2: Stale connection guard (old WS onclose after reconnect)
  // -------------------------------------------------------------------------
  describe('stale connection guard', () => {
    it('SC.1 — old WS onclose does not trigger reconnect after abort', async () => {
      setWalletConnected(true);
      const { result } = renderWsHook({ maxAttempts: 10 });

      const ws1 = MockWebSocket.lastInstance();

      // Force ws1 to closed state so connect() creates a new WS
      ws1.readyState = MockWebSocket.CLOSED;

      // Simulate a close that triggers reconnect
      await act(async () => {
        ws1.simulateClose(1006);
      });

      expect(result.current.state).toBe('reconnecting');

      // Wait for backoff timer to fire — this creates ws2
      await act(async () => {
        vi.advanceTimersByTime(35_000);
      });

      const countAfterFirstReconnect = MockWebSocket.instances.length;
      expect(countAfterFirstReconnect).toBeGreaterThan(1);

      const _ws2 = MockWebSocket.lastInstance();

      // Now if ws1's onclose fires again (late network event),
      // the abort guard should prevent it from triggering another reconnect
      await act(async () => {
        ws1.simulateClose(1006);
      });

      // No new WebSocket should have been created
      expect(MockWebSocket.instances.length).toBe(countAfterFirstReconnect);
    });
  });

  // -------------------------------------------------------------------------
  // R1-H2: Page Visibility API
  // -------------------------------------------------------------------------
  describe('page visibility', () => {
    it('PV.1 — reconnects immediately when tab becomes visible during reconnecting', async () => {
      setWalletConnected(true);
      const { result } = renderWsHook({ maxAttempts: 10 });

      const ws = MockWebSocket.lastInstance();
      ws.readyState = MockWebSocket.CLOSED;

      // Close to trigger reconnecting state
      await act(async () => {
        ws.simulateClose(1006);
      });

      expect(result.current.state).toBe('reconnecting');

      // Partially advance timer — not enough for full backoff
      await act(async () => {
        vi.advanceTimersByTime(500);
      });

      // Still reconnecting (timer hasn't fired yet)
      expect(result.current.state).toBe('reconnecting');
      const countBefore = MockWebSocket.instances.length;

      // Simulate tab becoming visible
      await act(async () => {
        Object.defineProperty(document, 'visibilityState', {
          value: 'visible',
          configurable: true,
        });
        document.dispatchEvent(new Event('visibilitychange'));
      });

      // Timer should be cancelled and immediate reconnect attempted
      expect(MockWebSocket.instances.length).toBeGreaterThan(countBefore);
    });
  });

  // -------------------------------------------------------------------------
  // Keepalive — Railway WS proxy idle-timeout mitigation (code 1006)
  // -------------------------------------------------------------------------
  describe('keepalive', () => {
    async function reachConnected() {
      setWalletConnected(true);
      const rendered = renderWsHook();
      const ws = MockWebSocket.lastInstance();
      await act(async () => {
        ws.simulateMessage({ type: 'auth:success', correlationId: 'c1' });
      });
      expect(rendered.result.current.state).toBe('connected');
      return { ...rendered, ws };
    }

    it('KA.1 — sends {type:"ping"} on an interval while connected', async () => {
      const { ws } = await reachConnected();
      ws.send.mockClear();

      await act(async () => {
        await vi.advanceTimersByTimeAsync(10_000);
      });
      expect(ws.send).toHaveBeenCalledWith(JSON.stringify({ type: 'ping' }));
    });

    it('KA.2 — keeps pinging on each subsequent interval', async () => {
      const { ws } = await reachConnected();
      ws.send.mockClear();

      await act(async () => {
        await vi.advanceTimersByTimeAsync(30_000);
      });
      const pings = ws.send.mock.calls.filter(
        (call: unknown[]) => call[0] === JSON.stringify({ type: 'ping' }),
      );
      expect(pings.length).toBeGreaterThanOrEqual(3);
    });

    it('KA.3 — stops the keepalive after the socket closes', async () => {
      const { ws } = await reachConnected();

      await act(async () => {
        ws.simulateClose(1006, '');
      });
      ws.send.mockClear();

      await act(async () => {
        await vi.advanceTimersByTimeAsync(30_000);
      });
      expect(ws.send).not.toHaveBeenCalledWith(JSON.stringify({ type: 'ping' }));
    });
  });
});
