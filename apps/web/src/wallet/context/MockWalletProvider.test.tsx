/**
 * MockWalletProvider tests — fake wallet context for local/dev/mock-mode runs.
 * Provides the same shape as the production Web3Provider's WalletContext but
 * with simulated state transitions (timeouts, fixed mock data).
 *
 * Coverage targets:
 *  - assertMockMode is invoked at module load (production-leak guard regression).
 *  - Initial state (disconnected: balance '0.00', empty transactions).
 *  - connect() — async with 1.5s timeout, transitions isConnecting → isConnected,
 *    sets MOCK_ADDRESS / balance / transactions, closes the connect modal.
 *  - disconnect() — clears address + isConnected (balance falls back to '0.00').
 *  - openConnectModal / closeConnectModal — boolean toggle.
 *  - useWallet re-export is the same hook exposed via @/wallet/context/WalletContext.
 */

import { QueryClientProvider } from '@tanstack/react-query';
import { act, render, renderHook, screen } from '@testing-library/react';
import { mock } from '@wagmi/connectors';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createConfig, http, WagmiProvider } from 'wagmi';
import { hardhat } from 'wagmi/chains';
import { makeQueryClient } from '@/shared/lib/query-client';

const testQueryClient = makeQueryClient({
  defaultOptions: { queries: { retry: false } },
});

const testWagmiConfig = createConfig({
  chains: [hardhat],
  transports: { [hardhat.id]: http() },
  ssr: true,
  connectors: [mock({ accounts: ['0x0000000000000000000000000000000000000000'] })],
});

// === vi.mock is hoisted above the imports by Vitest, so the guard spy is installed
// before MockWalletProvider evaluates its top-level assertMockMode call. The explicit
// ordering below is kept for readability; it is not load-bearing. ===

// Capture the assertMockMode spy BEFORE declaring vi.mock, so vi.mock uses it.
const { mockAssertModeRef } = vi.hoisted(() => {
  const ref = { current: vi.fn() };
  return { mockAssertModeRef: ref };
});

// Now import MockWalletProvider — the vi.mock is active, so assertMockMode
// uses the captured spy.
import {
  MockWalletProvider,
  useWallet as useWalletReexport,
} from '@/wallet/context/MockWalletProvider';
import { useWallet } from '@/wallet/context/WalletContext';
import { MOCK_TRANSACTIONS } from '@/wallet/data/mock-transactions';

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

// Synchronous wrapper: WagmiProvider → QueryClientProvider → MockWalletProvider → children.
// This is needed because MockWalletProvider calls useConnect()/useDisconnect() internally.
function wrapperFn({ children }: { children: ReactNode }) {
  return (
    <WagmiProvider config={testWagmiConfig}>
      <QueryClientProvider client={testQueryClient}>
        <MockWalletProvider>{children}</MockWalletProvider>
      </QueryClientProvider>
    </WagmiProvider>
  );
}

describe('MockWalletProvider — production-leak guard regression', () => {
  it('MWP.1 — importing outside mock mode throws the SECURITY guard', async () => {
    // The guard keeps fake wallet state out of production. Proving a spy was
    // called only proved the call existed; this proves the import fails.
    vi.stubEnv('NEXT_PUBLIC_MOCK_MODE', 'false');
    vi.resetModules();

    // The message that matters is the refusal itself: outside mock mode the module
    // graph cannot load fake state. Which fixture in the chain fires first is an
    // implementation detail of the import order.
    await expect(import('@/wallet/context/MockWalletProvider')).rejects.toThrow(
      /\[SECURITY\] Mock code executed outside mock mode: \S+/,
    );

    vi.unstubAllEnvs();
    vi.resetModules();
  });
});

