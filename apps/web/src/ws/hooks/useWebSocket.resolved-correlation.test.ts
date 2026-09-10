/**
 * useWebSocket — correlationId resolution (client-side).
 *
 * TDD RED phase — tests describe DESIRED behavior:
 *   When the client sends a message with correlationId and the server
 *   responds with a message that has the SAME correlationId, the hook
 *   must mark that pending request as resolved (clearing its timeout).
 *
 * Current code: pendingRequestsRef stores correlationId → { ts, resolved: false }.
 *   The resolved flag is NEVER set to true when a matching response arrives.
 *   → Timeout fires even when response already arrived (F2 bug).
 *
 * Expected code: on message receive, check if `correlationId` in response
 *   matches a pending request. If so, set `resolved: true`.
 *
 * Because the hook is complex (wagmi mocks, SiWE auth flow), this test
 * follows the pattern of useWebSocket.test.ts: render the hook, simulate
 * auth, then send a message with correlationId and simulate the response.
 */

import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// ---------------------------------------------------------------------------
// Mocks — must be declared before importing the hook
// ---------------------------------------------------------------------------

const mockSignMessageAsync = vi.fn().mockResolvedValue('0xsignature');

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

vi.mock('@/ws/lib/ws-log.js', () => ({
  wsLog: Object.assign(vi.fn(), {
    info: vi.fn(),
    error: vi.fn(),
  }),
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
// Import the mocked wsLog — it's already hoisted above
// biome-ignore lint/suspicious/noExplicitAny: wsLog is mocked above
import { wsLog } from '@/ws/lib/ws-log.js';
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

describe('useWebSocket — correlation resolution', () => {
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

  // ── D1: Response with matching correlationId → resolved, NO timeout ──

  it('D1 — send queue:join with correlationId "x", receive queue:joined with same correlationId → pending resolved, timeout NOT logged', async () => {
    setWalletConnected(true);

    const { result } = renderWsHook();

    // Authenticate first
    const ws = MockWebSocket.lastInstance();
    await act(async () => {
      ws.simulateMessage({ type: 'nonce', nonce: 'server-nonce-123' });
    });
    await act(async () => {
      ws.simulateMessage({ type: 'auth:success', correlationId: 'auth-c1' });
    });
    expect(result.current.state).toBe('connected');

    // Send a message WITH correlationId
    await act(async () => {
      result.current.send({
        type: 'queue:join',
        correlationId: 'x',
        payload: { tier: 1, gameType: 0 },
      } as never);
    });

    // Simulate the server response with SAME correlationId
    await act(async () => {
      ws.simulateMessage({
        type: 'queue:joined',
        correlationId: 'x',
        payload: { tier: 1, gameType: 0, position: 1 },
      });
    });

    // After 10s (CLIENT_REQUEST_TIMEOUT_MS), wsLog should NOT have been
    // called for "x" because the pending request was resolved by the response.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_500);
    });

    // wsLog("ws:request_timeout", { correlationId: "x" }) must NOT have been called
    const timeoutCalls = (wsLog as unknown as ReturnType<typeof vi.fn>).mock.calls.filter(
      (c: unknown[]) => c[0] === 'ws:request_timeout',
    );
    expect(timeoutCalls).toHaveLength(0);
  });

  // ── D2: No response → timeout fires (existing behavior preserved) ──

  it('D2 — send with correlationId but no matching response → timeout fires after 10s', async () => {
    setWalletConnected(true);

    const { result } = renderWsHook();

    // Authenticate
    const ws = MockWebSocket.lastInstance();
    await act(async () => {
      ws.simulateMessage({ type: 'nonce', nonce: 'server-nonce-123' });
    });
    await act(async () => {
      ws.simulateMessage({ type: 'auth:success', correlationId: 'auth-c1' });
    });
    expect(result.current.state).toBe('connected');

    // Send without a response coming back
    await act(async () => {
      result.current.send({
        type: 'queue:join',
        correlationId: 'timeout-x',
        payload: { tier: 1, gameType: 0 },
      } as never);
    });

    // Advance past the 10s timeout
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_500);
    });

    // wsLog("ws:request_timeout", ...) SHOULD be called with correlationId "timeout-x"
    const timeoutCalls = (wsLog as unknown as ReturnType<typeof vi.fn>).mock.calls.filter(
      (c: unknown[]) => {
        if (c[0] !== 'ws:request_timeout') return false;
        const fields = c[1] as Record<string, unknown> | undefined;
        return fields?.correlationId === 'timeout-x';
      },
    );
    expect(timeoutCalls.length).toBeGreaterThanOrEqual(1);
  });

  // ── D3: Response with DIFFERENT correlationId → NOT resolved ───────

  it('D3 — send with correlationId "a", receive response with correlationId "b" → pending NOT resolved, timeout fires', async () => {
    setWalletConnected(true);

    const { result } = renderWsHook();

    const ws = MockWebSocket.lastInstance();
    await act(async () => {
      ws.simulateMessage({ type: 'nonce', nonce: 'server-nonce-123' });
    });
    await act(async () => {
      ws.simulateMessage({ type: 'auth:success', correlationId: 'auth-c1' });
    });
    expect(result.current.state).toBe('connected');

    // Send with correlationId "a"
    await act(async () => {
      result.current.send({
        type: 'queue:join',
        correlationId: 'a',
        payload: { tier: 1, gameType: 0 },
      } as never);
    });

    // Receive response with DIFFERENT correlationId "b"
    await act(async () => {
      ws.simulateMessage({
        type: 'queue:joined',
        correlationId: 'b',
        payload: { tier: 1, gameType: 0, position: 1 },
      });
    });

    // Advance past timeout
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_500);
    });

    // Timeout should fire for "a" (the original pending request was NOT resolved)
    const timeoutCalls = (wsLog as unknown as ReturnType<typeof vi.fn>).mock.calls.filter(
      (c: unknown[]) => {
        if (c[0] !== 'ws:request_timeout') return false;
        const fields = c[1] as Record<string, unknown> | undefined;
        return fields?.correlationId === 'a';
      },
    );
    expect(timeoutCalls.length).toBeGreaterThanOrEqual(1);
  });
});
