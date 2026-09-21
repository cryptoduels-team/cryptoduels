/**
 * useWebSocket — ack messages must NOT pollute pendingRequests.
 *
 * Current behavior: send({ type: 'ack', correlationId: 'x' }) adds a
 * pendingRequests entry and an idle timer (lines 70-90 of useWebSocket.ts).
 * If the WS drops before the server response arrives, the ack's correlationId
 * never resolves → spurious ws:request_timeout fires (F2 bug).
 *
 * The fix: skip pending-req tracking for 'ack' type messages entirely.
 *
 * This test FAILS because the current code creates a pending entry for the
 * ack correlationId. After the fix, the map stays empty.
 */

import type { ClientMessage } from '@cryptoduels/shared/src/types/message';
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mockSignMessageAsync = vi.fn();

vi.mock('wagmi', () => ({
  useAccount: vi.fn(() => ({ address: undefined, isConnected: false })),
  useConnectorClient: vi.fn(() => ({ data: undefined })),
  useSignMessage: vi.fn(() => ({ signMessageAsync: mockSignMessageAsync })),
}));

vi.mock('viem/siwe', () => ({
  createSiweMessage: vi.fn(() => 'prepared-siwe-message'),
}));

vi.mock('@/contracts/addresses', () => ({ CHAIN_ID: 2020 }));

vi.mock('@/ws/lib/ws-log', () => {
  const wsLogMock = vi.fn() as unknown as {
    (action: string, fields?: unknown): void;
    info: ReturnType<typeof vi.fn>;
    error: ReturnType<typeof vi.fn>;
  };
  wsLogMock.info = vi.fn();
  wsLogMock.error = vi.fn();
  return { wsLog: wsLogMock };
});

import { wsLog } from '@/ws/lib/ws-log';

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

import { useAccount, useConnectorClient } from 'wagmi';

import { useWebSocket } from './useWebSocket';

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

describe('useWebSocket — ack pending request gate', () => {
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

  /**
   * RED: ack messages must NOT create a pending request entry.
   *
   * Current code: line 70-91 of useWebSocket.ts adds any correlationId to
   * pendingRequestsRef regardless of message type. This causes spurious
   * timeout errors when the ack is the last message sent.
   *
   * After the fix, ack correlationIds are excluded from pending tracking.
   */
  it('send(ack) does NOT create a pending request entry', async () => {
    setWalletConnected(true);
    const { result } = renderWsHook();

    const ws = MockWebSocket.lastInstance();
    await act(async () => {
      ws.simulateMessage({ type: 'auth:success' });
    });

    // Send an ack with a correlationId (as the real client does)
    act(() => {
      result.current.send({ type: 'ack', correlationId: 'ack-corr-123' } satisfies ClientMessage);
    });

    // RED: After the fix, pending requests must NOT include ack correlationIds.
    // Currently FAILS because the code treats all correlationIds equally.
    // We need to access the internal pendingRequestsRef to verify emptiness.
    // The hook returns { state, send, disconnect } — no direct ref access.
    // Instead, we verify by: (1) no timeout fires, (2) no error sent.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(11_000); // exceeds CLIENT_REQUEST_TIMEOUT_MS (10s)
    });

    // No spurious timeout should fire after the ack
    expect(wsLog).not.toHaveBeenCalledWith(
      'ws:request_timeout',
      expect.objectContaining({ correlationId: 'ack-corr-123' }),
    );
  });
});