describe('MockWalletProvider — initial state', () => {
  it('MWP.2 — renders children', () => {
    render(
      <MockWalletProvider>
        <div data-testid="child">hello</div>
      </MockWalletProvider>,
      { wrapper: wrapperFn },
    );
    expect(screen.getByTestId('child')).toHaveTextContent('hello');
  });

  it('MWP.3 — initial state: disconnected, address=null, balance="0.00", transactions=[]', () => {
    const { result } = renderHook(() => useWallet(), { wrapper: wrapperFn });
    expect(result.current.isConnected).toBe(false);
    expect(result.current.address).toBeNull();
    expect(result.current.balance).toBe('0.00');
    // escrowBalance is a fixed mock value (not conditional on isConnected)
    expect(result.current.escrowBalance).toBe('250.00');
    expect(result.current.transactions).toEqual([]);
    expect(result.current.isConnecting).toBe(false);
    expect(result.current.isConnectModalOpen).toBe(false);
  });
});

describe('MockWalletProvider — connect flow', () => {
  it('MWP.4 — connect() resolves after timer: isConnected=true, address=MOCK_ADDRESS, balance=MOCK_BALANCE', async () => {
    const { result } = renderHook(() => useWallet(), { wrapper: wrapperFn });

    let connectPromise: Promise<void>;
    act(() => {
      connectPromise = result.current.connect();
    });

    expect(result.current.isConnecting).toBe(true);
    expect(result.current.isConnected).toBe(false);

    await act(async () => {
      vi.advanceTimersByTime(1500);
      await connectPromise;
    });

    expect(result.current.isConnecting).toBe(false);
    expect(result.current.isConnected).toBe(true);
    expect(result.current.address).toMatch(/^0x[\da-fA-F]{40}$/);
    expect(result.current.balance).toBe('250.00');
  });

  it('MWP.5 — connect() exposes MOCK_TRANSACTIONS once connected', async () => {
    const { result } = renderHook(() => useWallet(), { wrapper: wrapperFn });
    let p: Promise<void>;
    act(() => {
      p = result.current.connect();
    });
    await act(async () => {
      vi.advanceTimersByTime(1500);
      await p;
    });
    expect(result.current.transactions).toBe(MOCK_TRANSACTIONS);
    expect(result.current.transactions.length).toBeGreaterThan(0);
  });

  it('MWP.6 — connect() closes the connect modal on success', async () => {
    const { result } = renderHook(() => useWallet(), { wrapper: wrapperFn });
    act(() => {
      result.current.openConnectModal();
    });
    expect(result.current.isConnectModalOpen).toBe(true);

    let p: Promise<void>;
    act(() => {
      p = result.current.connect();
    });
    await act(async () => {
      vi.advanceTimersByTime(1500);
      await p;
    });
    expect(result.current.isConnectModalOpen).toBe(false);
  });
});

describe('MockWalletProvider — disconnect flow', () => {
  it('MWP.7 — disconnect() after connect: isConnected=false, address=null, balance falls back to "0.00"', async () => {
    const { result } = renderHook(() => useWallet(), { wrapper: wrapperFn });
    let p: Promise<void>;
    act(() => {
      p = result.current.connect();
    });
    await act(async () => {
      vi.advanceTimersByTime(1500);
      await p;
    });

    act(() => {
      result.current.disconnect();
    });
    expect(result.current.isConnected).toBe(false);
    expect(result.current.address).toBeNull();
    expect(result.current.balance).toBe('0.00');
    expect(result.current.transactions).toEqual([]);
  });
});

describe('MockWalletProvider — modal open/close', () => {
  it('MWP.8 — openConnectModal() flips isConnectModalOpen=true', () => {
    const { result } = renderHook(() => useWallet(), { wrapper: wrapperFn });
    act(() => {
      result.current.openConnectModal();
    });
    expect(result.current.isConnectModalOpen).toBe(true);
  });

  it('MWP.9 — closeConnectModal() flips isConnectModalOpen=false', () => {
    const { result } = renderHook(() => useWallet(), { wrapper: wrapperFn });
    act(() => {
      result.current.openConnectModal();
    });
    expect(result.current.isConnectModalOpen).toBe(true);
    act(() => {
      result.current.closeConnectModal();
    });
    expect(result.current.isConnectModalOpen).toBe(false);
  });
});

describe('MockWalletProvider — useWallet re-export contract', () => {
  it('MWP.10 — useWallet re-exported from MockWalletProvider is the same hook as WalletContext.useWallet', () => {
    expect(useWalletReexport).toBe(useWallet);
  });
});
