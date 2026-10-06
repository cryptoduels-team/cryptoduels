/**
 * useWebSocket — per-instance connection-store isolation.
 *
 * The Wave 6 store refactor (useSyncExternalStore) must keep each hook
 * instance independent: an event on socket A may move ONLY hook A's
 * connection state. A shared module singleton would leak transitions.
 */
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

vi.mock('@/contracts/addresses', () => ({
  CHAIN_ID: 2020,
}));

class MockWebSocket {
  static OPEN = 1;
  static CONNECTING = 0;
  static CLOSING = 2;
  static CLOSED = 3;

  static instances: MockWebSocket[] = [];
  static reset(): void {
    MockWebSocket.instances = [];
  }

  readyState = MockWebSocket.OPEN;
  bufferedAmount = 0;
  url: string;

  onmessage: ((event: { data: string }) => void) | null = null;
  onclose: ((event: { code: number; reason: string }) => void) | null = null;
  onerror: (() => void) | null = null;

  send = vi.fn();
  close = vi.fn(() => {
    this.readyState = MockWebSocket.CLOSED;
  });

  constructor(url: string) {
    this.url = url;
    MockWebSocket.instances.push(this);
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

const WS_URL = 'wss://test.cryptoduels.com/ws';
// Uniform-lowercase addresses: EIP-55 only constrains mixed case.
const WALLET_A = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const WALLET_B = '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';

function setWallet(address: string): void {
  (useAccount as ReturnType<typeof vi.fn>).mockReturnValue({
    address,
    isConnected: true,
  });
  (useConnectorClient as ReturnType<typeof vi.fn>).mockReturnValue({
    data: { account: address },
  });
}

function renderHookPair() {
  setWallet(WALLET_A);
  const a = renderHook(() => useWebSocket({ url: WS_URL }));
  setWallet(WALLET_B);
  const b = renderHook(() => useWebSocket({ url: WS_URL }));
  return { a, b };
}

describe('useWebSocket — connection store isolation', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    MockWebSocket.reset();
    mockSignMessageAsync.mockResolvedValue('0xsignature');
    vi.stubGlobal('WebSocket', MockWebSocket);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('two hook instances open independent sockets', () => {
    const { a, b } = renderHookPair();

    expect(MockWebSocket.instances).toHaveLength(2);
    expect(MockWebSocket.instances[0].url).toBe(WS_URL);
    expect(a.result.current.state).toBe('connecting');
    expect(b.result.current.state).toBe('connecting');
  });

  it('a nonce on socket A moves ONLY hook A to authenticating', async () => {
    const { a, b } = renderHookPair();

    await act(async () => {
      MockWebSocket.instances[0].simulateMessage({ type: 'nonce', nonce: 'nonce-a' });
    });

    expect(a.result.current.state).toBe('authenticating');
    // B shares no store: it must not observe A's transition.
    expect(b.result.current.state).toBe('connecting');
  });

  it('a non-fatal close on socket A reconnects ONLY hook A', async () => {
    const { a, b } = renderHookPair();

    await act(async () => {
      MockWebSocket.instances[0].simulateClose(1006, 'network');
    });

    expect(a.result.current.state).toBe('reconnecting');
    expect(b.result.current.state).toBe('connecting');
  });
});
